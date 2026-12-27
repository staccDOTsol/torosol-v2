/-
  Solution/CascadesModel.lean
  Pure Lean 4.36.0 `Std` proofs (zero Mathlib, zero sorry, zero custom axioms)
  for all 24 Stage 1 `cascades.md` multifamily complete-graph and net-ledger theorems.
-/
import Std
import Bounty.Model

namespace ToroFormal.CascadesStdProofs

open ToroFormal.CascadesStdModel

private theorem r_natCast_lt {a b : Nat} (h : a < b) : (a : Rat) < (b : Rat) := by
  rw [Rat.lt_iff]; simp only [Rat.num_natCast, Rat.den_natCast]; omega

private theorem r_natCast_pos {a : Nat} (h : 0 < a) : (0 : Rat) < (a : Rat) := by
  simpa using r_natCast_lt h

private theorem r_natCast_nonneg (a : Nat) : (0 : Rat) ≤ (a : Rat) := by
  rcases Nat.eq_zero_or_pos a with rfl | h
  · exact Rat.le_refl
  · exact Rat.le_of_lt (r_natCast_pos h)

private theorem r_natCast_ge {a b : Nat} (h : b ≤ a) : (b : Rat) ≤ (a : Rat) := by
  rcases Nat.eq_or_lt_of_le h with rfl | hlt
  · exact Rat.le_refl
  · exact Rat.le_of_lt (r_natCast_lt hlt)

private theorem r_mul_nonneg {a b : Rat} (ha : 0 ≤ a) (hb : 0 ≤ b) : 0 ≤ a * b := by
  rcases Rat.le_iff_lt_or_eq.mp ha with ha' | rfl
  · rcases Rat.le_iff_lt_or_eq.mp hb with hb' | rfl
    · exact Rat.le_of_lt (Rat.mul_pos ha' hb')
    · simp
  · simp

private theorem r_div_pos {a b : Rat} (ha : 0 < a) (hb : 0 < b) : 0 < a / b := by
  rw [Rat.lt_div_iff hb]; simpa using ha

private theorem r_inv_pos {a : Rat} (ha : 0 < a) : (0 : Rat) < a⁻¹ := by
  have h := r_div_pos (by decide : (0 : Rat) < 1) ha
  rw [Rat.div_def, Rat.one_mul] at h
  exact h

private theorem r_div_cancel_right {a b : Rat} (hb : b ≠ 0) : (a / b) * b = a := by
  rw [Rat.div_def, Rat.mul_assoc, Rat.inv_mul_cancel b hb, Rat.mul_one]

private theorem r_div_lt_div_iff {a b c d : Rat} (hb : 0 < b) (hd : 0 < d) :
    a / b < c / d ↔ a * d < c * b := by
  rw [Rat.lt_div_iff hd]
  have h1 : (a / b) * d = (a * d) / b := by rw [Rat.div_def, Rat.div_def]; grind
  rw [h1, Rat.div_lt_iff hb]

private theorem r_abs_nonneg (x : Rat) : 0 ≤ absRat x := by
  unfold absRat
  by_cases h : x < 0
  · simp [h]; grind
  · simp [h]; grind

private theorem r_abs_pos_of_ne {x : Rat} (hx : x ≠ 0) : 0 < absRat x := by
  unfold absRat
  by_cases h : x < 0
  · simp [h]; grind
  · simp [h]; grind

private theorem r_abs_of_nonneg {x : Rat} (hx : 0 ≤ x) : absRat x = x := by
  unfold absRat
  have h : ¬ (x < 0) := by grind
  simp [h]

private theorem r_abs_sq (x : Rat) : absRat x * absRat x = x * x := by
  unfold absRat
  by_cases h : x < 0 <;> simp [h] <;> grind

private theorem r_abs_mul (x y : Rat) : absRat (x * y) = absRat x * absRat y := by
  unfold absRat
  by_cases hx : x < 0
  · by_cases hy : y < 0
    · have hpos : 0 < (-x) * (-y) := Rat.mul_pos (by grind) (by grind)
      have hxy : ¬ x * y < 0 := by grind
      simp [hx, hy, hxy]; grind
    · by_cases hy0 : y = 0
      · simp [hy0]
      · have hneg : 0 < (-x) * y := Rat.mul_pos (by grind) (by grind)
        have hxy : x * y < 0 := by grind
        simp [hx, hy, hxy]; grind
  · by_cases hx0 : x = 0
    · simp [hx0]
    · by_cases hy : y < 0
      · have hneg : 0 < x * (-y) := Rat.mul_pos (by grind) (by grind)
        have hxy : x * y < 0 := by grind
        simp [hx, hy, hxy]; grind
      · have hnn : 0 ≤ x * y := r_mul_nonneg (by grind) (by grind)
        have hxy : ¬ x * y < 0 := by grind
        simp [hx, hy, hxy]

private theorem r_pow_nonneg {b : Rat} (hb : 0 ≤ b) (k : Nat) : 0 ≤ ratPow b k := by
  induction k with
  | zero => exact Rat.le_of_lt (by decide : (0 : Rat) < 1)
  | succ k ih => exact r_mul_nonneg hb ih

private theorem even_mul_pred (k : Nat) : 2 ∣ k * (k - 1) := by
  rcases k with _ | m
  · exact ⟨0, rfl⟩
  · simp only [Nat.add_sub_cancel]
    rcases Nat.mod_two_eq_zero_or_one m with hm0 | hm1
    · refine ⟨(m / 2) * (m + 1), ?_⟩
      have hm : m = 2 * (m / 2) := by omega
      calc (m + 1) * m = (m + 1) * (2 * (m / 2)) := by rw [← hm]
        _ = 2 * ((m / 2) * (m + 1)) := by ac_rfl
    · refine ⟨(m / 2 + 1) * m, ?_⟩
      have hm : m + 1 = 2 * (m / 2 + 1) := by omega
      calc (m + 1) * m = (2 * (m / 2 + 1)) * m := by rw [← hm]
        _ = 2 * ((m / 2 + 1) * m) := by ac_rfl

private theorem two_mul_div_two_of_dvd {a : Nat} (h : 2 ∣ a) : 2 * (a / 2) = a := by
  omega

theorem poolCount_equal_formula (M n : Nat) :
    2 * poolCountEqual M n = M * (n + 1) * (M * (n + 1) - 1) := by
  unfold poolCountEqual
  exact two_mul_div_two_of_dvd (even_mul_pred (M * (n + 1)))

theorem poolCount_unequal_formula (ms : List Nat) :
    2 * poolCountUnequal ms = totalAssets ms * (totalAssets ms - 1) := by
  unfold poolCountUnequal
  exact two_mul_div_two_of_dvd (even_mul_pred (totalAssets ms))

theorem triangleProfit_eq_sub_sq {D : Rat} (r q : Rat) (hD : D ≠ 0) :
    triangleProfit D r q =
      D * (r * r) / 6 - 3 / (2 * D) * ((q - optTrade D r) * (q - optTrade D r)) := by
  unfold triangleProfit optTrade
  rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.div_def]
  have hc : D * D⁻¹ = 1 := Rat.mul_inv_cancel D hD
  have h2D : (2 * D)⁻¹ = (2 : Rat)⁻¹ * D⁻¹ := by
    rw [Rat.inv_mul_rev, Rat.mul_comm]
  rw [h2D]
  grind

theorem triangleProfit_eq_opt_iff {D : Rat} (r q : Rat) (hD : 0 < D) :
    triangleProfit D r q = triangleProfit D r (optTrade D r) ↔ q = optTrade D r := by
  have hne : D ≠ 0 := by grind
  rw [triangleProfit_eq_sub_sq r q hne, triangleProfit_eq_sub_sq r (optTrade D r) hne]
  have hcpos : (0 : Rat) < 3 / (2 * D) := r_div_pos (by decide) (by grind)
  constructor
  · intro h
    have hz : 3 / (2 * D) * ((q - optTrade D r) * (q - optTrade D r)) = 0 := by grind
    by_cases hdiff : q - optTrade D r = 0
    · grind
    · have hpos : 0 < (q - optTrade D r) * (q - optTrade D r) := by
        by_cases hd : 0 < q - optTrade D r
        · exact Rat.mul_pos hd hd
        · have hneg : 0 < -(q - optTrade D r) := by grind
          have := Rat.mul_pos hneg hneg
          grind
      have := Rat.mul_pos hcpos hpos
      grind
  · intro h; rw [h]

theorem residualSeq_step_from_trade {D : Rat} (eps : Rat) (k : Nat) (hD : D ≠ 0) :
    residualSeq eps (k + 1) = residualSeq eps k - tradeSeq D eps k / D := by
  simp only [residualSeq, tradeSeq, optTrade]
  rw [Rat.div_def, Rat.div_def, Rat.div_def]
  have hc : D * D⁻¹ = 1 := Rat.mul_inv_cancel D hD
  grind

theorem residualSeq_closed (eps : Rat) (k : Nat) :
    residualSeq eps k = ratPow ((2 : Rat) / 3) k * eps := by
  induction k with
  | zero => simp [residualSeq, ratPow]
  | succ k ih =>
    simp only [residualSeq, ratPow, ih]
    grind

theorem partialTradeSum_exact {D eps : Rat} (K : Nat) (hD : 0 ≤ D) (heps : 0 ≤ eps) :
    partialTradeSum D eps K = D * (eps - residualSeq eps K) ∧
    0 ≤ D * eps - partialTradeSum D eps K ∧
    D * eps - partialTradeSum D eps K ≤ D * ratPow ((2 : Rat) / 3) K * eps := by
  have htel : partialTradeSum D eps K = D * (eps - residualSeq eps K) := by
    induction K with
    | zero => simp [partialTradeSum, residualSeq]; grind
    | succ K ih =>
      simp only [partialTradeSum, ih, tradeSeq, optTrade, residualSeq]
      grind
  have hrem : D * eps - partialTradeSum D eps K = D * residualSeq eps K := by
    rw [htel]; grind
  have h23 : (0 : Rat) ≤ (2 : Rat) / 3 := Rat.le_of_lt (r_div_pos (by decide) (by decide))
  have hrnn : 0 ≤ residualSeq eps K := by
    rw [residualSeq_closed]
    exact r_mul_nonneg (r_pow_nonneg h23 K) heps
  refine ⟨htel, ?_, ?_⟩
  · rw [hrem]; exact r_mul_nonneg hD hrnn
  · rw [hrem, residualSeq_closed]; grind

theorem target_leg_volumes (x : Rat) :
    3 * x + 2 * x = 5 * x ∧ 1 * x + 1 * x = 2 * x ∧ 2 * x + 2 * x = 4 * x := by
  refine ⟨by grind, by grind, by grind⟩

theorem equal_family_V_T_B (D f kappa L S : Rat) (n : Nat) :
    let m : Nat := n + 1
    (1 + 5 * ((m : Rat) * (m : Rat) - 1)) * D * S = volPairEqual D m S ∧
    (4 * (n : Rat) + 4 * (n : Rat) * (n : Rat)) * D * S = taxVolPairEqual D n S ∧
    f * taxVolPairEqual (kappa * L) n S = leadingBurn f kappa L n S := by
  unfold volPairEqual taxVolPairEqual leadingBurn
  refine ⟨by grind, by grind, by grind⟩

theorem cascade_doubles_direct_taxVol (D : Rat) (n : Nat) (S : Rat) :
    taxVolPairEqual D n S = 2 * directTaxVolPairEqual D n S := by
  unfold taxVolPairEqual directTaxVolPairEqual
  grind

theorem burn_remainder_sq_bound {Tf T0 C f : Rat} (hf : 0 ≤ f) (hb : absRat (Tf - T0) ≤ C * f) :
    absRat (f * Tf - f * T0) ≤ C * (f * f) := by
  have hfac : f * Tf - f * T0 = f * (Tf - T0) := by grind
  rw [hfac, r_abs_mul, r_abs_of_nonneg hf]
  have hdiff : 0 ≤ f * (C * f - absRat (Tf - T0)) := r_mul_nonneg hf (by grind)
  grind

theorem grossYield_scale_invariant {f kappa L lam : Rat} (M n : Nat) (S : Rat) (hlam : lam ≠ 0) :
    grossYield f kappa (lam * L) M n S = grossYield f kappa L M n S := by
  unfold grossYield leadingBurn poolCapital
  rw [Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
  have hc : lam * lam⁻¹ = 1 := Rat.mul_inv_cancel lam hlam
  grind

private theorem denom_pos {M n : Nat} (hM : 2 ≤ M) :
    (0 : Rat) < (M : Rat) * ((n : Rat) + 1) - 1 := by
  have hMr : (2 : Rat) ≤ (M : Rat) := r_natCast_ge hM
  have hnr : (0 : Rat) ≤ (n : Rat) := r_natCast_nonneg n
  have hp : 0 ≤ (M : Rat) * (n : Rat) := r_mul_nonneg (by grind) hnr
  grind

theorem grossYield_eq_yieldFixedMu {M n : Nat} {f kappa L S : Rat}
    (hM : 2 ≤ M) (hL : L ≠ 0) :
    grossYield f kappa L M n S = yieldFixedMu f kappa n (meanPairwiseShock M S) M := by
  unfold grossYield leadingBurn poolCapital poolCountRat yieldFixedMu meanPairwiseShock
  have hMr : (2 : Rat) ≤ (M : Rat) := r_natCast_ge hM
  have hnr : (0 : Rat) ≤ (n : Rat) := r_natCast_nonneg n
  have hMne : (M : Rat) ≠ 0 := by grind
  have hM1ne : (M : Rat) - 1 ≠ 0 := by grind
  have hn1ne : (n : Rat) + 1 ≠ 0 := by grind
  have hdenne : (M : Rat) * ((n : Rat) + 1) - 1 ≠ 0 := by
    have := denom_pos (n := n) hM; grind
  have hLc : L * L⁻¹ = 1 := Rat.mul_inv_cancel L hL
  have hMc : (M : Rat) * (M : Rat)⁻¹ = 1 := Rat.mul_inv_cancel _ hMne
  have hM1c : ((M : Rat) - 1) * ((M : Rat) - 1)⁻¹ = 1 := Rat.mul_inv_cancel _ hM1ne
  have hn1c : ((n : Rat) + 1) * ((n : Rat) + 1)⁻¹ = 1 := Rat.mul_inv_cancel _ hn1ne
  have h2c : (2 : Rat) * (2 : Rat)⁻¹ = 1 := Rat.mul_inv_cancel 2 (by decide)
  have hinv2 : ((2 : Rat)⁻¹)⁻¹ = (2 : Rat) := by
    calc ((2 : Rat)⁻¹)⁻¹ = ((2 : Rat)⁻¹)⁻¹ * ((2 : Rat)⁻¹ * 2) := by rw [Rat.inv_mul_cancel 2 (by decide), Rat.mul_one]
      _ = (((2 : Rat)⁻¹)⁻¹ * (2 : Rat)⁻¹) * 2 := by grind
      _ = 1 * 2 := by rw [Rat.inv_mul_cancel _ (by have := r_inv_pos (by decide : (0 : Rat) < 2); grind)]
      _ = 2 := Rat.one_mul 2
  rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.div_def,
      Rat.inv_mul_rev, Rat.inv_mul_rev, Rat.inv_mul_rev, Rat.inv_mul_rev,
      Rat.inv_mul_rev, hinv2]
  grind

theorem yieldFixedMu_step_diff {M n : Nat} (f kappa mu : Rat) (hM : 2 ≤ M) :
    yieldFixedMu f kappa n mu (M + 1) - yieldFixedMu f kappa n mu M =
      4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
        (((M : Rat) * ((n : Rat) + 1) - 1) * (((M : Rat) + 1) * ((n : Rat) + 1) - 1)) := by
  unfold yieldFixedMu
  have hcast : ((M + 1 : Nat) : Rat) = (M : Rat) + 1 := by simp
  rw [hcast]
  have hd1ne : (M : Rat) * ((n : Rat) + 1) - 1 ≠ 0 := by
    have := denom_pos (n := n) hM; grind
  have hd2pos : (0 : Rat) < ((M : Rat) + 1) * ((n : Rat) + 1) - 1 := by
    have := denom_pos (M := M + 1) (n := n) (by omega)
    rw [hcast] at this; exact this
  have hd2ne : ((M : Rat) + 1) * ((n : Rat) + 1) - 1 ≠ 0 := by grind
  have hc1 := Rat.mul_inv_cancel _ hd1ne
  have hc2 := Rat.mul_inv_cancel _ hd2ne
  rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
  grind

theorem yieldFixedMu_step_pos {M n : Nat} {f kappa mu : Rat}
    (hM : 2 ≤ M) (hn : 1 ≤ n) (hf : 0 < f) (hkappa : 0 < kappa) (hmu : 0 < mu) :
    0 < yieldFixedMu f kappa n mu (M + 1) - yieldFixedMu f kappa n mu M := by
  rw [yieldFixedMu_step_diff f kappa mu hM]
  have hn' : (0 : Rat) < (n : Rat) := r_natCast_pos (by omega)
  have hd1 : (0 : Rat) < (M : Rat) * ((n : Rat) + 1) - 1 := denom_pos hM
  have hcast : ((M + 1 : Nat) : Rat) = (M : Rat) + 1 := by simp
  have hd2 : (0 : Rat) < ((M : Rat) + 1) * ((n : Rat) + 1) - 1 := by
    have := denom_pos (M := M + 1) (n := n) (by omega)
    rw [hcast] at this; exact this
  have hnum : 0 < 4 * f * kappa * ((n : Rat) * (n : Rat)) * mu :=
    Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (by decide) hf) hkappa) (Rat.mul_pos hn' hn')) hmu
  exact r_div_pos hnum (Rat.mul_pos hd1 hd2)

theorem yieldFixedMu_lt_limit_and_gap {M n : Nat} {f kappa mu : Rat}
    (hM : 2 ≤ M) (hn : 1 ≤ n) (hf : 0 < f) (hkappa : 0 < kappa) (hmu : 0 < mu) :
    yieldFixedMu f kappa n mu M < yieldFixedMuLimit f kappa n mu ∧
    yieldFixedMuLimit f kappa n mu - yieldFixedMu f kappa n mu M =
      4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
        (((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1)) := by
  have hn' : (0 : Rat) < (n : Rat) := r_natCast_pos (by omega)
  have hn1 : (0 : Rat) < (n : Rat) + 1 := by grind
  have hd : (0 : Rat) < (M : Rat) * ((n : Rat) + 1) - 1 := denom_pos hM
  have hgap : yieldFixedMuLimit f kappa n mu - yieldFixedMu f kappa n mu M =
      4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
        (((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1)) := by
    unfold yieldFixedMuLimit yieldFixedMu
    have hc1 := Rat.mul_inv_cancel ((n : Rat) + 1) (by grind)
    have hc2 := Rat.mul_inv_cancel ((M : Rat) * ((n : Rat) + 1) - 1) (by grind)
    rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    grind
  have hpos : 0 < 4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
      (((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1)) := by
    have hnum : 0 < 4 * f * kappa * ((n : Rat) * (n : Rat)) * mu :=
      Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (by decide) hf) hkappa) (Rat.mul_pos hn' hn')) hmu
    exact r_div_pos hnum (Rat.mul_pos hn1 hd)
  exact ⟨by rw [← hgap] at hpos; grind, hgap⟩

private theorem two_mul_sumRangeSucc (k : Nat) :
    2 * sumRangeSucc k = k * (k + 1) := by
  induction k with
  | zero => rfl
  | succ m ih =>
    unfold sumRangeSucc
    calc 2 * (sumRangeSucc m + (m + 1))
        = 2 * sumRangeSucc m + 2 * (m + 1) := Nat.mul_add 2 _ _
      _ = m * (m + 1) + 2 * (m + 1) := by rw [ih]
      _ = (m + 2) * (m + 1) := (Nat.add_mul m 2 (m + 1)).symm
      _ = (m + 1) * (m + 2) := Nat.mul_comm _ _

theorem sum_pair_diff_nat_exact (M : Nat) :
    6 * sumPairDiffNat M = M * (M - 1) * (M + 1) := by
  induction M with
  | zero => rfl
  | succ k ih =>
    unfold sumPairDiffNat
    have htri := two_mul_sumRangeSucc k
    cases k with
    | zero => rfl
    | succ m =>
      simp only [Nat.add_sub_cancel] at ih ⊢
      calc 6 * (sumPairDiffNat (m + 1) + sumRangeSucc (m + 1))
          = 6 * sumPairDiffNat (m + 1) + 3 * (2 * sumRangeSucc (m + 1)) := by
            rw [Nat.mul_add]; have : 6 * sumRangeSucc (m + 1) = 3 * (2 * sumRangeSucc (m + 1)) := by
              rw [← Nat.mul_assoc]
            rw [this]
        _ = (m + 1) * m * (m + 2) + 3 * ((m + 1) * (m + 2)) := by rw [ih, htri]
        _ = ((m + 1) * (m + 2)) * m + ((m + 1) * (m + 2)) * 3 := by ac_rfl
        _ = ((m + 1) * (m + 2)) * (m + 3) := (Nat.mul_add _ m 3).symm
        _ = (m + 2) * (m + 1) * (m + 3) := by ac_rfl

private theorem nat_cast_pred_eq {M : Nat} (hM : 1 ≤ M) :
    ((M - 1 : Nat) : Rat) = (M : Rat) - 1 := by
  have : M = (M - 1) + 1 := by omega
  have hc : (M : Rat) = (((M - 1) + 1 : Nat) : Rat) := congrArg Nat.cast this
  rw [Rat.natCast_add] at hc
  have h1 : ((1 : Nat) : Rat) = (1 : Rat) := rfl
  rw [h1] at hc
  grind

private theorem sumPairDiffNat_rat {M : Nat} (hM : 2 ≤ M) :
    (sumPairDiffNat M : Rat) = (M : Rat) * ((M : Rat) - 1) * ((M : Rat) + 1) / 6 := by
  have h1 := sum_pair_diff_nat_exact M
  have hc : ((6 * sumPairDiffNat M : Nat) : Rat) = ((M * (M - 1) * (M + 1) : Nat) : Rat) :=
    congrArg Nat.cast h1
  rw [Rat.natCast_mul, Rat.natCast_mul, Rat.natCast_mul, Rat.natCast_add,
      nat_cast_pred_eq (by omega)] at hc
  have h6 : ((6 : Nat) : Rat) = (6 : Rat) := rfl
  have h1c : ((1 : Nat) : Rat) = (1 : Rat) := rfl
  rw [h6, h1c] at hc
  have hc6 : (6 : Rat) * (6 : Rat)⁻¹ = 1 := Rat.mul_inv_cancel 6 (by decide)
  rw [Rat.div_def]
  grind

theorem realizable_fixed_mean_shock {M : Nat} {mu : Rat} (hM : 2 ≤ M) (hmu : 0 < mu) :
    realizableWidth mu M < 3 * mu ∧
    meanPairwiseShock M (evenShockSum M (realizableWidth mu M)) = mu := by
  have hMr : (2 : Rat) ≤ (M : Rat) := r_natCast_ge hM
  have hMp1 : (0 : Rat) < (M : Rat) + 1 := by grind
  constructor
  · unfold realizableWidth
    rw [Rat.div_lt_iff hMp1]
    grind
  · unfold meanPairwiseShock evenShockSum realizableWidth
    rw [sumPairDiffNat_rat hM]
    have hcM := Rat.mul_inv_cancel (M : Rat) (by grind)
    have hcM1 := Rat.mul_inv_cancel ((M : Rat) - 1) (by grind)
    have hcMp1 := Rat.mul_inv_cancel ((M : Rat) + 1) (by grind)
    have hc6 := Rat.mul_inv_cancel (6 : Rat) (by decide)
    rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    grind

theorem grossYield_fixedSpread {M n : Nat} {f kappa L eps : Rat}
    (hM : 2 ≤ M) (hL : L ≠ 0) (_heps : 0 ≤ eps) :
    grossYield f kappa L M n (evenShockSum M eps) = yieldFixedSpread f kappa n eps M := by
  have hMr : (2 : Rat) ≤ (M : Rat) := r_natCast_ge hM
  have hnr : (0 : Rat) ≤ (n : Rat) := r_natCast_nonneg n
  have hS : evenShockSum M eps = eps * (M : Rat) * ((M : Rat) + 1) / 6 := by
    unfold evenShockSum
    rw [sumPairDiffNat_rat hM]
    have hcM1 := Rat.mul_inv_cancel ((M : Rat) - 1) (by grind)
    rw [Rat.div_def, Rat.div_def, Rat.div_def]
    grind
  rw [hS]
  unfold grossYield leadingBurn poolCapital poolCountRat yieldFixedSpread
  have hcL := Rat.mul_inv_cancel L hL
  have hcM := Rat.mul_inv_cancel (M : Rat) (by grind)
  have hcn1 := Rat.mul_inv_cancel ((n : Rat) + 1) (by grind)
  have hcd := Rat.mul_inv_cancel ((M : Rat) * ((n : Rat) + 1) - 1) (by have := denom_pos (n := n) hM; grind)
  have hinv2 : ((2 : Rat)⁻¹)⁻¹ = (2 : Rat) := by
    calc ((2 : Rat)⁻¹)⁻¹ = ((2 : Rat)⁻¹)⁻¹ * ((2 : Rat)⁻¹ * 2) := by rw [Rat.inv_mul_cancel 2 (by decide), Rat.mul_one]
      _ = (((2 : Rat)⁻¹)⁻¹ * (2 : Rat)⁻¹) * 2 := by grind
      _ = 1 * 2 := by rw [Rat.inv_mul_cancel _ (by have := r_inv_pos (by decide : (0 : Rat) < 2); grind)]
      _ = 2 := Rat.one_mul 2
  have hc3 := Rat.mul_inv_cancel (3 : Rat) (by decide)
  have hc6 : (6 : Rat)⁻¹ = (2 : Rat)⁻¹ * (3 : Rat)⁻¹ := by
    have : (6 : Rat) = 3 * 2 := by grind
    rw [this, Rat.inv_mul_rev]
  rw [Rat.div_def, Rat.div_def, Rat.div_def, Rat.div_def,
      Rat.inv_mul_rev, Rat.inv_mul_rev, Rat.inv_mul_rev, Rat.inv_mul_rev,
      Rat.inv_mul_rev, hinv2, hc6]
  grind

theorem yieldFixedSpread_step_neg {M n : Nat} {f kappa eps : Rat}
    (hM : 2 ≤ M) (hn : 1 ≤ n) (hf : 0 < f) (hkappa : 0 < kappa) (heps : 0 < eps) :
    yieldFixedSpread f kappa n eps (M + 1) < yieldFixedSpread f kappa n eps M := by
  unfold yieldFixedSpread
  have hcast : ((M + 1 : Nat) : Rat) = (M : Rat) + 1 := by simp
  rw [hcast]
  have hn' : (0 : Rat) < (n : Rat) := r_natCast_pos (by omega)
  have hd1 : (0 : Rat) < (M : Rat) * ((n : Rat) + 1) - 1 := denom_pos hM
  have hd2 : (0 : Rat) < ((M : Rat) + 1) * ((n : Rat) + 1) - 1 := by
    have := denom_pos (M := M + 1) (n := n) (by omega)
    rw [hcast] at this; exact this
  rw [r_div_lt_div_iff (by grind) (by grind)]
  have hbase : 0 < 4 * f * kappa * (n : Rat) * eps :=
    Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (by decide) hf) hkappa) hn') heps
  have hpos : 0 < (4 * f * kappa * (n : Rat) * eps) * (3 * ((n : Rat) + 2)) :=
    Rat.mul_pos hbase (by grind)
  grind

theorem yield_snoc_gt_iff {M n : Nat} {f kappa L S G : Rat}
    (hM : 2 ≤ M) (hn : 1 ≤ n) (hf : 0 < f) (hkappa : 0 < kappa) (hL : 0 < L) :
    let m : Rat := (n : Rat) + 1
    (grossYield f kappa L (M + 1) n (S + G) > grossYield f kappa L M n S ↔
      G > S * (2 * m * (M : Rat) + m - 1) / ((M : Rat) * (m * (M : Rat) - 1))) := by
  intro m
  have hcast : ((M + 1 : Nat) : Rat) = (M : Rat) + 1 := by simp
  have hMpos : (0 : Rat) < (M : Rat) := r_natCast_pos (by omega)
  have hn' : (0 : Rat) < (n : Rat) := r_natCast_pos (by omega)
  have hmpos : (0 : Rat) < m := by grind
  have hd1 : (0 : Rat) < (M : Rat) * m - 1 := denom_pos hM
  have hd2 : (0 : Rat) < ((M : Rat) + 1) * m - 1 := by
    have := denom_pos (M := M + 1) (n := n) (by omega)
    rw [hcast] at this; exact this
  have hK1 : 0 < poolCapital L M n := by
    unfold poolCapital poolCountRat
    exact Rat.mul_pos hL (r_div_pos (Rat.mul_pos (Rat.mul_pos hMpos hmpos) hd1) (by decide))
  have hK2 : 0 < poolCapital L (M + 1) n := by
    unfold poolCapital poolCountRat
    rw [hcast]
    exact Rat.mul_pos hL (r_div_pos (Rat.mul_pos (Rat.mul_pos (by grind) hmpos) hd2) (by decide))
  have hMden : 0 < (M : Rat) * (m * (M : Rat) - 1) := by
    have : m * (M : Rat) - 1 = (M : Rat) * m - 1 := by grind
    rw [this]; exact Rat.mul_pos hMpos hd1
  have hfac1 : 0 < 4 * f * kappa * L * (n : Rat) * m :=
    Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (Rat.mul_pos (by decide) hf) hkappa) hL) hn') hmpos
  have hfac : 0 < (4 * f * kappa * L * (n : Rat) * m) * (L * m / 2) :=
    Rat.mul_pos hfac1 (r_div_pos (Rat.mul_pos hL hmpos) (by decide))
  unfold grossYield leadingBurn
  rw [gt_iff_lt, gt_iff_lt, r_div_lt_div_iff hK1 hK2, Rat.div_lt_iff hMden]
  unfold poolCapital poolCountRat
  rw [hcast]
  have heq : (4 * f * kappa * L * (n : Rat) * m) * (L * m / 2) *
      ((S + G) * ((M : Rat) * ((M : Rat) * m - 1)) -
       S * (((M : Rat) + 1) * (((M : Rat) + 1) * m - 1))) =
      4 * f * kappa * L * (n : Rat) * ((n : Rat) + 1) * (S + G) *
        (L * ((M : Rat) * ((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1) / 2)) -
      4 * f * kappa * L * (n : Rat) * ((n : Rat) + 1) * S *
        (L * (((M : Rat) + 1) * ((n : Rat) + 1) * (((M : Rat) + 1) * ((n : Rat) + 1) - 1) / 2)) := by
    dsimp only [m]; rw [Rat.div_def, Rat.div_def, Rat.div_def]; grind
  constructor
  · intro h
    have hsub : 0 < (4 * f * kappa * L * (n : Rat) * m) * (L * m / 2) *
        ((S + G) * ((M : Rat) * ((M : Rat) * m - 1)) -
         S * (((M : Rat) + 1) * (((M : Rat) + 1) * m - 1))) := by
      rw [heq]; grind
    by_cases hle : (S + G) * ((M : Rat) * ((M : Rat) * m - 1)) -
        S * (((M : Rat) + 1) * (((M : Rat) + 1) * m - 1)) ≤ 0
    · have hnn := r_mul_nonneg (Rat.le_of_lt hfac) (by grind : 0 ≤ -((S + G) * ((M : Rat) * ((M : Rat) * m - 1)) -
          S * (((M : Rat) + 1) * (((M : Rat) + 1) * m - 1))))
      grind
    · grind
  · intro h
    have hcore : 0 < (S + G) * ((M : Rat) * ((M : Rat) * m - 1)) -
        S * (((M : Rat) + 1) * (((M : Rat) + 1) * m - 1)) := by grind
    have hmul := Rat.mul_pos hfac hcore
    rw [heq] at hmul; grind

theorem unequal_family_V_T_exact (D eps : Rat) (ma mb n : Nat) (ha : 1 ≤ ma) (hb : 1 ≤ mb) :
    (1 + 5 * ((ma - 1 : Nat) : Rat) + 5 * ((mb - 1 : Nat) : Rat) +
      5 * ((ma - 1 : Nat) : Rat) * ((mb - 1 : Nat) : Rat)) * D * eps =
        volPairUnequal D ma mb eps ∧
    (2 * ((ma - 1 : Nat) : Rat) + 2 * ((mb - 1 : Nat) : Rat) +
      4 * ((ma - 1 : Nat) : Rat) * ((mb - 1 : Nat) : Rat)) * D * eps =
        taxVolPairUnequal D ma mb eps ∧
    volPairUnequal D (n + 1) (n + 1) eps = volPairEqual D (n + 1) eps ∧
    taxVolPairUnequal D (n + 1) (n + 1) eps = taxVolPairEqual D n eps := by
  unfold volPairUnequal taxVolPairUnequal volPairEqual taxVolPairEqual
  rw [nat_cast_pred_eq ha, nat_cast_pred_eq hb, Rat.natCast_add]
  have h1c : ((1 : Nat) : Rat) = (1 : Rat) := rfl
  rw [h1c]
  refine ⟨by grind, by grind, by grind, by grind⟩

theorem tables_section3_and_section4_exact :
    (poolCountEqual 2 2 = 15 ∧ leadingBurn 1 1 1 2 1 = 24 ∧
      yieldFixedMu 1 1 2 1 2 = (8 : Rat) / 5 ∧
      absRat (yieldFixedMu 1 1 2 1 2 - (1600 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 3 2 = 36 ∧ leadingBurn 1 1 2 2 3 = 144 ∧
      yieldFixedMu 1 1 2 1 3 = 2 ∧
      absRat (yieldFixedMu 1 1 2 1 3 - (2000 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 4 2 = 66 ∧ leadingBurn 1 1 4 2 6 = 576 ∧
      yieldFixedMu 1 1 2 1 4 = (24 : Rat) / 11 ∧
      absRat (yieldFixedMu 1 1 2 1 4 - (2182 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 8 2 = 276 ∧ leadingBurn 1 1 8 2 28 = 5376 ∧
      yieldFixedMu 1 1 2 1 8 = (56 : Rat) / 23 ∧
      absRat (yieldFixedMu 1 1 2 1 8 - (2435 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 16 2 = 1128 ∧ leadingBurn 1 1 16 2 120 = 46080 ∧
      yieldFixedMu 1 1 2 1 16 = (120 : Rat) / 47 ∧
      absRat (yieldFixedMu 1 1 2 1 16 - (2553 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 1 2 (2 * 3 / 6) = 24 ∧
      yieldFixedSpread 1 1 2 1 2 = (8 : Rat) / 5 ∧
      absRat (yieldFixedSpread 1 1 2 1 2 - (1600 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 2 2 (3 * 4 / 6) = 96 ∧
      yieldFixedSpread 1 1 2 1 3 = (4 : Rat) / 3 ∧
      absRat (yieldFixedSpread 1 1 2 1 3 - (1333 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 4 2 (4 * 5 / 6) = 320 ∧
      yieldFixedSpread 1 1 2 1 4 = (40 : Rat) / 33 ∧
      absRat (yieldFixedSpread 1 1 2 1 4 - (1212 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 8 2 (8 * 9 / 6) = 2304 ∧
      yieldFixedSpread 1 1 2 1 8 = (24 : Rat) / 23 ∧
      absRat (yieldFixedSpread 1 1 2 1 8 - (1043 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 16 2 (16 * 17 / 6) = 17408 ∧
      yieldFixedSpread 1 1 2 1 16 = (136 : Rat) / 141 ∧
      absRat (yieldFixedSpread 1 1 2 1 16 - (965 : Rat) / 1000) < (5 : Rat) / 10000) := by
  unfold leadingBurn yieldFixedMu yieldFixedSpread absRat
  refine ⟨⟨by decide, by grind, by grind, by grind⟩,
          ⟨by decide, by grind, by grind, by grind⟩,
          ⟨by decide, by grind, by grind, by grind⟩,
          ⟨by decide, by grind, by grind, by grind⟩,
          ⟨by decide, by grind, by grind, by grind⟩,
          ⟨by grind, by grind, by grind⟩,
          ⟨by grind, by grind, by grind⟩,
          ⟨by grind, by grind, by grind⟩,
          ⟨by grind, by grind, by grind⟩,
          ⟨by grind, by grind, by grind⟩⟩

private theorem totalShockPairs_nonneg (pairs : List (Rat × Rat)) :
    0 ≤ totalShockPairs pairs := by
  induction pairs with
  | nil => exact Rat.le_refl
  | cons q qs ih =>
    simp only [totalShockPairs]
    have := r_abs_nonneg (q.1 - q.2)
    grind

private theorem quad_ge_8f_shock (f : Rat) (pairs : List (Rat × Rat))
    (hbig : ∀ p ∈ pairs, p.1 ≠ p.2 → 8 * f < absRat (p.1 - p.2)) :
    8 * f * totalShockPairs pairs ≤ totalQuadShockPairs pairs := by
  induction pairs with
  | nil => simp [totalShockPairs, totalQuadShockPairs]
  | cons q qs ih =>
    simp only [totalShockPairs, totalQuadShockPairs]
    have hq_le : 8 * f * absRat (q.1 - q.2) ≤ (q.1 - q.2) * (q.1 - q.2) := by
      by_cases hqe : q.1 = q.2
      · have hsub : q.1 - q.2 = 0 := by grind
        rw [hsub, r_abs_of_nonneg Rat.le_refl]
        grind
      · have hqg : 8 * f < absRat (q.1 - q.2) := hbig q List.mem_cons_self hqe
        have hqap : 0 < absRat (q.1 - q.2) := r_abs_pos_of_ne (by grind)
        rw [← r_abs_sq]
        exact Rat.le_of_lt (Rat.mul_lt_mul_of_pos_right hqg hqap)
    have hqs_le := ih (fun r hr => hbig r (List.mem_cons_of_mem q hr))
    grind

private theorem quad_gt_8f_shock (f : Rat) (pairs : List (Rat × Rat))
    (hS : 0 < totalShockPairs pairs)
    (hbig : ∀ p ∈ pairs, p.1 ≠ p.2 → 8 * f < absRat (p.1 - p.2)) :
    8 * f * totalShockPairs pairs < totalQuadShockPairs pairs := by
  induction pairs with
  | nil =>
    simp only [totalShockPairs] at hS
    grind
  | cons p ps ih =>
    simp only [totalShockPairs, totalQuadShockPairs] at hS ⊢
    by_cases heq : p.1 = p.2
    · have h0 : absRat (p.1 - p.2) = 0 := by rw [heq]; unfold absRat; grind
      rw [h0] at hS ⊢
      have hps_pos : 0 < totalShockPairs ps := by grind
      have htail := ih hps_pos (fun q hq => hbig q (List.mem_cons_of_mem p hq))
      have hsq0 : (p.1 - p.2) * (p.1 - p.2) = 0 := by rw [heq]; grind
      rw [hsq0]; grind
    · have hgt : 8 * f < absRat (p.1 - p.2) := hbig p List.mem_cons_self heq
      have habs_pos : 0 < absRat (p.1 - p.2) := r_abs_pos_of_ne (by grind)
      have hhead_lt : 8 * f * absRat (p.1 - p.2) < (p.1 - p.2) * (p.1 - p.2) := by
        rw [← r_abs_sq]; exact Rat.mul_lt_mul_of_pos_right hgt habs_pos
      have htail_le := quad_ge_8f_shock f ps (fun q hq => hbig q (List.mem_cons_of_mem p hq))
      grind

private theorem ratListSum_pos_of_all_pos {xs : List Rat} (hne : xs ≠ [])
    (hall : ∀ d ∈ xs, (0 : Rat) < d) : 0 < ratListSum xs := by
  induction xs with
  | nil => contradiction
  | cons a tl ih =>
    simp only [ratListSum]
    have ha : (0 : Rat) < a := hall a List.mem_cons_self
    cases tl with
    | nil => simp only [ratListSum]; grind
    | cons b bs =>
      have ht : 0 < ratListSum (b :: bs) :=
        ih (by simp) (fun d hd => hall d (List.mem_cons_of_mem a hd))
      grind

theorem netLedger_honest_bounds :
    (∀ {D f phi alpha beta S Q : Rat} {n : Nat}, 0 < D → 0 < S →
      (0 < singleShockNetPnL D f phi alpha beta n S Q ↔
        Q / S < breakEvenShock f phi alpha beta n)) ∧
    (∀ {D f alpha : Rat} {n : Nat} (pairs : List (Rat × Rat)),
      0 < D → 0 ≤ f → 0 ≤ alpha → alpha ≤ 4 →
      0 < totalShockPairs pairs →
      (∀ p ∈ pairs, p.1 ≠ p.2 → 8 * f < absRat (p.1 - p.2)) →
      singleShockNetPnL D f 0 alpha 0 n (totalShockPairs pairs) (totalQuadShockPairs pairs) < 0) ∧
    (∀ {kappa L gamma Cgas : Rat}, 0 < kappa → 0 < gamma →
      (0 < kappa * L * gamma - Cgas ↔ Cgas / (kappa * gamma) < L)) ∧
    (∀ deltas : List Rat, deltas ≠ [] → ratListSum deltas = 0 →
      ¬ (∀ d ∈ deltas, (0 : Rat) < d)) := by
  refine ⟨?_, ?_, ?_, ?_⟩
  · intro D f phi alpha beta S Q n hD hS
    unfold singleShockNetPnL totalLVR breakEvenShock
    have hm : (0 : Rat) < (n : Rat) + 1 := by have := r_natCast_nonneg n; grind
    have hcm := Rat.mul_inv_cancel ((n : Rat) + 1) (by grind)
    have hcm2 := Rat.mul_inv_cancel (((n : Rat) + 1) * ((n : Rat) + 1)) (by have := Rat.mul_pos hm hm; grind)
    have hpos : 0 < D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1)) :=
      Rat.mul_pos (r_div_pos hD (by decide)) (Rat.mul_pos hm hm)
    have hfac :
        (alpha * f * (n : Rat) * ((n : Rat) + 1) + phi * beta) * D * S -
          D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1)) * Q =
        (D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1))) *
          (2 * (alpha * (n : Rat) / ((n : Rat) + 1) * f +
            beta / (((n : Rat) + 1) * ((n : Rat) + 1)) * phi) * S - Q) := by
      rw [Rat.div_def, Rat.div_def, Rat.div_def]; grind
    rw [hfac, Rat.div_lt_iff hS]
    constructor
    · intro h
      by_cases hle : 2 * (alpha * (n : Rat) / ((n : Rat) + 1) * f +
          beta / (((n : Rat) + 1) * ((n : Rat) + 1)) * phi) * S - Q ≤ 0
      · have hnn := r_mul_nonneg (Rat.le_of_lt hpos) (by grind : 0 ≤ -(2 * (alpha * (n : Rat) / ((n : Rat) + 1) * f +
            beta / (((n : Rat) + 1) * ((n : Rat) + 1)) * phi) * S - Q))
        grind
      · grind
    · intro h
      exact Rat.mul_pos hpos (by grind)
  · intro D f alpha n pairs hD hf _hα0 hα4 hS hbig
    have hQ := quad_gt_8f_shock f pairs hS hbig
    have hm : (0 : Rat) < (n : Rat) + 1 := by have := r_natCast_nonneg n; grind
    have hinv_nn : (0 : Rat) ≤ ((n : Rat) + 1)⁻¹ := Rat.le_of_lt (r_inv_pos hm)
    have hfrac_nn : (0 : Rat) ≤ (n : Rat) / ((n : Rat) + 1) := by
      rw [Rat.div_def]; exact r_mul_nonneg (r_natCast_nonneg n) hinv_nn
    have hfrac_le : (n : Rat) / ((n : Rat) + 1) ≤ 1 := by
      rw [Rat.div_def]
      have hc := Rat.mul_inv_cancel ((n : Rat) + 1) (by grind)
      grind
    have hbe_le : breakEvenShock f 0 alpha 0 n ≤ 8 * f := by
      unfold breakEvenShock
      have h1 : alpha * ((n : Rat) / ((n : Rat) + 1)) ≤ 4 := by
        have ha : 0 ≤ (4 - alpha) * ((n : Rat) / ((n : Rat) + 1)) :=
          r_mul_nonneg (by grind) hfrac_nn
        grind
      have h2 : (alpha * (n : Rat) / ((n : Rat) + 1)) * f ≤ 4 * f := by
        have heq : alpha * (n : Rat) / ((n : Rat) + 1) = alpha * ((n : Rat) / ((n : Rat) + 1)) := by
          rw [Rat.div_def, Rat.div_def]; grind
        rw [heq]
        have := r_mul_nonneg (by grind : 0 ≤ 4 - alpha * ((n : Rat) / ((n : Rat) + 1))) hf
        grind
      grind
    unfold singleShockNetPnL totalLVR
    have hcm := Rat.mul_inv_cancel ((n : Rat) + 1) (by grind)
    have hpos : 0 < D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1)) :=
      Rat.mul_pos (r_div_pos hD (by decide)) (Rat.mul_pos hm hm)
    have hfac :
        (alpha * f * (n : Rat) * ((n : Rat) + 1) + 0 * 0) * D * totalShockPairs pairs -
          D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1)) * totalQuadShockPairs pairs =
        (D / 2 * (((n : Rat) + 1) * ((n : Rat) + 1))) *
          (breakEvenShock f 0 alpha 0 n * totalShockPairs pairs - totalQuadShockPairs pairs) := by
      unfold breakEvenShock; rw [Rat.div_def, Rat.div_def, Rat.div_def]; grind
    rw [hfac]
    have hmul_le : breakEvenShock f 0 alpha 0 n * totalShockPairs pairs ≤ 8 * f * totalShockPairs pairs := by
      have := r_mul_nonneg (by grind : 0 ≤ 8 * f - breakEvenShock f 0 alpha 0 n) (Rat.le_of_lt hS)
      grind
    have hneg : 0 < totalQuadShockPairs pairs - breakEvenShock f 0 alpha 0 n * totalShockPairs pairs := by
      grind
    have hp := Rat.mul_pos hpos hneg
    grind
  · intro kappa L gamma Cgas hkappa hgamma
    have hkg : 0 < kappa * gamma := Rat.mul_pos hkappa hgamma
    rw [Rat.div_lt_iff hkg]
    constructor <;> intro h <;> grind
  · intro deltas hne hsum hall
    have hpos := ratListSum_pos_of_all_pos hne hall
    grind

theorem cascades_boundary_extremes :
    (poolCountEqual 2 0 = 1 ∧ taxVolPairEqual 1 0 1 = 0 ∧ leadingBurn 1 1 1 0 1 = 0) ∧
    (poolCountEqual 2 1 = 6 ∧ taxVolPairEqual 1 1 1 = 8 ∧
      yieldFixedMu 1 1 1 1 2 = (4 : Rat) / 3) ∧
    (∀ D f kappa L : Rat, ∀ n : Nat,
      volPairEqual D (n + 1) 0 = 0 ∧ taxVolPairEqual D n 0 = 0 ∧
      leadingBurn f kappa L n 0 = 0 ∧ leadingBurn 0 1 1 n 1 = 0) ∧
    (∀ S : Rat, leadingBurn 1 1 1 2 S = 24 * S) ∧
    (∀ {M n : Nat} {f kappa L S : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < L →
      let m : Rat := (n : Rat) + 1
      let thr := S * (2 * m * (M : Rat) + m - 1) / ((M : Rat) * (m * (M : Rat) - 1))
      ¬ (grossYield f kappa L (M + 1) n (S + thr) > grossYield f kappa L M n S)) := by
  refine ⟨⟨by decide, ?_, ?_⟩, ⟨by decide, ?_, ?_⟩, ?_, ?_, ?_⟩
  · unfold taxVolPairEqual; grind
  · unfold leadingBurn; grind
  · unfold taxVolPairEqual; grind
  · unfold yieldFixedMu; grind
  · intro D f kappa L n
    unfold volPairEqual taxVolPairEqual leadingBurn
    refine ⟨by grind, by grind, by grind, by grind⟩
  · intro S
    unfold leadingBurn; grind
  · intro M n f kappa L S hM hn hf hkappa hL
    dsimp only
    have hiff := @yield_snoc_gt_iff M n f kappa L S
      (S * (2 * ((n : Rat) + 1) * (M : Rat) + ((n : Rat) + 1) - 1) /
        ((M : Rat) * (((n : Rat) + 1) * (M : Rat) - 1))) hM hn hf hkappa hL
    intro hgt
    have hgt' := hiff.mp hgt
    grind

end ToroFormal.CascadesStdProofs
