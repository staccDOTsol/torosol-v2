# Stage 0: Arithmetic, Sovereign-State, Orca Fee-Knob, and Mint-Capacity Extremes

Pure Lean `4.36.0` `Std` model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, commit `611c117bfaf7`, zero Mathlib).

## Scope (24 Unique Theorems in `Solution.target : Bounty.Target`)
Covers boundary, extreme, and inductive multi-step trace cases rather than only nominal interior points:
1. **Arithmetic and fee extremes**: `0`, `1`, `u64::MAX`, `u128::MAX`, `MAX_FEE_BASIS_POINTS` (`10_000`), hard T22 ceiling (`1_000 bps`), Orca `MAX_ORCA_FEE_RATE` (`60_000`, `600 bps`), Orca `MAX_ORCA_PROTOCOL_FEE_RATE` (`2_500`, `25%`), `min = 0` adaptive base/protocol fee floors, max volatility accumulator clamping, `0` and `u64::MAX` elapsed slot gaps, epoch-boundary `older`/`newer` switch, and exact zero-round / floor-rounding leftovers.
2. **Sovereign-state extremes**: empty vault (`reserve = 0`, `supply = 0`), single-lamport / single-unit dust, total redemption / last-exit remainder conservation, frozen authority (`authority = None` / PDA-only with zero EOA override), saturated burn/POL split (`0`, `1`, `u64::MAX`), and `solWithdrawAuthority = None`.
3. **Sovereign-state mint-capacity extremes**: `mint_capacity = 0`, `mint_capacity = 1`, `mint_capacity = u64::MAX`, supply strictly below / exactly at / strictly above capacity boundary (mint refusal or exact remaining-headroom clamping without overflow, conservation break, or withdrawal lockout).
4. **Adaptive Orca dynamic-fee extremes**: `fee_rate` bounded in `[0, 60_000]` and `protocol_fee_rate` bounded in `[0, 2_500]` across `volAcc = 0` and `volAcc = u64::MAX`, zero-owed atomic `CollectProtocolFeesV2` transfer conservation.
5. **Inductive multi-step traces (4 theorems)**: `trace_mint_redeem_conservation`, `trace_burn_pol_split_sum`, `trace_slot_ref_never_exceeds_cap`, and `trace_adaptive_orca_never_exceeds_cap` over arbitrary call lists.

## Honest Omissions
- **Model proof only**: proves exact mathematical boundary invariants over `Nat` and `Bool`. Does not prove Rust source or sBPF bytecode equivalence, Solana BPF stack/compute limits, or external Orca/Token-2022 CPI runtime behavior.
- `program` in `bounty.json` is `null` until ToroSOL v2 is deployed, hash-verified, and frozen (`upgrade_authority = null`).
