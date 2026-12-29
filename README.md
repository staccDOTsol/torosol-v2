> **Support independent research (one-time or monthly):** [Sponsor on GitHub Sponsors](https://github.com/sponsors/staccDOTsol)

# ToroSOL v2

Immutable, reproducible, native Token-2022 Solana program (`toro-core-v2`), Lean `4.36.0` `Std` model proofs, single-CTA web interface, and dry-run-default keeper/indexer.

## Live mainnet deployment (finalized, immutable)

- **Program ID**: `54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC`
- **ProgramData**: `7t9mpBDZzRxxXZaNLspx4GiV7CLz1evkghZuv6WF8iXz` (deploy slot `486,484,904`)
- **Upgrade authority**: `None` (permanently frozen via `Ue2j6jpU8Kgjtbyan2t4m4AVsVLzSZbSWB1wwA2Esgqf3jBQy7iWYLLR735jpkW8XMuZSnqkWUKv82aPXNA1efE`)
- **ELF**: `239,568` bytes (`sbpfv3-solana-solana`, `e_flags = 3`, `617,755,375` lamports locked rent)
- **SHA-256 (incl. `15` trailing zero bytes)**: `9292607c62b39a2fc07fbe75d837bf4b68f1f9a4a799bec519b7ed114de10e2b`
- **ProtocolConfig PDA**: `uoojwu895TJZG9TM66ZULtMHzhGuQ5ni1HziRHZtQgb` (`60/40` burn/POL, `0%` default deposit fee, `MostAggro AutoTwap`, zero discretionary EOA override)
- **Orca `WhirlpoolsConfig`**: `5gBdTqeTTZQ6TfjZPbugptaJay5sWgy5d6ywNs8da775` (authorities handed to immutable PDA `FaG3kgmDuFLGdkXbyckjRsPkiyGfxu93y2GCq8BqrbGH`)
- **Lean Client**: `https://leanclient.app/p/54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC/mainnet-beta`
- **Web UI**: `https://torosol.fun/v2/`

## Disclosures

- `audits: 0`. No third-party audit has been performed.
- Lean Client proofs under `proofs/` are **model proofs** (`Std` only, Lean `4.36.0`), not compiled sBPF bytecode equivalence proofs unless paired with a matching verified bytecode claim.
- reBase's `5%` web deposit fee is a disclosed `5%` web deposit fee (`0..500 bps` depositor-selected on-chain); ToroSOL v2 defaults to `0%` deposit fee with deterministic real-time slot ratchet/decay transfer fees (`TwapRingBuffer` + PR #1508 `SlotReferenceFee`).
- Legacy v1 `toroSOL` (`Gmd2K22W...`) and `62sN5ruW...` remain separate and untouched.

## Layout

- `program/`: compact immutable Anchor v2 (Pinocchio, `#![no_std]`) core program (`toro-core-v2`), reproducible build config, `verify_programdata.py`, and standalone `LiteSVM` E2E tests.
- `proofs/`: `6` Lean `4.36.0` `Std` proof bundles (`163` unique theorems), `PROOF_INDEX.md`, `proof_index.json`, `replay.py`, and `verify_receipts.py`.
- `ui-docs/`: Vite + React + TypeScript single-CTA UI, honest DefiLlama adapter, `DISCLOSURES.md`, `llms.txt`, and `stage-roadmap.md`.
- `keeper-ops/`: permissionless dry-run-default keeper, read-only receipt/side-pool telemetry indexer, Stage 2 `cascades.md` gate CLI, and `DEPLOY_RUNBOOK.md`.
- `_ref/`: technical reference specification (`REBASE_LEANCLIENT_SPEC.md`).
