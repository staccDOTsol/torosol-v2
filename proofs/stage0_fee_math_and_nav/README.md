# Stage 0: Epoch Fee Math, NAV Monotonicity, and T22 Conservation

Model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, Lean `4.36.0` commit `611c117bfaf7`, `Std` only, zero Mathlib).

## Scope
Ported from `staccDOTsol/torosol` (`5d3427b5b04d4ba6481acc3fb158bb1d4b20c54b`, `formal/ToroFormal/{RatHelpers,EpochFeeMath,T22Flywheel}.lean`).
Covers 48 unique Lean theorems (17 rational helper lemmas in `Solution/RatHelpers.lean`, 25 `EpochFeeMath` theorems, and 6 `T22Flywheel` theorems).

Key invariants proved in `Solution.target : Bounty.Target`:
1. Single-leg and double-leg exact multiplicative Token-2022 break-even formulas (`be1Mult`, `be1Bps`, `be2Mult`, `be2Bps`), super-additivity, and resting band vs surge threshold separation across Epoch 1102/1103/1104 rates (`150, 200, 300, 375, 386, 450, 500` bps).
2. Deterministic linear-vs-multiplicative undershoot characterization (`t + m < be1Bps t` iff `m * (10000 - t) < t^2`) and patched multiplicative soundness.
3. Exact 60/40 burn+redeem split conservation and strict `toroSOL` NAV monotonicity under StakePool floor division.
4. Capture ratio monotonicity in `t22` and `launch_muleta_maxWithFee_solvency` rounding safety.
5. Recursive depth-2 unwrap hurdle, Epoch 1103 withdrawal cliff drop, mint-withheld threshold conservation, and consolidated underlying conservation under self-arb.

## Honest Omissions
- **Model proof only**: this bundle verifies mathematical properties over exact `Rat` and `Nat` definitions. It does **not** prove Rust source or sBPF bytecode equivalence, nor does it model Solana CPI runtime behavior, syscalls, rent accounts, or signature verification.
- Obsolete `BlenderInterop.lean` (8 theorems for permanently closed `blender_*` programs) is intentionally omitted from Stage 0 v2.
- `program` in `bounty.json` is `null` until the ToroSOL v2 ELF is deployed, hash-verified, and frozen (`upgrade_authority = null`). Update `program` and optionally add `program.so` before submitting the 2 off-chain wallet signatures (`0 SOL`).
- Note on ToroSOL transfer fees: transfer-fee levers are deterministic knobs derived in real time from slot time (ratcheting up with use and decaying down over time), not arbitrary manual overrides. See `stage0_slot_ref_and_fee_levers` for the real-time ratchet/decay model proof.
