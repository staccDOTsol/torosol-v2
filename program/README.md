# ToroSOL v2 Core Program (`toro-core-v2`)

Compact, immutable Anchor v2 (`=2.0.0-rc.4`, Pinocchio `0.11`, `#![no_std]`) Solana program forked from `staccDOTsol/toro-protocol` commit `5bd3acb94987ab4b80af888efb6fca171bbe2acf` with legacy monolith modules (`router.rs`, `liq_manager.rs`, Dutch-auction `wrap.rs`, closed address references, and discretionary EOA overrides) stripped out.

## Hard invariants

- **Immutable program target**: `upgrade_authority = None` set **only after** `scripts/verify_programdata.py` confirms live `ProgramData[45:]` SHA-256 (including trailing zero padding) matches the reproducible ELF.
- **Native Token-2022 PDA authorities**: `transfer_fee_config_authority` (or `None`) and `withdraw_withheld_authority` pinned strictly to `LaunchedLst` / `WrapVault` PDAs; `freeze_authority = None`; DEX-safe extension whitelist for Orca CLMM, Raydium CPMM, Meteora DAMM v2 (direct `TransferFeeConfig` permissionless; active `TransferHook` CPI gap noted), and Lean AMM v2.
- **Stage 2 note**: only Lean Client Fair Launch raise mints (`Quote.lean:25-28,450-453`, `native=false`) restrict raises to classic SPL.
- **Zero discretionary EOA override**: no `authority` admin field on `ProtocolConfig`, no `creator` override field on `LaunchedLst` or `WrapVault`, `creator_harvest_bps = 0`, all `FeeLever`s locked to `FeeLeverMode::AutoTwap` with `ZERO_CREATOR`.
- **Real-time slot ratchet/decay preserved**: 16-slot lag-integrated `TwapRingBuffer` (`>= 15s` spacing, same-slot no-op, `>= 10 bp` T22 deadband, Zeno 2-epoch activation lockout) plus native PR #1508 `SlotReferenceFee` dual quadratic repetition ratchet (`0 bps` for casual users on 1st/2nd ref per slot).
- **`0%` default deposit/launch/wrap fee** and **`solWithdrawAuthority == None`** (`solDepositAuthority == None`) checked fail-closed on registration and every deposit/withdraw.
- **Atomic burn / POL conservation split**: `protocol_fee + crank_tip + burn + add_liq == total_harvested`, `burn_share_bps` immutable in `[5_000, 9_000]` (default `6_000/4_000`), rounding dust always favors `burn`.
- **Single placeholder ID slot**: `6g7Q98dA97xS3h45LejAWmWebMBETxvRNESEYPMNqM6P` (`base58(b"TOROSOL_V2_PLACEHOLDER_DO_NOT_TX")`, no private key exists). Replace via `scripts/set_program_id.py <DEPLOY_PUBKEY>` before any real deployment build.

## Disclosures

- `audits: 0`. No third-party audit has been performed.
- No on-chain deployment or transaction is executed by this directory. Legacy v1 programs remain untouched.
- reBase's `5%` web deposit fee is a disclosed `5%` web deposit fee (`0..500 bps` depositor-selected on-chain); ToroSOL v2 defaults to `0%` deposit fee with deterministic real-time slot ratchet/decay transfer fees.
- Lean Client proofs live under `../proofs/` (model proofs unless paired with a matching verified ELF bytecode claim).

## Files

- `programs/toro-core-v2/src/`: `lib.rs` (18 instructions: 0..9 StakePool core, 10..14 `vault-wrap` PR #694 wrapper, 15..17 Orca PDA fee levers and protocol fee collection), `state.rs`, `cpi.rs`, `fee_levers.rs`, `slot_ref_fee.rs`, `launchpad.rs`, `vault_wrap.rs`, `orca_fees.rs`.
- `crates/toro-common/`: shared `#![no_std]` math, `FeeLever`, `TwapRingBuffer`, `SlotReferenceFee`, `StakePool`, and Token-2022 TLV parsers.
- `config/build.json`: reproducible build recipe and single placeholder `program_id` slot.
- `config/deployment.template.json`: unsigned deployment template and rollout gates.
- `scripts/set_program_id.py`: single-slot pubkey updater.
- `scripts/build_reproducible.sh`: deterministic sBPF build script (`SOURCE_DATE_EPOCH=0`, `--locked`, `--remap-path-prefix`, strip, rent/SHA-256 readout).
- `scripts/verify_programdata.py`: stdlib-only local ELF and live RPC `ProgramData[45:]` SHA-256 + `upgrade_authority == None` verifier.
- `docs/STAGE2_LONGTAIL_AND_NATIVE_T22.md`: Stage 2 native Token-2022 venue matrix (`Orca CLMM`, `Raydium CPMM`, `Meteora DAMM v2`, `Lean AMM v2`), `cascades.md` literal-addition gate, `Kingmakers.md` read-only telemetry stance, and `TransferHook` policy.
