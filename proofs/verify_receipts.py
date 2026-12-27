#!/usr/bin/env python3
"""Verify leanclient.app Ed25519 verdict receipts against local proof bundles.

Matches live `leanclient.app` contract (`REBASE_LEANCLIENT_SPEC.md`):
- checker key: `9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC`
- verdict signing payload: `b"\\xfflean-proof-market verdict v1\\n" + sha256(record).digest()`
- receipt.json keys: `{ id, preflight: {hash, record, signature}, proof: {hash, record, signature} }`
- checks statement_hash linkage, preflight_hash linkage, archive_sha256, proof_id derivation,
  optional program.so SHA-256 vs deployment.json, and optional `--online` archive byte check.

Note: Ed25519 verification requires `cryptography` or `nacl` installed in Python.
If neither is installed, fails closed with exit code 2 rather than skipping verification.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

CHECKER_KEY_B58 = "9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC"
VERDICT_PREFIX = b"\xfflean-proof-market verdict v1\n"
API_BASE = "https://vault-api-production-0901df16.up.railway.app"
B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58decode(s: str) -> bytes:
    n = 0
    for ch in s:
        idx = B58_ALPHABET.find(ch)
        if idx < 0:
            raise ValueError(f"Invalid base58 character: {ch!r}")
        n = n * 58 + idx
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big") if n > 0 else b""
    pad = len(s) - len(s.lstrip("1"))
    return b"\x00" * pad + raw


def verify_ed25519(pubkey_bytes: bytes, msg: bytes, sig_bytes: bytes) -> None:
    if len(pubkey_bytes) != 32 or len(sig_bytes) != 64:
        raise ValueError("Invalid Ed25519 key or signature length")
    try:
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    except ImportError:
        Ed25519PublicKey = None
    if Ed25519PublicKey is not None:
        Ed25519PublicKey.from_public_bytes(pubkey_bytes).verify(sig_bytes, msg)
        return
    try:
        import nacl.signing
    except ImportError:
        raise RuntimeError(
            "No Ed25519 backend installed (install `cryptography` or `pynacl`). Refusing to skip verification."
        )
    nacl.signing.VerifyKey(pubkey_bytes).verify(msg, sig_bytes)


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def verify_item(item: dict, pubkey: bytes, label: str) -> dict:
    rec_str = item["record"]
    rec_bytes = rec_str.encode("utf-8")
    digest = hashlib.sha256(rec_bytes).digest()
    if digest.hex() != item["hash"]:
        raise RuntimeError(f"{label}: sha256(record) != hash")
    sig = b58decode(item["signature"])
    verify_ed25519(pubkey, VERDICT_PREFIX + digest, sig)
    return json.loads(rec_str)


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify leanclient.app receipt.json")
    ap.add_argument("bundle", help="Path to bundle directory (containing manifest.json)")
    ap.add_argument("receipt", help="Path to receipt.json downloaded from leanclient.app")
    ap.add_argument("--deployment", default=None, help="Optional config/deployment.json for program.so SHA-256 check")
    ap.add_argument("--online", action="store_true", help="Also fetch /api/proofs/<id>/archive and compare bytes")
    args = ap.parse_args()

    bundle_dir = Path(args.bundle).resolve()
    manifest = json.loads((bundle_dir / "manifest.json").read_text(encoding="utf-8"))
    receipt = json.loads(Path(args.receipt).read_text(encoding="utf-8"))
    pubkey = b58decode(CHECKER_KEY_B58)

    try:
        pre = verify_item(receipt["preflight"], pubkey, "preflight")
        prf = verify_item(receipt["proof"], pubkey, "proof")
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if pre.get("kind") != "preflight" or pre.get("result") != "ok":
        raise RuntimeError(f"preflight invalid result: {pre.get('result')}")
    if prf.get("kind") != "proof" or prf.get("result") != "accepted":
        raise RuntimeError(f"proof invalid result: {prf.get('result')}")
    if pre.get("statement_hash") != manifest["statement_hash"]:
        raise RuntimeError("preflight statement_hash mismatch")
    if prf.get("statement_hash") != manifest["statement_hash"]:
        raise RuntimeError("proof statement_hash mismatch")
    if prf.get("preflight_hash") != receipt["preflight"]["hash"]:
        raise RuntimeError("proof preflight_hash mismatch")
    if prf.get("archive_sha256") != manifest["solution_archive_sha256"]:
        raise RuntimeError("proof archive_sha256 mismatch")
    if pre.get("env_hash") != manifest["env_hash"] or prf.get("env_hash") != manifest["env_hash"]:
        raise RuntimeError("env_hash mismatch")

    cluster = prf["cluster"]
    prog = prf["program"]
    prover = prf["prover"]
    msg2 = (
        f"Lean Proofs ({cluster})\n"
        "Publish this proof for free. No transaction or reward.\n"
        f"program: {prog}\n"
        f"statement: {prf['statement_hash']}\n"
        f"archive: {prf['archive_sha256']}\n"
    )
    expected_id = sha256_hex((msg2 + prover).encode("utf-8"))
    if receipt.get("id") != expected_id:
        raise RuntimeError(f"proof_id mismatch: {receipt.get('id')} != {expected_id}")

    prog_so = bundle_dir / "program.so"
    if args.deployment and prog_so.exists():
        dep = json.loads(Path(args.deployment).read_text(encoding="utf-8"))
        local_sha = sha256_hex(prog_so.read_bytes())
        known = {
            v.get("sha256")
            for v in dep.get("programs", {}).values()
            if isinstance(v, dict)
        }
        if local_sha not in known:
            raise RuntimeError(f"program.so sha256 {local_sha} not found in deployment.json")

    if args.online:
        url = f"{API_BASE}/api/proofs/{expected_id}/archive"
        with urllib.request.urlopen(url, timeout=15) as resp:
            remote_bytes = resp.read()
        if sha256_hex(remote_bytes) != manifest["solution_archive_sha256"]:
            raise RuntimeError("remote archive sha256 != local solution.tar.gz")

    print(f"VERIFIED {bundle_dir.name}: proof_id={expected_id} result=accepted")
    return 0


if __name__ == "__main__":
    sys.exit(main())
