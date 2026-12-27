# Stage 0: CLMM Concentration, Deadzone Safety, and Sanctum / Red-Team Bounds

Model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, Lean `4.36.0` commit `611c117bfaf7`, `Std` only, zero Mathlib).

## Scope
Ported from `staccDOTsol/torosol` (`5d3427b5b04d4ba6481acc3fb158bb1d4b20c54b`, `formal/ToroFormal/{ClmmAndDeadzone,SanctumAndRedTeam}.lean`).
Covers 24 unique domain theorems (10 `ClmmAndDeadzone` + 14 `SanctumAndRedTeam`), bundling `Solution/RatHelpers.lean` and `Solution/EpochFeeHelpers.lean` locally so `solution.tar.gz` compiles standalone.

Key invariants proved in `Solution.target : Bounty.Target`:
1. Geometric-midpoint and single-side SOL bid CLMM tight-vs-wide active liquidity concentration (`L_tight > 2 * L_wide` via exact rational 4th-power and square brackets).
2. Deadzone exact floor-division minimum trade size equivalence, `90%` headroom safety above `0.255 SOL`, zero-false-negative pre-sim filter, and batched multi-pool harvest dominance.
3. Launch-Muleta geometric decay (`alpha = 48` yields `<= 0.96 * L`), exact non-decay characterization, and sufficient `alpha >= 54` bound across worst-case Epoch 1104 ratios.
4. Single-sided above-NAV quote-LST zero counter-liquidity recovery and cross-LST mint-arb break-even equivalence.
5. Exact 3-factor multiplicative hurdle dominance over linear sum (`> 72 bp` gap at Epoch 1104 `500/450/5 bp`).
6. Red-team bounds: principal drain ratio at `r = 2/5` vs `r = 19/20`, compact emergency `pulledSol` cap preservation, and exact reposition net identity `(S * (10000 - f)) / 10000 = S - (S * f + 9999) / 10000`.

## Honest Omissions
- **Model proof only**: does not prove Rust source or sBPF bytecode equivalence, nor live pool tick-array rounding, StakePool stake-account liquidity depth, or external RPC behavior.
- Note: `toroSOL` live reserve depth must always be verified on-chain (not assumed from stale README numbers).
- `program` in `bounty.json` is `null` until ToroSOL v2 is deployed, verified, and frozen (`upgrade_authority = null`).
