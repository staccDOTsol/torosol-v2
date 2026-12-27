/-
  Solution/T22Flywheel.lean
  Proofs of all 6 T22Flywheel theorems over `ToroFormal.FeeNavModel`.
  Zero sorry, zero custom axioms.
-/
import Std
import Bounty.Model
import Solution.RatHelpers

namespace ToroFormal.T22FlywheelProofs

open ToroFormal
open ToroFormal.FeeNavModel

theorem recursive_depth2_hurdle_and_ep1104_drop :
    H2 300 300 = (59100 : Rat) / 940900 ∧
    H2 300 300 > (628 : Rat) / 10000 ∧
    H2 300 300 - (308 : Rat) / 10000 > (320 : Rat) / 10000 ∧
    H2 150 150 = (29775 : Rat) / 970225 ∧
    H2 150 150 > (306 : Rat) / 10000 ∧
    H2 150 150 - (158 : Rat) / 10000 > (148 : Rat) / 10000 ∧
    H2 300 300 - H2 150 150 > (321 : Rat) / 10000 := by
  unfold H2
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_⟩ <;> grind

theorem stacked_nav_lift_superadditive {g1 g2 : Rat} (h1 : 0 < g1) (h2 : 0 < g2) :
    (1 + g1) * (1 + g2) > 1 + g1 + g2 := by
  have hprod : 0 < g1 * g2 := Rat.mul_pos h1 h2
  grind

theorem ep1103_withdrawal_cliff_drop :
    redemptionDiscount 200 50 2 - redemptionDiscount 200 15 2 > (3429 : Rat) / 1_000_000 := by
  unfold redemptionDiscount
  grind

theorem keeper_mint_withheld_threshold_conservation
    (w_acc w_mint th_count th_ix : Nat) :
    let eff := if w_mint ≥ th_count then w_mint else 0
    let pulled := w_acc + (if w_mint ≥ th_ix then w_mint else 0)
    let spent := w_acc + eff
    ((th_count ≤ w_mint ∧ w_mint < th_ix ∧ w_mint > 0) →
      spent = pulled + w_mint ∧ spent > pulled) ∧
    (th_ix = th_count → spent = pulled) := by
  dsimp only
  constructor
  · rintro ⟨h1, h2, h3⟩
    have hc : w_mint ≥ th_count := by omega
    have hi : ¬ (w_mint ≥ th_ix) := by omega
    simp only [hc, hi, ↓reduceIte]
    omega
  · intro heq
    rw [heq]

theorem keeper_mint_withheld_sev1_witness (w_acc : Nat) :
    let w_mint := 64_161
    let eff := if w_mint ≥ 5_000 then w_mint else 0
    let pulled := w_acc + (if w_mint ≥ 100_000 then w_mint else 0)
    let spent := w_acc + eff
    spent = pulled + 64_161 ∧ spent > pulled := by
  dsimp only
  simp

theorem self_arb_consolidated_conservation
    {U_lp U_wal U_esc dx du gas proto : Rat}
    (hGas : 0 < gas) (hProto : 0 ≤ proto) :
    let C := U_lp + U_wal + U_esc
    let U_lp' := U_lp + dx
    let U_wal' := U_wal - dx + du - gas
    let U_esc' := U_esc - du - proto
    let C' := U_lp' + U_wal' + U_esc'
    C' = C - gas - proto ∧ C' < C := by
  dsimp only
  constructor <;> grind

end ToroFormal.T22FlywheelProofs
