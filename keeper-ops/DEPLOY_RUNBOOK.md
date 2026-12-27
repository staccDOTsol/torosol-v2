# ToroSOL v2 Unsigned Deploy and Lean Client Runbook

Status: **unsigned, paused pending explicit user approval**.
Scope: Stage 0 (core ToroSOL v2) -> Stage 1 (`cascades.md` Lean Client proof pack) -> Stage 2 (multifamily native Token-2022 longtail wrappers).
No transactions are broadcast by scripts in `keeper-ops/`. `keeper.ts` defaults to dry-run and refuses `--send` unless BOTH `--confirm-broadcast` and `--signer <path>` are supplied explicitly.

## Non-Negotiable Preconditions

1. **Leave operator EOA `331n` untouched**: `331nEBz4...` currently holds `0.0593 SOL`. Do not deploy from it and do not pass it as `--signer` in v2 keeper flows.
2. **Never close `62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP`**: 9 live legacy v1 coins depend on it (`0.158 SOL`, `1.060 USDC`, `0.078 toroSOL`). `chain.ts` blocks `62sN5ruW...` as well as closed legacy programs (`toroWtvp...`, `62c8kgj1...`, `HKiSnPXa...`).
3. **Leave running `mac1` daemons untouched**: `holosol_local_proxy.mjs`, `63_bump_walker_daemon.ts`, `65_nxn_mesh_seeder.ts`.
4. **Stay 100% native Token-2022**: All three direct DEXs natively support Token-2022 `TransferFeeConfig` permissionlessly: Orca CLMM (`util/v2/token.rs:240`), Raydium CPMM (`utils/token.rs:254-359`), and Meteora DAMM v2 (`utils/token.rs:72-156,223-260`, active `TransferHook` CPI gap noted). Only **Lean Client's Fair Launch `Quote.lean:25-28,450-453`** hardcodes `native=false` for `entrypointCpmm`/`entrypointDamm`/`entrypointDlmm` raise mints. Do not downgrade the core LST to classic SPL.
5. **Honest baseline comparisons**:
   - Deposit fee: ToroSOL v2 direct StakePool deposit fee is `0%` (`0 bps`). Compare accurately against reBase's **disclosed 5% web deposit fee** (`0..500 bps` depositor-selected on-chain).
   - Transfer-fee levers: preserve real-time deterministic `SlotReferenceFee` / `EpochFeeMath` ratchet and decay mechanics (ratchets up with use, decays down over slot time) owned by immutable PDAs with hard ceilings and zero discretionary EOA override.
   - Audits and proofs: `audits: 0`. Model proofs prove mathematical properties of hand-written Lean `4.36.0` `Std` models, never bytecode equivalence until separate source/bytecode claims are accepted.
   - Empirical references: `cascades.md` (gist `6979b7e4d1e021c2df1bff265708cebf`) and `Kingmakers.md` (gist `d188f1d24a0265c2ed533347cbcae47a`, read-only side-pool telemetry only).

## Stage 0: Core ToroSOL v2 Build, Immutable Deploy, and Proof Upload

### 0.1 Dedicated Deploy Wallet Funding (Manual Approval Gate)

- [ ] Generate or select a **fresh dedicated deploy keypair** offline (outside this repo; never commit keys or `.env` files).
- [ ] Budget SOL from live mainnet rent measurements:

| Item | Estimated SOL | Lock Status |
| - | - | - |
| Compact stripped core ELF (`toro_core_v2.so`, `255,224 B`) | `0.658069575 SOL` (`422,300` + `657,647,275` lamports live) | Permanently locked after authority burn |
| Split `reBase`-sized pair (`~325 KB`) | `~0.84 SOL` | Permanently locked after authority burn |
| Reference monolith (`765 KB`, `62sN` size) | `~1.973 SOL` | Avoid; `toro_core_v2.so` saves `~1.315 SOL` |
| Temp upload buffer + deploy tx fees | `0.10 to 0.30 SOL` | Buffer excess refunded on finalize |
| Config PDA + T22 mint + Sanctum StakePool init | `0.02 to 0.05 SOL` | Rent-exempt accounts |
| Orca CLMM pool + dynamic tick arrays + position NFT | `~0.015 to 0.05 SOL` | Rent-exempt accounts (plus user-chosen LP seed) |
| Lean Client listing + free `Std` model proofs | `0 SOL` | Off-chain Ed25519 `signMessage` only |

- [ ] Fund only the dedicated deploy wallet (e.g. `~1.0 to 1.5 SOL` for compact core + pool rent, plus chosen LP seed). Leave `331n` at `0.0593 SOL`. `Fwd8W2RJ` holds `0.0913 SOL` only if independently confirmed unused; do not touch otherwise.

### 0.2 Reproducible sBPF Build (Offload Heavy Builds to `root@amd`)

- [ ] Do not run heavy `cargo build-sbf` on `mac1` while `ThirdJointRateSixteenth` is active (`106 GiB` floor). Build in two clean passes on Linux x86-64 (`root@amd`) matching `program/` instructions and clean `/root/tmp-*` afterwards.
- [ ] Verify:
  1. Target `program.so` uses fresh `declare_id!` matching the dedicated program keypair (zero `toroWtvp`/`62c8`/`blender` refs).
  2. Both clean passes produce byte-for-byte identical stripped sBPF ELF bytes.
  3. Zero local path leaks inside ELF strings.
  4. Record `payload_bytes` (zero-padded, never truncated) and full `sha256(program.so)` including any trailing zero pad. Current staged reproducible build (`program/artifacts/toro_core_v2.so`): `255,224 B`, `ProgramData = 255,269 B`, SHA-256 `0ce424f6553d03e4b880c434fad3a95e7feccc8806afd3f53bf23cffa27c360a` (placeholder ID `6g7Q98dA97xS3h45LejAWmWebMBETxvRNESEYPMNqM6P`, swap before deploy via `scripts/set_program_id.py`).

### 0.3 Deploy Program Buffer (Unsigned Prep, Confirm Before Broadcast)

- [ ] Check live cluster and balance against the dedicated deploy keypair only:

```bash
solana config set --url <MAINNET_RPC_URL>
solana balance <DEPLOY_KEYPAIR_PUBKEY>
```

- [ ] Deploy compact core program using explicit keypair path (no implicit default):

```bash
# USER APPROVAL REQUIRED BEFORE EXECUTING:
solana program deploy <PATH_TO_PROGRAM_SO> \
  --program-id <PROGRAM_KEYPAIR_JSON> \
  --keypair <DEPLOY_KEYPAIR_JSON> \
  --upgrade-authority <DEPLOY_KEYPAIR_JSON>
```

### 0.4 Verify Live ProgramData SHA-256 BEFORE Authority Burn

Loader-v3 (`BPFLoaderUpgradeab1e11111111111111111111111`) preserves prior allocation and zero-fills unused tail bytes. Always hash `programdata.data[45:]` including trailing zeros.

- [ ] Run read-only preflight via `keeper.ts` (dry-run default, `--allow-mutable-dry-run` only for this pre-freeze check):

```bash
bun run keeper-ops/keeper.ts \
  --rpc <MAINNET_RPC_URL> \
  --backup-rpc <BACKUP_RPC_URL> \
  --program-id <PROGRAM_ID> \
  --expected-sha256 <EXPECTED_FULL_PAYLOAD_SHA256> \
  --allow-mutable-dry-run
```

- [ ] Confirm JSON output shows `programCheck.hashMatches: true`, `slotLag.ok: true`, and exact `payloadBytes`. Stop immediately if `hashMatches` is `false`.

### 0.5 IRREVERSIBLE Upgrade-Authority Burn

> WARNING: **IRREVERSIBLE ACTION.** Burning upgrade authority to `null` permanently locks all ProgramData rent (`~0.40 to 0.84 SOL`), permanently prevents bug fixes or upgrades, and permanently prevents closing the program to reclaim rent. Only proceed after 0.4 passes on two independent RPCs and explicit user confirmation.

- [ ] Execute only after explicit user sign-off:

```bash
# IRREVERSIBLE: USER APPROVAL REQUIRED BEFORE EXECUTING:
solana program set-upgrade-authority <PROGRAM_ID> \
  --keypair <DEPLOY_KEYPAIR_JSON> \
  --final
```

- [ ] Re-verify immutability WITHOUT `--allow-mutable-dry-run`:

```bash
bun run keeper-ops/keeper.ts \
  --rpc <MAINNET_RPC_URL> \
  --backup-rpc <BACKUP_RPC_URL> \
  --program-id <PROGRAM_ID> \
  --expected-sha256 <EXPECTED_FULL_PAYLOAD_SHA256>
```

- [ ] Confirm `programCheck.isImmutable: true`, `programCheck.upgradeAuthority: null`, and `programCheck.hashMatches: true`.

### 0.6 Config PDA, Native T22 Mint, and Sanctum StakePool Init

- [ ] Initialize core `config` PDA with:
  - Deterministic `SlotReferenceFee` ratchet/decay parameters and hard fee ceiling (zero discretionary EOA override).
  - Immutable atomic burn / POL conservation split.
  - Default `0%` (`0 bps`) deposit fee.
- [ ] Initialize native Token-2022 mint with `TransferFeeConfig` and `MetadataPointer`:
  - `transferFeeConfigAuthority` = immutable program PDA.
  - `withdrawWithheldAuthority` = immutable program PDA.
  - `freezeAuthority` = `null` (permanently revoked).
- [ ] Initialize unmodified Sanctum `SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY` StakePool:
  - `mintAuthority` = Sanctum withdraw-authority PDA.
  - `solDepositFee` = `0/10000` (`0%`).
  - `solWithdrawAuthority` = `null`.
- [ ] Verify live mint and StakePool state via `receipts.ts`:

```bash
bun run keeper-ops/receipts.ts \
  --rpc <MAINNET_RPC_URL> \
  --program-id <PROGRAM_ID> \
  --mint <TOROSOL_V2_MINT> \
  --stake-pool <STAKE_POOL_PUBKEY> \
  --expected-sha256 <EXPECTED_FULL_PAYLOAD_SHA256> \
  --out-dir ./receipts-out
```

### 0.7 Orca CLMM Native Token-2022 Pool Seed

- [ ] Check venue compatibility first with `longtail_gate.ts`:

```bash
bun run keeper-ops/longtail_gate.ts route \
  --standard token_2022 \
  --venue orca-clmm \
  --transfer-fee \
  --avoid-launch-fee
```

- [ ] Initialize SOL / ToroSOL v2 Orca Whirlpool (`whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`, `ts=8`, dynamic tick arrays, Token-2022 Position NFT) centered around live StakePool NAV.
- [ ] Optional `WhirlpoolsConfig` handover (unsigned, `mac2` `12Nqk2jy...` only, see `../program/docs/ORCA_CONFIG_HANDOVER_SPEC.md`): pick a `12N`-owned config (e.g. `Fc4FwZYyBaimBsYf6EJPyNbN9Finyxcok2A6wGqVNRtf` at `default_proto=2500`, or `5gBdTqeTTZQ6TfjZPbugptaJay5sWgy5d6ywNs8da775` and bump `default_proto` from `1` via PDA). **Do NOT pick `2JFwRaPC...` or `7f194Xfj...`** (`fee_auth = collect_auth = DU9q5Jed...`, not `12N`). Create a fresh `AdaptiveFeeTier` (`0..60_000` pool fee, `0..2_500` protocol fee, PDA `delegated_fee_authority`), and hand `fee_authority` + `collect_protocol_fees_authority` to the immutable `[b"v2-orca-auth"]` PDA (`CollectProtocolFeesV2`).
- [ ] Seed initial LP from user-approved amount only after dry-run simulation passes.

### 0.8 Lean Client (`leanclient.app`) `0 SOL` Listing and 2-Signature Proof Upload

Exact contract from `_ref/REBASE_LEANCLIENT_SPEC.md` (`lean-4.36.0-kit-0.2.0`, `env_hash: 2b3627611d0984189b16cce3d4f8d73b5dab4292b07a54ca729686cb32330c85`, checker `9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC`, `Std` + `lean-solana-kit v0.2.0` + `lean-svm`, **no Mathlib**).

- [ ] Confirm all 6 bundles under `../proofs/` (`stage0_fee_math_and_nav/`, `stage0_clmm_and_sanctum/`, `stage0_keeper_inventory/`, `stage0_slot_ref_and_fee_levers/`, `stage0_extremes_and_capacity/`, `stage1_cascades_model/`; index at `../proofs/PROOF_INDEX.md` and `../proofs/proof_index.json`, `163` theorems total) pass local Lean `4.36.0` replay with `-DwarningAsError=true`, `Bounty.Sanity.satisfiable`, `Bounty.Sanity.discriminates`, and axioms subset of `{propext, Classical.choice, Quot.sound}`.
- [ ] Package `statement.tar.gz` containing only allowed paths: `Bounty.lean`, optional `Bounty/Sanity.lean`, `README.md`, `bounty.json` (`version: 1`, `env`, `cluster`, `program`, `verify: {repo, commit}`, `campaign: null`), and optional `program.so` (exact zero-padded `ProgramData[45:]`).
- [ ] Compute `statement_hash` = SHA-256 of lexicographically sorted `<sha256_hex>  <path>\n` lines.
- [ ] **Signature 1 (off-chain, `0 SOL`, no tx)** with prover wallet over exact UTF-8 message ending in `\n`:

```text
Lean Proof Market (mainnet-beta)
I am uploading this statement package for the checker's preflight.
statement: <statement_hash>
```

- [ ] `POST https://vault-api-production-0901df16.up.railway.app/api/statements` with `Content-Type: application/gzip`, `X-Wallet: <base58>`, `X-Signature: <base58_ed25519>`, body `statement.tar.gz`.
- [ ] Poll `GET /api/statements/<statement_hash>` until `preflight.result == "ok"` and `chain_match == "match"`.
- [ ] Package `solution.tar.gz` (`Solution.lean` importing `Bounty` with `theorem Solution.target : Bounty.Target`). Compute `archive_sha256`.
- [ ] **Signature 2 (off-chain, `0 SOL`, no tx)** with prover wallet over exact UTF-8 message ending in `\n`:

```text
Lean Proofs (mainnet-beta)
Publish this proof for free. No transaction or reward.
program: <PROGRAM_ID>
statement: <statement_hash>
archive: <archive_sha256>
```

- [ ] `POST /api/proofs/<statement_hash>` with `Content-Type: application/gzip`, `X-Wallet`, `X-Signature`, body `solution.tar.gz`.
- [ ] Record canonical `proof_id = sha256(message_2_utf8 + prover_base58)` and archive `receipt.json`. Verify Ed25519 checker signature over `b"\xfflean-proof-market verdict v1\n" + sha256(record).digest()`.
- [ ] Label proof honestly as **model proof** (not bytecode equivalence) in UI, `README.md`, and `RECEIPTS.md`.

### 0.9 DefiLlama Adapter PR Prep

- [ ] Point adapter PR to `../ui-docs/defillama-adapter/index.js`.
- [ ] Verify TVL counts only native SOL in StakePool / custody excluding rent-exempt reserve floor, treasury, and external LP.
- [ ] Declare `audits: 0`, `chains: ["Solana"]`, and link `RECEIPTS.md` + `leanclient.app/proofs/<proof_id>`.
- [ ] Open PR only after Stage 0 mainnet verification passes.

## Stage 1: `cascades.md` Proof Package Upload

- [ ] Verify `../proofs/` Stage 1 `cascades.md` bundle is **pure Lean `4.36.0` `Std`** (no Mathlib, matching `lean-4.36.0-kit-0.2.0`) covering `P`, `V`, `T`, `B`, fixed-mean increasing yield, fixed-spread decreasing yield, literal-addition test `G(v)`, unequal-family `T`, and net-ledger conservation.
- [ ] Link full Mathlib `staccDOTsol/cascades-lean` (`v2-upgrade` `ebba30b6`, `6608/6608` jobs green on `v4.36.0`) via `bounty.json` `verify.repo`/`commit` as external real-analysis companion.
- [ ] Submit using the exact 2-signature `0 SOL` flow in Section 0.8.
- [ ] Ensure every statement and UI readout explicitly states:
  1. Gross burn yield on pool capital is not consolidated net profit.
  2. `B = f * T + O(f^2)` is first-order asymptotic, not a numeric error bound or global arb optimality proof.
  3. Fixed mean increases toward `4*f*kappa*n*mu/(n+1)`; fixed outer spread **decreases** with `M`.

## Stage 2: Iterative Multifamily Longtail Wrapper Deploys

Pool count grows quadratically (`P = N(N-1)/2` where `N = sum m_a`). Expand strictly one step at a time and only when real external volume clears pool rent and fixed costs.

### 2.1 Pre-Launch Literal-Addition Gate (Mandatory Before Every Family Add)

- [ ] Evaluate the candidate underlying family shock `v` against the live external shock vector `u_1..u_M`:

```bash
bun run keeper-ops/longtail_gate.ts gate \
  --shocks <u1,u2,...> \
  --wrappers <n> \
  --candidate <v>
```

- [ ] Require exit code `0` (`verdict: "PASS"`, meaning `G(v) > S_M*(2*m*M + m - 1)/(M*(m*M - 1))`). Treat `FAIL` (near-median shock) as a yield-dilution warning.
- [ ] Inspect fixed-mean vs fixed-spread dual readout:

```bash
bun run keeper-ops/longtail_gate.ts compare --M <M> --wrappers <n>
```

- [ ] For unequal wrapper counts `m_a`, compute exact `P`, `V`, `T`, `B`:

```bash
bun run keeper-ops/longtail_gate.ts unequal \
  --families "<m1:u1>,<m2:u2>,<m3:u3>" \
  --capital <L> \
  --kappa <kappa> \
  --fee <f>
```

### 2.2 Quadratic Rollout Sequence (Manual Approval Per Step)

| Step | Configuration | Total Assets `N` | Pools `P = N(N-1)/2` | Est. Pool + Tick Rent (excl. LP seed) |
| - | - | - | - | - |
| 2a | `M=2, n=1` | `4` | `6` | `~0.090 SOL` |
| 2b | `M=2, n=2` | `6` | `15` | `~0.225 SOL` |
| 2c | `M=3, n=2` | `9` | `36` | `~0.540 SOL` |
| 2d | `M=4, n=2` | `12` | `66` | `~0.990 SOL` |

Re-quote live rent exemption on RPC prior to each step (`getMinimumBalanceForRentExemption`).

### 2.3 Native Token-2022 Venue Routing

| Venue | Direct Native T22 + `TransferFeeConfig` | Lean Fair Launch Raise Mint | Launch Fee | Status |
| - | - | - | - | - |
| Orca CLMM (`whirLbMi...`) | Yes (`util/v2/token.rs:240`) | N/A (direct seed) | `0 bps` direct seed | Primary Stage 2 mesh venue |
| Raydium CPMM (`CPMMoo8L...`) | Yes (`utils/token.rs:254-359`) | Classic SPL only (`Quote.lean:25-28,450-453`) | `0 bps` direct / `500 bps` Fair Launch | Direct T22 OK; `deposit.rs:158` upstream bug PR pending |
| Meteora DAMM v2 (`cpamdpZC...`) | Yes (`utils/token.rs:72-156,223-260`) | Classic SPL only (`Quote.lean:25-28,450-453`) | `0 bps` direct / `500 bps` Fair Launch | Direct T22 OK; active `TransferHook` CPI gap noted |
| Lean AMM v2 | Yes | Yes (native T22 OK on `ExtendedQuote.lean`) | `500 bps` (disclosed Fair Launch fee) | Secondary T22-compatible venue (`Issue #2` on `origin/v2`) |

### 2.4 Seeder, LRU Keeper, and Side-Pool Telemetry

- [ ] Reuse pool-init patterns from `torosol-next/all/src/65_nxn_mesh_seeder.ts` and `67_deepen_nxn_mesh.ts` strictly dry-run first, targeting only the v2 frozen `programId` and Orca CLMM config.
- [ ] Run `keeper.ts` in dry-run mode using `CoinLruScheduler` (`5d3427b` fix across both `mintA` and `mintB` so base58 ordering never starves high-letter coins).
- [ ] Publish read-only `receipts.json` + `RECEIPTS.md` including `sidePoolTelemetry` (`>= 50%` and `79 to 99%` fee-tier detection + recurring LP wallet clustering, citing `Kingmakers.md` `d188f1d24a0265c2ed533347cbcae47a` and `cascades.md` `6979b7e4d1e021c2df1bff265708cebf`). Keep all automation strictly observational with zero wash, rigging, or dump behavior.

## Keeper Broadcast Guard Verification

`keeper.ts` refuses broadcast in all of the following cases:

1. Default invocation (no `--send`): exits with `mode: "dry-run"`, `allowedToBroadcast: false`.
2. `--send` without `--confirm-broadcast`: immediate exit code `3`.
3. `--send` without `--signer <path>`: immediate exit code `3` (never reads `id.json`, `hooked.json`, or `331n`).
4. `--send` combined with `--allow-mutable-dry-run`: `mode: "refused"`.
5. `upgrade_authority != null`, SHA-256 mismatch, blocked legacy program ID (`toroWtvp`, `62c8kgj1`, `HKiSnPXa`, `62sN5ruW`), or RPC slot lag > limit: `mode: "refused"`.
6. Even when every guard passes, `keeper-ops` emits `REFUSED_TO_BROADCAST` (`allowedToBroadcast: false`); real signed execution stays gated behind an explicit user-approved deploy harness.
