/-
  Bounty/Sanity.lean
  Non-vacuity and discrimination checks for Stage 1 `cascades.md` model.
-/
import Bounty

open ToroFormal.CascadesStdModel

namespace Bounty.Sanity

/- Concrete M = 2, n = 2 family yields P = 15 pools and normalized yield 8/5 = 1.600. -/
theorem satisfiable :
    poolCountEqual 2 2 = 15 ∧
    yieldFixedMu 1 1 2 1 2 = (8 : Rat) / 5 ∧
    yieldFixedMu 1 1 2 1 3 > yieldFixedMu 1 1 2 1 2 := by
  refine ⟨by decide, ?_, ?_⟩
  · unfold yieldFixedMu; grind
  · unfold yieldFixedMu; grind

/- Discriminating checks: under fixed outer spread, yield strictly falls (4/3 < 8/5),
   adding a family at the median v = 1/2 of [0, 1] fails the literal-addition gate,
   and exact boundary equality G(v) = threshold fails the strict gate! -/
theorem discriminates :
    ¬ (yieldFixedSpread 1 1 2 1 3 ≥ yieldFixedSpread 1 1 2 1 2) ∧
    ¬ (let G := absRat ((1 : Rat) / 2 - 0) + absRat ((1 : Rat) / 2 - 1)
       let thr := (1 : Rat) * (2 * 3 * 2 + 3 - 1) / (2 * (3 * 2 - 1))
       G > thr) ∧
    ¬ (let thr := (1 : Rat) * (2 * 3 * 2 + 3 - 1) / (2 * (3 * 2 - 1))
       grossYield 1 1 1 3 2 (1 + thr) > grossYield 1 1 1 2 2 1) := by
  refine ⟨?_, ?_, ?_⟩
  · unfold yieldFixedSpread; grind
  · unfold absRat; grind
  · unfold grossYield leadingBurn poolCapital poolCountRat; grind

end Bounty.Sanity
