# Stage 2 Design: Native Token-2022 Longtail Wrapper Factory and Venue Compatibility

## 1. Design stance: 100% native Token-2022

ToroSOL v2 keeps **native Token-2022** as the primary standard across core LSTs and Stage 2 longtail wrappers. No classic-SPL downgrade is used on the primary path.

Live venue compatibility (verified 2026-12-27):

| Venue | Direct pool Token-2022 support | `TransferFeeConfig` | `MetadataPointer` / `TokenMetadata` | Notes |
| - | - | - | - | - |
| **Orca CLMM (`whirLbMi...`)** | YES (native primary target) | YES (epoch fee + withheld handling) | YES | Primary Stage 0 and Stage 2 venue. Verify `TokenBadge` compatibility and fee-tier interaction with slot ratchet/decay levers. |
| **Raydium CPMM (`CPMMoo8L...`)** | YES (native, `raydium-io/raydium-cp-swap`) | YES (`calculate_epoch_fee`) | YES | Direct `raydium-cp-swap` pools support native Token-2022. Do not confuse with Lean Fair Launch raise mints. |
| **Lean AMM v2** | YES | YES | YES | Native T22 raise and pool path; Lean Fair Launch charges a disclosed `5%` launch fee on accepted raise contributions (`0%` on excess/failed sales; rent separate). |
| **Meteora DAMM v2 (`cpamdpZCG...`)** | YES (native, `MeteoraAg/damm-v2`, `utils/token.rs:72-156,223-260`) | YES (permissionless) | YES | Direct `damm-v2` pools support `TransferFeeConfig` permissionlessly (active `TransferHook` CPI extra accounts are not yet attached; Stage 0 core keeps `TransferHook` off). |
| **Lean Fair Launch raise mint** | Classic-SPL only (`Quote.lean:25-28,450-453`, `native=false`) | NO for raise currency | NO | Applies strictly to `entrypointCpmm`/`entrypointDamm`/`entrypointDlmm` Fair Launch raise mints, NOT direct `raydium-cp-swap` or `damm-v2` pools. |

Core ToroSOL v2 LST minting stays **direct Sanctum StakePool / PR #694 vault (`0%` default deposit fee)** instead of routing through Lean Fair Launch (`5%` launch fee).

## 2. Included Stage 2-ready primitive inside `toro-core-v2`

When compiled with feature `vault-wrap` (default), `toro-core-v2` exposes five compact PR #694 instructions:

- `create_wrap_vault` (disc 10): accepts any classic-SPL or safe native Token-2022 underlying mint, emits a **native Token-2022** wrapped mint carrying only `TransferFeeConfig` (DEX-safe for Orca CLMM and Raydium CPMM), `freeze_authority = None`, and `mint_authority = transfer_fee_config_authority = withdraw_withheld_authority = WrapVault PDA`.
- `wrap` (disc 11): `0%` default wrap fee, post-CPI received delta (`actual_in`), floor-safe minting, post-CPI monotonicity assertion (`escrow_after * supply_before >= escrow_before * supply_after`).
- `unwrap` (disc 12): floor-safe redeem with native PR #1508 `SlotReferenceFee` quadratic repetition ratchet (`0 bps` for casual users on 1st/2nd reference per slot; repeat bots burn ratchet slice into holder floor).
- `crank_wrap_harvest_and_burn` (disc 13): permissionless withheld harvest + atomic `burn / POL` conservation split (`creator_harvest_bps = 0`, rounding dust always favors `burn`).
- `crank_wrap_fee_lever` (disc 14): permissionless real-time `AutoTwap` slot ratchet/decay crank with hard ceiling, `>= 10 bp` T22 deadband, and Zeno 2-epoch activation lockout.

## 3. Optional Stage 2 satellite module (out of Stage 0 ELF)

Complete-graph pool seeding and CLMM range management remain **outside** `toro-core-v2` to keep the immutable Stage 0 ELF compact (`<= 250 KB`):

- Multifamily model (`cascades.md`, gist `6979b7e4`): `M >= 2` underlying families with wrapper counts `m_a = n_a + 1`, total vertices `N = sum m_a`, complete-graph pools `P = N(N-1)/2`.
- Unequal-family accounting:
  - `V = D * sum_{a < b} (5 * m_a * m_b - 4) * |u_a - u_b|`
  - `T = D * sum_{a < b} (4 * m_a * m_b - 2 * m_a - 2 * m_b) * |u_a - u_b|`
- Pre-launch literal-addition gate (enforced in `keeper-ops/longtail_gate.ts` and `ui-docs/`):
  - `G(v) = sum_a |v - u_a| > S_M * (2mM + m - 1) / (M * (mM - 1))`
- Dual scenario disclosure required alongside every launch:
  - Fixed mean (`Y_M -> 4f * kappa * n * mu / (n + 1)`) rises.
  - Fixed spread (`Y_M` falls as `M` grows) declines.
- Net-ledger caveat: gross burn yield is NOT net profit (excludes backing funding, external price drift, LVR/arb extraction, full shock/return cycle).
- Side-pool telemetry disclosure (`Kingmakers.md`, gist `d188f1d24a0265c2ed533347cbcae47a`): surface read-only fee-tier (`>= 50%` and `79 to 99%`) side-pool additions and recurring LP wallet clustering honestly; zero wash/rig automation.
- Quadratic rent discipline: start iteratively at `M=2, n=1` (`6` pools) or `M=2, n=2` (`15` pools); budget Orca/Raydium pool + tick-array rent and LP capital explicitly before each new family.

## 4. TransferHook extension policy

Stage 0 enforces `validate_dex_safe_t22_mint` (no `TransferHook` required) so wrapped and launched LSTs work immediately on Orca CLMM, Raydium CPMM, and Lean AMM v2. If a future Stage 2 satellite program introduces a custom `TransferHook`, deploy it as a separate immutable program ID rather than upgrading `toro-core-v2` (which has `upgrade_authority = None`).

## 5. Non-primary fallback note: Lean Fair Launch raise mint constraint

All three direct DEXs (`Orca CLMM`, `Raydium CPMM`, and `Meteora DAMM v2`) plus `Lean AMM v2` support native Token-2022 `TransferFeeConfig` directly today. Only Lean Client Fair Launch `Quote.lean:25-28,450-453` (`native=false`) restricts raise mints to classic SPL. If a future integrator insists on running a Fair Launch raise in a wrapped LST rather than direct Sanctum/vault minting (`0%` fee), that separate opt-in classic-SPL bridge would need explicit disclosure of both T22 bridge entry/exit transfer tolls and Lean Fair Launch's `5%` raise fee. This is out of scope for Stage 0.
