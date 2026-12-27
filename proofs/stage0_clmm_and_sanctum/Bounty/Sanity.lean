/-
  Bounty/Sanity.lean
  Non-vacuity and discrimination checks for Stage 0 CLMM, Deadzone, Sanctum, and Red-Team Bounds.
-/
import Bounty

open ToroFormal.ClmmSanctumModel

namespace Bounty.Sanity

/- Concrete Deadzone and Launch-Muleta non-vacuity witnesses. -/
theorem satisfiable :
    let S := 300_000_000
    S ≥ DZ_SAFE_BASE_LAM + DZ_KEEPER_RACE_BUF_LAM ∧
    S - dzTradeSize S 100_000_000 - DZ_KEEPER_RACE_BUF_LAM ≥ DZ_FLOOR_LAM + 5_000_000 ∧
    launchMuletaStep 54 1 1 1 1 ≥ 1 := by
  refine ⟨by decide, by decide, ?_⟩
  unfold launchMuletaStep
  grind

/- Discriminating witnesses: hardcoded 975/1000 overestimates net at f = 375 bps,
   and Launch-Muleta alpha = 48 decays strictly below 1 at parity. -/
theorem discriminates :
    ¬ ((1_000 * 975) / 1_000 ≤ 1_000 - (1_000 * 375 + 9_999) / 10_000) ∧
    ¬ (launchMuletaStep 48 1 1 1 1 ≥ 1) := by
  constructor
  · decide
  · unfold launchMuletaStep
    grind

end Bounty.Sanity
