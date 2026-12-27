/-
  Bounty/Sanity.lean
  Non-vacuity and discrimination checks for Stage 0 Epoch Fee Math and T22 Conservation.
-/
import Bounty

open ToroFormal.FeeNavModel

namespace Bounty.Sanity

/- Concrete Epoch 1104 witness (`t = 450` bps) satisfies strict band separation and valid NAV ratio. -/
theorem satisfiable :
    be1Mult 450 < wideBandLow 450 ∧
    wideBandLow 450 < tightBandLow 450 ∧
    tightBandLow 450 < surgeChaseMult 450 ∧
    (450 : Nat) < 10000 := by
  have h450 : be1Mult 450 = (10000 : Rat) / 9550 := by unfold be1Mult; grind
  have h200 : be1Mult 200 = (50 : Rat) / 49 := by unfold be1Mult; grind
  unfold wideBandLow tightBandLow surgeChaseMult
  rw [h450, h200]
  refine ⟨?_, ?_, ?_, by decide⟩ <;> grind

/- Discriminating witnesses: linear trigger `t + 8` fails exact break-even at `450` bps,
   and mismatched mint-withheld thresholds break exact conservation. -/
theorem discriminates :
    ¬ ((450 : Rat) + 8 ≥ be1Bps 450) ∧
    ¬ (let w_mint := 64_161
       let eff := if w_mint ≥ 5_000 then w_mint else 0
       let pulled := if w_mint ≥ 100_000 then w_mint else 0
       eff = pulled) := by
  constructor
  · unfold be1Bps
    grind
  · decide

end Bounty.Sanity
