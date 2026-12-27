/-
  Bounty/Sanity.lean
  Non-vacuity and discrimination checks for Stage 0 SlotReferenceFee and FeeLever invariants.
-/
import Bounty

open ToroFormal.SlotRefLeverModel

namespace Bounty.Sanity

theorem satisfiable :
    let c := SlotRefConfig.fromPreset .MostAggro
    c.valid = true ∧
    scheduleBps c.floorBps c.capBps c.freeRefs 2 = 0 ∧
    scheduleBps c.floorBps c.capBps c.freeRefs 3 = 135 := by
  decide

/- Invalid cap above 10_000 bps fails validation, and renounced lever refuses creator overrides. -/
theorem discriminates :
    ({ SlotRefConfig.fromPreset .MostAggro with capBps := 10_001 }).valid = false ∧
    applyCreatorSet
      { minBps := 150, maxBps := 500, currentBps := 300, maxStepBps := 75, creatorIsZero := true }
      true 400 = none := by
  decide

end Bounty.Sanity
