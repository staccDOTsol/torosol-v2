# ToroSOL v2 Lean 4.36.0 Proof Bundles (`leanclient.app` Free Format)

Standalone, zero-Mathlib (`Std` only) Lean `4.36.0` (commit `611c117bfaf7`) proof packages formatted for `leanclient.app`'s free model-proof lane (`0 SOL`, `2` off-chain Ed25519 `signMessage` signatures per claim, environment `lean-4.36.0-kit-0.2.0`, `env_hash: 2b3627611d0984189b16cce3d4f8d73b5dab4292b07a54ca729686cb32330c85`).

See [PROOF_INDEX.md](PROOF_INDEX.md) and `proof_index.json` for the clickable 5-layer recursive dependency ladder covering all **163 unique Lean `4.36.0` theorems** (`146` domain theorems inside `Bounty.Target` + `17` `RatHelpers` lemmas).

## Status & Scope (Honest Disclosure)
- **Proof class**: **Mathematical model proofs only.** None of these bundles prove compiled Rust source or Solana sBPF bytecode equivalence, nor do they substitute for independent security audits (`audits: 0`).
- **Zero cheats**: Zero `sorry`, `admit`, `native_decide`, `bv_decide`, `unsafe`, `partial def`, `implemented_by`, `extern`, or custom axioms. All target and sanity theorems depend only on subsets of Lean's standard axioms (`propext`, `Classical.choice`, `Quot.sound`).
- **Signing status**: Staged and locally replayed with `-DwarningAsError=true`. No signatures have been requested and nothing has been uploaded. Each `bounty.json` keeps `"program": null` until ToroSOL v2 is deployed, ProgramData SHA-256 is verified, and upgrade authority is burned to `null`.
- **Transfer-fee honesty**: ToroSOL transfer-fee levers are deterministic knobs derived in real time from slot time (ratcheting up with use and decaying down over time), not arbitrary overrides. Contrast with `reBase`'s **disclosed `5%` web deposit fee** (`0..500 bps` depositor-selected on-chain); ToroSOL v2 defaults to a **`0%` deposit fee**.
- **Orca dynamic-fee honesty**: Orca `AdaptiveFeeTier` covers `min = 0` to `MAX_ORCA_FEE_RATE = 60_000` (`600 bps`, denom `1_000_000`) and protocol fee `min = 0` to `MAX_ORCA_PROTOCOL_FEE_RATE = 2_500` (`25%` of swap fee, denom `10_000`), routed via `CollectProtocolFeesV2` PDA into the burn/POL split. Note `SetAdaptiveFeeConstants` uses unix timestamp and resets volatility variables.

## Bundle Inventory (163 Unique Lean `4.36.0` Theorems)

| Bundle | Stage | Unique | Domain in `Bounty.Target` | Helpers | Source |
| - | - | - | - | - | - |
| `stage0_fee_math_and_nav` | 0 | 48 | 31 | 17 | `torosol` `5d3427b5` (`RatHelpers`, `EpochFeeMath`, `T22Flywheel`) |
| `stage0_clmm_and_sanctum` | 0 | 24 | 24 | 0 | `torosol` `5d3427b5` (`ClmmAndDeadzone`, `SanctumAndRedTeam`) |
| `stage0_keeper_inventory` | 0 | 22 | 22 | 0 | `torosol` `5d3427b5` (`KeeperInventory`) |
| `stage0_slot_ref_and_fee_levers` | 0 | 20 | 20 | 0 | `toro-protocol` `5bd3acb9` (`slot_reference_fee.rs`, `fee_lever.rs`) + Orca PDA config |
| `stage0_extremes_and_capacity` | 0 | 24 | 24 | 0 | Extremes (`0`, `1`, `u64::MAX`, `u128::MAX`, `mint_capacity`, `0..60_000`/`0..2_500`, 4 inductive traces) |
| `stage1_cascades_model` | 1 | 25 | 25 | 0 | `cascades.md` gist `6979b7e4` + `cascades-lean` `ebba30b6` (Mathlib companion) |
| **Total unique** | 0+1 | **163** | **146** | **17** | **0 `BlenderInterop` (8 closed-program theorems stripped)** |

Note: `stage0_clmm_and_sanctum` includes a local copy of `Solution/RatHelpers.lean` so its `solution.tar.gz` compiles standalone inside Lean Client's isolated checker; those 17 lemmas are counted once under `stage0_fee_math_and_nav`.

## What Was Stripped and Why
- `BlenderInterop.lean` (8 theorems from `torosol-next/all/formal/ToroFormal/BlenderInterop.lean`) is omitted because all `blender_*` v1/v2 programs are permanently closed on-chain and are not part of ToroSOL v2 core.
- `cascades-lean` (`v2-upgrade` `ebba30b6`, 13 modules, 198 theorems, `6608/6608` jobs green on Lean `v4.36.0`) depends on `mathlib`. Because Lean Client's hosted image has **no Mathlib**, `stage1_cascades_model` distills the exact rational and natural-number core into pure `Std` (`Bounty.lean`, `Bounty/Sanity.lean`, `Solution.lean`) and links `cascades-lean` via `verify.repo` / `verify.commit`.

## Lean Client File Layout Rule
`leanclient.app` validates tar archive paths with strict regexes:
- `statement.tar.gz`: `^(Bounty(\/[A-Za-z0-9_]+)*\.lean|program\.so|README\.md|bounty\.json)$` (`5 MiB` gz max)
- `solution.tar.gz`: `^Solution(\/[A-Za-z0-9_]+)*\.lean$` (`10 MiB` gz max)

Each bundle stores `manifest.json`, `statement.tar.gz`, and `solution.tar.gz` alongside its source files; `manifest.json` stays **outside** both tarballs and records `statement_hash`, `solution_archive_sha256`, exact `signMessage` payloads, axiom audit output, and explicit omissions.

## Research Citations & Explicit Market-Structure Caveats
- **`cascades.md`** (`https://gist.github.com/staccDOTsol/6979b7e4d1e021c2df1bff265708cebf`): proves a feasible restored-support complete-graph schedule (`P`, `V`, `T`, `B_1`), zero free burn at `S_M = 0`, scale invariance under `L -> lam * L`, fixed-mean increasing yield `Y_M -> 4f * kappa * n * mu / (n + 1)`, fixed-spread decreasing yield, literal-addition gate `G(v) > S_M * (2mM + m - 1) / (M * (mM - 1))` (strict equality fails), and unequal-family `T`. Explicit caveat: **gross burn yield on pool capital is not consolidated net profit** (backing, external price drift, LVR, outside arb extraction, nonexempt legs, router hops, fixed gas, and the full shock/return cycle must enter the net ledger; no perpetual-motion claim).
- **`Kingmakers.md`** (`https://gist.github.com/staccDOTsol/d188f1d24a0265c2ed533347cbcae47a`, empirical market-structure reference; zero personal contact details reproduced): documents that recurring side-pool LP wallets outside identical bonding curves lift graduation from `5.6%` to `12.0%` (replicated on `181,768` launches), with unbounded retail loss on graduated charts. Used strictly for defensive market-structure transparency (side-pool attribution and organic vs recurring-LP telemetry in UI/keeper), never for rigging or wash automation.

## Replay, Packaging, and Receipt Verification
```bash
# Build deterministic tarballs, validate bounty.json schema, replay with Lean 4.36.0 + -DwarningAsError=true
python3 package_and_verify.py

# Replay one bundle directly
python3 replay.py stage0_extremes_and_capacity

# After stacc signs the 2 off-chain messages (0 SOL) and downloads receipt.json from leanclient.app
python3 verify_receipts.py stage0_fee_math_and_nav path/to/receipt.json --online
```

## Two-Signature Free Submission Flow (After Program Freeze)
1. Deploy ToroSOL v2, verify ProgramData SHA-256 (from byte 45 onward including zero padding), and burn upgrade authority to `null`.
2. Set `"program": "<FINAL_PROGRAM_ID>"` in each `bounty.json` (optionally place `program.so` in the bundle dir) and re-run `python3 package_and_verify.py`.
3. Sign Message 1 (`manifest.json["sign_message_1_utf8"]`) and `POST /api/statements` with `statement.tar.gz`, `Content-Type: application/gzip`, `X-Wallet`, `X-Signature`.
4. Poll `GET /api/statements/<statement_hash>` until `preflight` succeeds (`result: "ok"`).
5. Sign Message 2 (`manifest.json["sign_message_2_utf8_template"]` with real program ID) and `POST /api/proofs/<statement_hash>` with `solution.tar.gz`.
6. Verify the returned `receipt.json` with `python3 verify_receipts.py <bundle> receipt.json --online`.

## Explicit Cross-Bundle Omissions (Rust/Runtime Surface Not Modeled)
- Compiled sBPF v3 bytecode semantics and LLVM lowering.
- Solana runtime account borrowing, CPI reentrancy, PDA signer checks, rent-exemption enforcement, and syscall behavior (`sol_invoke_signed_rust`, `sol_try_find_program_address`, `sol_get_rent_sysvar`, `sol_panic_`, `abort`, etc.).
- Live StakePool stake-account liquidity queues, Orca Whirlpool tick-array crossing, `SetAdaptiveFeeConstants` unix clock drift, and RPC slot lag.
- Topological limits, continuous CLMM curves, and `Asymptotics.IsBigO` (covered externally in Mathlib repo `staccDOTsol/cascades-lean` at `ebba30b6e5ec77f21c644300b7c82fd93f6a0992`).
