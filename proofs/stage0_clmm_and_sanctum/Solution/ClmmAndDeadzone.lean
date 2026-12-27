/-
  Solution/ClmmAndDeadzone.lean
  Proofs of all 10 ClmmAndDeadzone theorems over `ToroFormal.ClmmSanctumModel`.
  Zero sorry, zero custom axioms.
-/
import Std
import Bounty.Model
import Solution.RatHelpers

namespace ToroFormal.ClmmDeadzoneProofs

open ToroFormal
open ToroFormal.ClmmSanctumModel

private theorem denom_pos {t : Nat} (ht : t < 10000) : (0 : Rat) < 10000 - (t : Rat) := by
  have hlt : (t : Rat) < (10000 : Rat) := by simpa using rat_natCast_lt ht
  grind

private theorem be1Mult_pos {t : Nat} (ht : t < 10000) : (0 : Rat) < be1Mult t := by
  unfold be1Mult
  exact rat_div_pos (by decide) (denom_pos ht)

theorem clmm_fourth_root_denominator_gap {qT qW : Rat}
    (hqT_pos : 0 < qT) (hqW_pos : 0 < qW)
    (hqT_pow4 : qT * qT * qT * qT = (10028 : Rat) / 10080)
    (hqW_pow4 : qW * qW * qW * qW = (10020 : Rat) / 10128) :
    (0 : Rat) < 1 - qT ∧
    (0 : Rat) < 1 - qW ∧
    (1 - qT) < (130 : Rat) / 100_000 ∧
    (267 : Rat) / 100_000 < (1 - qW) ∧
    (1 - qW) > 2 * (1 - qT) := by
  have hqT_lt1 : qT < 1 := by
    apply rat_lt_of_pow4_lt_pow4 hqT_pos (by decide)
    rw [hqT_pow4]; grind
  have hqW_lt1 : qW < 1 := by
    apply rat_lt_of_pow4_lt_pow4 hqW_pos (by decide)
    rw [hqW_pow4]; grind
  have hqT_gt : (99870 : Rat) / 100_000 < qT := by
    apply rat_lt_of_pow4_lt_pow4 (by grind) hqT_pos
    rw [hqT_pow4]; grind
  have hqW_lt : qW < (99733 : Rat) / 100_000 := by
    apply rat_lt_of_pow4_lt_pow4 hqW_pos (by grind)
    rw [hqW_pow4]; grind
  refine ⟨by grind, by grind, by grind, by grind, by grind⟩

theorem tight_band_liquidity_gain_midpoint
    {nav V s0T s0W qT qW : Rat} {t22 : Nat}
    (ht : t22 ≤ 9900)
    (hNav : 0 < nav) (hV : 0 < V)
    (hs0T_pos : 0 < s0T) (hs0W_pos : 0 < s0W)
    (hqT_pos : 0 < qT) (hqW_pos : 0 < qW)
    (hs0T_pow4 : s0T * s0T * s0T * s0T =
      (nav * be1Mult t22) * (nav * be1Mult t22) * ((10028 : Rat) / 10000) * ((10080 : Rat) / 10000))
    (hs0W_pow4 : s0W * s0W * s0W * s0W =
      (nav * be1Mult t22) * (nav * be1Mult t22) * ((10020 : Rat) / 10000) * ((10128 : Rat) / 10000))
    (hqT_pow4 : qT * qT * qT * qT = (10028 : Rat) / 10080)
    (hqW_pow4 : qW * qW * qW * qW = (10020 : Rat) / 10128) :
    V / (2 * s0T * (1 - qT)) > 2 * (V / (2 * s0W * (1 - qW))) := by
  have hGap := clmm_fourth_root_denominator_gap hqT_pos hqW_pos hqT_pow4 hqW_pow4
  have hBePos := be1Mult_pos (by omega : t22 < 10000)
  have hNavBePos : 0 < nav * be1Mult t22 := Rat.mul_pos hNav hBePos
  have hNavBeSqPos : 0 < (nav * be1Mult t22) * (nav * be1Mult t22) := Rat.mul_pos hNavBePos hNavBePos
  have hs0_lt : s0T < s0W := by
    apply rat_lt_of_pow4_lt_pow4 hs0T_pos hs0W_pos
    rw [hs0T_pow4, hs0W_pow4]
    have hCoef : ((10028 : Rat) / 10000) * ((10080 : Rat) / 10000) <
                 ((10020 : Rat) / 10000) * ((10128 : Rat) / 10000) := by grind
    have := Rat.mul_lt_mul_of_pos_left hCoef hNavBeSqPos
    grind
  have hDenT_pos : 0 < 2 * s0T * (1 - qT) :=
    Rat.mul_pos (Rat.mul_pos (by decide) hs0T_pos) hGap.1
  have hDenCmp : 2 * (2 * s0T * (1 - qT)) < 2 * s0W * (1 - qW) := by
    have h1 : 2 * s0T * (2 * (1 - qT)) < 2 * s0T * (1 - qW) :=
      Rat.mul_lt_mul_of_pos_left hGap.2.2.2.2 (Rat.mul_pos (by decide) hs0T_pos)
    have h2 : 2 * s0T * (1 - qW) < 2 * s0W * (1 - qW) :=
      Rat.mul_lt_mul_of_pos_right (by grind) hGap.2.1
    grind
  have hHalfCmp : 2 * s0T * (1 - qT) < (2 * s0W * (1 - qW)) / 2 := by
    rw [Rat.lt_div_iff (by decide)]
    grind
  have hInv := rat_div_lt_div_of_pos_left hV hDenT_pos hHalfCmp
  have hEq2 : 2 * (V / (2 * s0W * (1 - qW))) = V / ((2 * s0W * (1 - qW)) / 2) := by
    rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    grind
  rw [gt_iff_lt, hEq2]
  exact hInv

theorem tight_band_sol_bid_liquidity_gt_2x
    {A sBase sTL sTH sWL sWH : Rat}
    (hA : 0 < A) (hsBase : 0 < sBase)
    (hsTL_pos : 0 < sTL) (hsTH_pos : 0 < sTH)
    (hsWL_pos : 0 < sWL) (hsWH_pos : 0 < sWH)
    (hsTL_sq : sTL * sTL = (10028 : Rat) / 10000)
    (hsTH_sq : sTH * sTH = (10080 : Rat) / 10000)
    (hsWL_sq : sWL * sWL = (10020 : Rat) / 10000)
    (hsWH_sq : sWH * sWH = (10128 : Rat) / 10000) :
    A * (sBase * sTL) * (sBase * sTH) / ((sBase * sTH) - (sBase * sTL)) >
      2 * (A * (sBase * sWL) * (sBase * sWH) / ((sBase * sWH) - (sBase * sWL))) := by
  have hTL_lo : (100139 : Rat) / 100_000 < sTL := by
    apply rat_lt_of_sq_lt_sq (by grind) hsTL_pos; rw [hsTL_sq]; grind
  have hTL_hi : sTL < (100140 : Rat) / 100_000 := by
    apply rat_lt_of_sq_lt_sq hsTL_pos (by grind); rw [hsTL_sq]; grind
  have hTH_lo : (100399 : Rat) / 100_000 < sTH := by
    apply rat_lt_of_sq_lt_sq (by grind) hsTH_pos; rw [hsTH_sq]; grind
  have hTH_hi : sTH < (100400 : Rat) / 100_000 := by
    apply rat_lt_of_sq_lt_sq hsTH_pos (by grind); rw [hsTH_sq]; grind
  have hWL_lo : (100099 : Rat) / 100_000 < sWL := by
    apply rat_lt_of_sq_lt_sq (by grind) hsWL_pos; rw [hsWL_sq]; grind
  have hWL_hi : sWL < (100100 : Rat) / 100_000 := by
    apply rat_lt_of_sq_lt_sq hsWL_pos (by grind); rw [hsWL_sq]; grind
  have hWH_lo : (100637 : Rat) / 100_000 < sWH := by
    apply rat_lt_of_sq_lt_sq (by grind) hsWH_pos; rw [hsWH_sq]; grind
  have hWH_hi : sWH < (100638 : Rat) / 100_000 := by
    apply rat_lt_of_sq_lt_sq hsWH_pos (by grind); rw [hsWH_sq]; grind
  have hDiffT_pos : 0 < sTH - sTL := by grind
  have hDiffW_pos : 0 < sWH - sWL := by grind
  have hDiffT_hi : sTH - sTL < (261 : Rat) / 100_000 := by grind
  have hDiffW_lo : (537 : Rat) / 100_000 < sWH - sWL := by grind
  have hProdT_lo : ((100139 : Rat) / 100_000) * ((100399 : Rat) / 100_000) < sTL * sTH := by
    have h1 := Rat.mul_lt_mul_of_pos_right hTL_lo (by grind : (0 : Rat) < (100399 : Rat) / 100_000)
    have h2 := Rat.mul_lt_mul_of_pos_left hTH_lo hsTL_pos
    grind
  have hProdW_hi : sWL * sWH < ((100100 : Rat) / 100_000) * ((100638 : Rat) / 100_000) := by
    have h1 := Rat.mul_lt_mul_of_pos_right hWL_hi hsWH_pos
    have h2 := Rat.mul_lt_mul_of_pos_left hWH_hi (by grind : (0 : Rat) < (100100 : Rat) / 100_000)
    grind
  have hLHS : 2 * (sWL * sWH) * (sTH - sTL) <
      2 * (((100100 : Rat) / 100_000) * ((100638 : Rat) / 100_000)) * ((261 : Rat) / 100_000) := by
    have h1 := Rat.mul_lt_mul_of_pos_right hProdW_hi hDiffT_pos
    have h2 := Rat.mul_lt_mul_of_pos_left hDiffT_hi (by grind : (0 : Rat) < ((100100 : Rat) / 100_000) * ((100638 : Rat) / 100_000))
    grind
  have hRHS : (((100139 : Rat) / 100_000) * ((100399 : Rat) / 100_000)) * ((537 : Rat) / 100_000) <
      (sTL * sTH) * (sWH - sWL) := by
    have h1 := Rat.mul_lt_mul_of_pos_right hProdT_lo (by grind : (0 : Rat) < (537 : Rat) / 100_000)
    have h2 := Rat.mul_lt_mul_of_pos_left hDiffW_lo (Rat.mul_pos hsTL_pos hsTH_pos)
    grind
  have hCore : 2 * (sWL * sWH) * (sTH - sTL) < (sTL * sTH) * (sWH - sWL) := by grind
  have hBaseNe : sBase ≠ 0 := by grind
  have hLT_eq : A * (sBase * sTL) * (sBase * sTH) / ((sBase * sTH) - (sBase * sTL)) =
      (A * sBase) * ((sTL * sTH) / (sTH - sTL)) := by
    have h1 : (sBase * sTH) - (sBase * sTL) = sBase * (sTH - sTL) := by grind
    rw [h1, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    have hcancel : sBase * sBase⁻¹ = 1 := Rat.mul_inv_cancel sBase hBaseNe
    grind
  have hLW_eq : A * (sBase * sWL) * (sBase * sWH) / ((sBase * sWH) - (sBase * sWL)) =
      (A * sBase) * ((sWL * sWH) / (sWH - sWL)) := by
    have h1 : (sBase * sWH) - (sBase * sWL) = sBase * (sWH - sWL) := by grind
    rw [h1, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    have hcancel : sBase * sBase⁻¹ = 1 := Rat.mul_inv_cancel sBase hBaseNe
    grind
  rw [gt_iff_lt, hLT_eq, hLW_eq]
  have hAB : 0 < A * sBase := Rat.mul_pos hA hsBase
  have hRatio : 2 * ((sWL * sWH) / (sWH - sWL)) < (sTL * sTH) / (sTH - sTL) := by
    rw [Rat.lt_div_iff hDiffT_pos]
    have hRew : 2 * ((sWL * sWH) / (sWH - sWL)) * (sTH - sTL) =
        (2 * (sWL * sWH) * (sTH - sTL)) / (sWH - sWL) := by
      rw [Rat.div_def, Rat.div_def]; grind
    rw [hRew, Rat.div_lt_iff hDiffW_pos]
    exact hCore
  have hFinal := Rat.mul_lt_mul_of_pos_left hRatio hAB
  grind

theorem deadzone_min_profitability_iff (chosenTradeLam netSpreadBps : Nat) :
    (chosenTradeLam * netSpreadBps) / 10_000 ≥ DZ_MIN_GROSS_LAM ↔
      chosenTradeLam * netSpreadBps ≥ 750_000_000 := by
  unfold DZ_MIN_GROSS_LAM
  omega

theorem deadzone_min_trade_concrete :
    ((50_000_000 * 15) / 10_000 = DZ_MIN_GROSS_LAM) ∧
    ((49_999_999 * 15) / 10_000 < DZ_MIN_GROSS_LAM) ∧
    ((75_000_000 * 10) / 10_000 = DZ_MIN_GROSS_LAM) ∧
    ((74_999_999 * 10) / 10_000 < DZ_MIN_GROSS_LAM) := by
  decide

theorem deadzone_headroom_safety (S optLam : Nat) (hS : S ≥ DZ_SAFE_BASE_LAM + DZ_KEEPER_RACE_BUF_LAM) :
    S - dzTradeSize S optLam - DZ_KEEPER_RACE_BUF_LAM ≥ DZ_SAFE_BASE_LAM + dzHeadroom S / 10 ∧
    DZ_SAFE_BASE_LAM + dzHeadroom S / 10 ≥ DZ_FLOOR_LAM + 5_000_000 := by
  unfold dzTradeSize dzHeadroom DZ_SAFE_BASE_LAM DZ_KEEPER_RACE_BUF_LAM DZ_FLOOR_LAM at *
  have hLe : min optLam (((S - (255_000_000 + 5_000_000)) * 90) / 100) ≤
      ((S - (255_000_000 + 5_000_000)) * 90) / 100 := Nat.min_le_right _ _
  omega

theorem deadzone_presim_filter_necessity {trade s gross : Nat}
    (hGrossLe : gross ≤ (trade * s) / 10_000)
    (hBelow : (trade * s) / 10_000 < DZ_MIN_GROSS_LAM) :
    gross < DZ_MIN_NET_PROFIT_LAM + DZ_TX_FEE_LAM := by
  unfold DZ_MIN_GROSS_LAM DZ_MIN_NET_PROFIT_LAM DZ_TX_FEE_LAM at *
  omega

theorem deadzone_presim_filter_net_profit {trade s gross txFee : Nat}
    (hClear : trade * s ≥ 750_000_000)
    (hGrossGe : gross ≥ (trade * s) / 10_000)
    (hFeeLe : txFee ≤ DZ_TX_FEE_LAM) :
    gross - txFee ≥ DZ_MIN_NET_PROFIT_LAM := by
  unfold DZ_TX_FEE_LAM DZ_MIN_NET_PROFIT_LAM at *
  omega

theorem listSum_filter_eq_zero_of_all_lt {xs : List Nat} {bound : Nat}
    (hAll : ∀ x ∈ xs, x < bound) :
    listSum (xs.filter (fun x => decide (x ≥ bound))) = 0 := by
  induction xs with
  | nil => rfl
  | cons a tl ih =>
    have ha : a < bound := hAll a (by simp)
    have hDec : decide (a ≥ bound) = false := by simp; omega
    simp only [List.filter_cons, hDec]
    exact ih (fun x hx => hAll x (by simp [hx]))

theorem batched_fleet_harvest_dominance (owed : List Nat) (txFee : Nat)
    (_hLenLo : 1 ≤ owed.length)
    (_hLenHi : owed.length ≤ 8)
    (hSum : listSum owed ≥ 50)
    (hFee : txFee ≤ 2)
    (hAllSub200 : ∀ x ∈ owed, x < 200) :
    listSum owed - txFee ≥ 48 ∧
    listSum owed - txFee ≥ 24 * txFee ∧
    listSum (owed.filter (fun x => decide (x ≥ 200))) = 0 := by
  refine ⟨by omega, by omega, listSum_filter_eq_zero_of_all_lt hAllSub200⟩

end ToroFormal.ClmmDeadzoneProofs
