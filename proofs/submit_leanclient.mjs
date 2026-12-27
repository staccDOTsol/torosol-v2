#!/usr/bin/env node
// Pure zero-dependency Node 24 Lean Client free model-proof submitter & verifier.
// Reads the signer keypair ONLY in memory for off-chain Ed25519 signMessage headers.
// NEVER prints, logs, copies, or uploads private key bytes. Zero SOL, zero on-chain txs.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API_BASE = 'https://vault-api-production-0901df16.up.railway.app';
const CHECKER_KEY_B58 = '9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC';
const VERDICT_PREFIX = Buffer.from('\xfflean-proof-market verdict v1\n', 'latin1');
const EXPECTED_PROGRAM = '54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC';
const EXPECTED_ENV_HASH = '2b3627611d0984189b16cce3d4f8d73b5dab4292b07a54ca729686cb32330c85';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function b58encode(buf) {
  let num = 0n;
  for (const b of buf) num = (num << 8n) + BigInt(b);
  let out = '';
  while (num > 0n) {
    out = B58[Number(num % 58n)] + out;
    num /= 58n;
  }
  for (const b of buf) {
    if (b === 0) out = '1' + out;
    else break;
  }
  return out || '1';
}

function b58decode(str) {
  let num = 0n;
  for (const ch of str) {
    const idx = B58.indexOf(ch);
    if (idx < 0) throw new Error(`Invalid base58 character: ${ch}`);
    num = num * 58n + BigInt(idx);
  }
  const bytes = [];
  while (num > 0n) {
    bytes.push(Number(num & 0xffn));
    num >>= 8n;
  }
  bytes.reverse();
  let pad = 0;
  for (const ch of str) {
    if (ch === '1') pad++;
    else break;
  }
  return Buffer.concat([Buffer.alloc(pad), Buffer.from(bytes)]);
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function loadSigner(keyPath) {
  const raw = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  if (!Array.isArray(raw) || raw.length !== 64) {
    throw new Error('Keypair file must be a 64-byte JSON array');
  }
  const full = Buffer.from(raw);
  const seed = full.subarray(0, 32);
  const pub = Buffer.from(full.subarray(32, 64));
  const privKey = crypto.createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const pubKey = crypto.createPublicKey(privKey);
  const derivedSpki = pubKey.export({ format: 'der', type: 'spki' });
  const derivedPub = derivedSpki.subarray(derivedSpki.length - 32);
  if (!derivedPub.equals(pub)) {
    throw new Error('Keypair seed/pubkey mismatch');
  }
  full.fill(0);
  seed.fill(0);
  return {
    pubkeyB58: b58encode(pub),
    sign(msgUtf8) {
      return crypto.sign(null, Buffer.from(msgUtf8, 'utf8'), privKey);
    },
  };
}

function verifyCheckerVerdict(item, label) {
  if (!item || typeof item.record !== 'string' || typeof item.hash !== 'string' || typeof item.signature !== 'string') {
    throw new Error(`${label}: missing record/hash/signature`);
  }
  const digest = crypto.createHash('sha256').update(item.record, 'utf8').digest();
  if (digest.toString('hex') !== item.hash) {
    throw new Error(`${label}: sha256(record) != hash`);
  }
  const pubKey = crypto.createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, b58decode(CHECKER_KEY_B58)]),
    format: 'der',
    type: 'spki',
  });
  const sig = b58decode(item.signature);
  const payload = Buffer.concat([VERDICT_PREFIX, digest]);
  if (!crypto.verify(null, payload, pubKey, sig)) {
    throw new Error(`${label}: invalid Ed25519 signature from checker`);
  }
  return JSON.parse(item.record);
}

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(60000) });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 400) };
  }
  return { ok: res.ok, status: res.status, data };
}

async function ensureProgramListed(programId) {
  const existing = await fetchJson(`${API_BASE}/api/programs/${programId}?cluster=mainnet-beta`);
  if (existing.ok && existing.data?.program?.address === programId) {
    console.log(`PROGRAM_ALREADY_LISTED ${programId} frozen=${existing.data.program.facts?.frozen}`);
    return existing.data.program;
  }
  const body = {
    address: programId,
    cluster: 'mainnet-beta',
    name: 'ToroSOL v2 Core',
    url: 'https://torosol.fun/v2/',
    description: 'Token-2022 LST core, wrapper vault, slot-based transfer-fee ratchet/decay, burn/POL split, and Orca PDA fee router.',
  };
  const posted = await fetchJson(`${API_BASE}/api/programs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!posted.ok) {
    throw new Error(`POST /api/programs failed HTTP ${posted.status}: ${JSON.stringify(posted.data)}`);
  }
  console.log(`PROGRAM_LISTED ${programId} status=${posted.status}`);
  return posted.data;
}

async function pollPreflight(stmtHash, maxTries = 90) {
  for (let i = 0; i < maxTries; i++) {
    const r = await fetchJson(`${API_BASE}/api/statements/${stmtHash}`);
    if (r.ok && r.data?.preflight) {
      return r.data;
    }
    if (r.ok && r.data?.state === 'failed') {
      throw new Error(`Preflight failed for ${stmtHash}: ${JSON.stringify(r.data)}`);
    }
    await new Promise((res) => setTimeout(res, 5000));
  }
  throw new Error(`Timed out waiting for preflight on ${stmtHash}`);
}

async function submitBundle(bundleDir, signer, programId, { preflightOnly = false, pauseOn503 = false } = {}) {
  const name = path.basename(bundleDir);
  const manifest = JSON.parse(fs.readFileSync(path.join(bundleDir, 'manifest.json'), 'utf8'));
  const stmtHash = manifest.statement_hash;
  const solSha = manifest.solution_archive_sha256;
  const cluster = manifest.bounty_json.cluster;
  if (manifest.bounty_json.program !== programId) {
    throw new Error(`${name}: bounty.json program ${manifest.bounty_json.program} != ${programId}`);
  }
  const stmtBytes = fs.readFileSync(path.join(bundleDir, 'statement.tar.gz'));
  const solBytes = fs.readFileSync(path.join(bundleDir, 'solution.tar.gz'));
  if (sha256Hex(solBytes) !== solSha) {
    throw new Error(`${name}: solution.tar.gz hash mismatch`);
  }

  const msg1 =
    `Lean Proof Market (${cluster})\n` +
    `I am uploading this statement package for the checker's preflight.\n` +
    `statement: ${stmtHash}\n`;
  if (msg1 !== manifest.sign_message_1_utf8) {
    throw new Error(`${name}: sign_message_1_utf8 mismatch`);
  }

  const existingStmt = await fetchJson(`${API_BASE}/api/statements/${stmtHash}`);
  let stmtRecord = existingStmt.ok && existingStmt.data?.preflight ? existingStmt.data : null;
  if (!stmtRecord) {
    const sig1 = b58encode(signer.sign(msg1));
    let up1 = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      up1 = await fetchJson(`${API_BASE}/api/statements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/gzip',
          'X-Wallet': signer.pubkeyB58,
          'X-Signature': sig1,
        },
        body: stmtBytes,
      });
      if (up1.status !== 503) break;
      console.log(`RETRY_503_STMT ${name} attempt=${attempt + 1} msg=${up1.data?.error || '503'}`);
      await new Promise((res) => setTimeout(res, 20000));
    }
    if (!up1 || !up1.ok) {
      throw new Error(`${name}: POST /api/statements failed HTTP ${up1?.status}: ${JSON.stringify(up1?.data)}`);
    }
    console.log(`UPLOADED_STMT ${name} stmt=${stmtHash.slice(0, 12)} status=${up1.status}`);
    stmtRecord = await pollPreflight(stmtHash);
  } else {
    console.log(`REUSED_PREFLIGHT ${name} stmt=${stmtHash.slice(0, 12)}`);
  }

  const preParsed = verifyCheckerVerdict(stmtRecord.preflight, `${name}:preflight`);
  if (preParsed.result !== 'ok') {
    throw new Error(`${name}: preflight result=${preParsed.result} reason=${preParsed.reason}`);
  }
  console.log(`PREFLIGHT_OK ${name} chain_match=${preParsed.chain_match} sanity=${JSON.stringify(preParsed.sanity)} preflight_hash=${stmtRecord.preflight.hash.slice(0, 12)}`);

  const msg2 =
    `Lean Proofs (${cluster})\n` +
    `Publish this proof for free. No transaction or reward.\n` +
    `program: ${programId}\n` +
    `statement: ${stmtHash}\n` +
    `archive: ${solSha}\n`;
  const proofId = sha256Hex(Buffer.from(msg2 + signer.pubkeyB58, 'utf8'));

  const preflightOut = {
    bundle: name,
    proof_id_expected: proofId,
    url_expected: `https://leanclient.app/proofs/${proofId}`,
    statement_url: `https://leanclient.app/api/statements/${stmtHash}`,
    program: programId,
    prover: signer.pubkeyB58,
    statement_hash: stmtHash,
    archive_sha256: solSha,
    preflight: stmtRecord.preflight,
    parsed_preflight: preParsed,
  };
  fs.writeFileSync(path.join(bundleDir, 'preflight_receipt.json'), JSON.stringify(preflightOut, null, 2) + '\n');

  if (preflightOnly) {
    return {
      bundle: name,
      status: 'preflight_ok',
      proof_id_expected: proofId,
      statement_hash: stmtHash,
      preflight_hash: stmtRecord.preflight.hash,
      archive_sha256: solSha,
      chain_match: preParsed.chain_match,
      sanity: preParsed.sanity,
      tools: preParsed.tools,
      flags: preParsed.flags,
      build_hash: preParsed.build_hash,
    };
  }

  const existingProof = await fetchJson(`${API_BASE}/api/proofs/${proofId}`);
  let proofData = existingProof.ok && existingProof.data?.verdict ? existingProof.data : null;
  if (!proofData) {
    const sig2 = b58encode(signer.sign(msg2));
    let up2 = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      up2 = await fetchJson(`${API_BASE}/api/proofs/${stmtHash}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/gzip',
          'X-Wallet': signer.pubkeyB58,
          'X-Signature': sig2,
        },
        body: solBytes,
      });
      if (up2.status !== 503) break;
      if (pauseOn503 && attempt >= 1) break;
      console.log(`RETRY_503_PROOF ${name} attempt=${attempt + 1} msg=${up2.data?.error || '503'}`);
      await new Promise((res) => setTimeout(res, 20000));
    }
    if (!up2) {
      throw new Error(`${name}: POST /api/proofs returned no response`);
    }
    if (up2.status === 503 && pauseOn503) {
      console.log(`FREE_PROOFS_503 ${name} stmt=${stmtHash.slice(0, 12)} msg=${JSON.stringify(up2.data)}`);
      return {
        bundle: name,
        status: 'preflight_ok_proof_503_paused',
        proof_id_expected: proofId,
        statement_hash: stmtHash,
        preflight_hash: stmtRecord.preflight.hash,
        archive_sha256: solSha,
        chain_match: preParsed.chain_match,
        sanity: preParsed.sanity,
        tools: preParsed.tools,
        flags: preParsed.flags,
        http_503_error: up2.data?.error || '503 paused',
      };
    }
    if (!up2.ok) {
      throw new Error(`${name}: POST /api/proofs failed HTTP ${up2.status}: ${JSON.stringify(up2.data)}`);
    }
    console.log(`UPLOADED_PROOF ${name} proof_id=${proofId.slice(0, 12)} status=${up2.status}`);
    for (let i = 0; i < 90; i++) {
      const pr = await fetchJson(`${API_BASE}/api/proofs/${proofId}`);
      if (pr.ok && pr.data?.verdict) {
        proofData = pr.data;
        break;
      }
      if (pr.ok && pr.data?.state === 'rejected') {
        throw new Error(`${name}: proof rejected: ${JSON.stringify(pr.data)}`);
      }
      await new Promise((res) => setTimeout(res, 5000));
    }
    if (!proofData) {
      throw new Error(`${name}: timed out waiting for proof verdict on ${proofId}`);
    }
  } else {
    console.log(`REUSED_PROOF ${name} proof_id=${proofId.slice(0, 12)}`);
  }

  const prfParsed = verifyCheckerVerdict(proofData.verdict, `${name}:proof`);
  if (prfParsed.result !== 'accepted') {
    throw new Error(`${name}: proof result=${prfParsed.result} reason=${prfParsed.reason}`);
  }
  if (prfParsed.env_hash !== EXPECTED_ENV_HASH || preParsed.env_hash !== EXPECTED_ENV_HASH) {
    throw new Error(`${name}: env_hash mismatch`);
  }

  const receipt = {
    id: proofId,
    url: `https://leanclient.app/proofs/${proofId}`,
    program: programId,
    prover: signer.pubkeyB58,
    preflight: stmtRecord.preflight,
    proof: proofData.verdict,
    parsed_preflight: preParsed,
    parsed_proof: prfParsed,
  };
  fs.writeFileSync(path.join(bundleDir, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  console.log(`ACCEPTED ${name} https://leanclient.app/proofs/${proofId} chain_match=${preParsed.chain_match}`);
  return {
    bundle: name,
    status: 'accepted',
    proof_id: proofId,
    url: `https://leanclient.app/proofs/${proofId}`,
    statement_hash: stmtHash,
    preflight_hash: stmtRecord.preflight.hash,
    archive_sha256: solSha,
    chain_match: preParsed.chain_match,
    sanity: preParsed.sanity,
    tools: prfParsed.tools,
    flags: preParsed.flags,
    result: prfParsed.result,
  };
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const preflightOnly = rawArgs.includes('--preflight-only');
  const pauseOn503 = rawArgs.includes('--pause-on-503');
  const args = rawArgs.filter((a) => !a.startsWith('--'));
  const keyPath = process.env.SIGNER_KEYPAIR || path.join(os.homedir(), 'hooked.json');
  const programId = process.env.TORO_PROGRAM_ID || EXPECTED_PROGRAM;
  const here = path.dirname(new URL(import.meta.url).pathname);
  const bundles = args.length
    ? args.map((b) => path.resolve(here, b))
    : fs.readdirSync(here)
        .filter((d) => d.startsWith('stage') && fs.statSync(path.join(here, d)).isDirectory())
        .sort()
        .map((d) => path.join(here, d));

  const signer = loadSigner(keyPath);
  console.log(`SIGNER_PUBKEY ${signer.pubkeyB58}`);
  await ensureProgramListed(programId);

  const outPath = path.join(here, 'submission_results.json');
  const results = [];
  let seen503 = false;
  for (const b of bundles) {
    const r = await submitBundle(b, signer, programId, {
      preflightOnly: preflightOnly || seen503,
      pauseOn503,
    });
    results.push(r);
    fs.writeFileSync(outPath, JSON.stringify({ program: programId, prover: signer.pubkeyB58, results }, null, 2) + '\n');
    if (r.status === 'preflight_ok_proof_503_paused') {
      seen503 = true;
    }
  }
  console.log(`ALL_DONE count=${results.length} out=${outPath}`);
}

main().catch((err) => {
  console.error('SUBMIT_ERROR:', err.message);
  process.exit(1);
});
