/-
  Solution/EpochFeeMath.lean
  Proofs of all 25 EpochFeeMath theorems over `ToroFormal.FeeNavModel`.
  Zero sorry, zero custom axioms.
-/
import Std
import Bounty.Model
import Solution.RatHelpers

namespace ToroFormal.EpochFeeMathProofs

open ToroFormal
open ToroFormal.FeeNavModel

theorem denom_pos {t : Nat} (ht : t < 10000) : (0 : Rat) < 10000 - (t : Rat) := by
  have hlt : (t : Rat) < (10000 : Rat) := by
    simpa using rat_natCast_lt ht
  grind

theorem be1Mult_pos {t : Nat} (ht : t < 10000) : (0 : Rat) < be1Mult t := by
  unfold be1Mult
  exact rat_div_pos (by decide) (denom_pos ht)

theorem be1Mult_ge_one {t : Nat} (ht : t < 10000) : (1 : Rat) ≤ be1Mult t := by
  unfold be1Mult
  have hd := denom_pos ht
  rw [rat_le_div_iff hd]
  have hnn := rat_natCast_nonneg t
  grind

theorem be1Mult_gt_one {t : Nat} (hpos : 0 < t) (ht : t < 10000) : (1 : Rat) < be1Mult t := by
  unfold be1Mult
  have hd := denom_pos ht
  rw [Rat.lt_div_iff hd]
  have hp := rat_natCast_pos hpos
  grind

theorem be1Mult_strict_mono {t1 t2 : Nat} (h12 : t1 < t2) (h2 : t2 < 10000) :
    be1Mult t1 < be1Mult t2 := by
  unfold be1Mult
  have hd2 := denom_pos h2
  have hlt : (t1 : Rat) < (t2 : Rat) := rat_natCast_lt h12
  exact rat_div_lt_div_of_pos_left (by decide) hd2 (by grind)

theorem be1Mult_eq_one_add_be1Bps {t : Nat} (ht : t < 10000) :
    be1Mult t = 1 + be1Bps t / 10000 := by
  unfold be1Mult be1Bps
  have hd : (10000 - (t : Rat)) ≠ 0 := by
    have := denom_pos ht; grind
  have h1 : (10000 * (t : Rat)) / (10000 - (t : Rat)) / 10000 = (t : Rat) / (10000 - (t : Rat)) := by
    rw [Rat.div_def, Rat.div_def, Rat.div_def]
    grind
  rw [h1]
  have hmul : (1 + (t : Rat) / (10000 - (t : Rat))) * (10000 - (t : Rat)) = (10000 : Rat) := by
    rw [Rat.add_mul, Rat.one_mul, rat_div_cancel_right hd]
    grind
  calc (10000 : Rat) / (10000 - (t : Rat))
      = ((1 + (t : Rat) / (10000 - (t : Rat))) * (10000 - (t : Rat))) / (10000 - (t : Rat)) := by rw [hmul]
    _ = 1 + (t : Rat) / (10000 - (t : Rat)) := rat_mul_div_cancel_right hd

theorem be2Mult_eq_one_add_be2Bps {t1 t2 : Nat} (h1 : t1 < 10000) (h2 : t2 < 10000) :
    be2Mult t1 t2 = 1 + be2Bps t1 t2 / 10000 := by
  unfold be2Mult be1Mult be2Bps
  have hd1 := denom_pos h1
  have hd2 := denom_pos h2
  have hd12 : (10000 - (t1 : Rat)) * (10000 - (t2 : Rat)) ≠ 0 := by
    have := Rat.mul_pos hd1 hd2; grind
  rw [rat_div_mul_div]
  have hsimp :
      (10000 * (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat))) /
        ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) / 10000 =
      (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat)) /
        ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) := by
    rw [Rat.div_def, Rat.div_def, Rat.div_def]
    grind
  rw [hsimp]
  have hmul :
      (1 + (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat)) /
        ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))) *
      ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) = (10000 : Rat) * 10000 := by
    rw [Rat.add_mul, Rat.one_mul, rat_div_cancel_right hd12]
    grind
  calc ((10000 : Rat) * 10000) / ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))
      = ((1 + (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat)) /
            ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))) *
          ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))) /
        ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) := by rw [hmul]
    _ = 1 + (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat)) /
          ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) := rat_mul_div_cancel_right hd12

theorem keeper_bands_strictly_exceed_breakeven {t : Nat} (ht : t ≤ 9900) :
    be1Mult t < wideBandLow t - (5 : Rat) / 10_000_000 ∧
    be1Mult t < tightBandLow t - (5 : Rat) / 10_000_000 ∧
    be1Mult t < wideBandLow t ∧
    wideBandLow t < tightBandLow t ∧
    tightBandLow t < tightBandHigh t ∧
    tightBandHigh t < wideBandHigh t := by
  have hlt : t < 10000 := by omega
  have hbePos := be1Mult_pos hlt
  have hbeGe := be1Mult_ge_one hlt
  unfold tightBandLow tightBandHigh wideBandLow wideBandHigh
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_⟩ <;> grind

theorem resting_spot_below_surge_chase {t : Nat} (ht : t ≤ 500) :
    tightBandLow t < surgeChaseMult t ∧
    tightBandHigh t < surgeMidMult t ∧
    surgeChaseMult t < surgeMidMult t ∧
    surgeMidMult t < surgeHighMult t := by
  have hbeLe : be1Mult t ≤ be1Mult 500 := by
    rcases Nat.eq_or_lt_of_le ht with rfl | hlt
    · exact Rat.le_refl
    · exact Rat.le_of_lt (be1Mult_strict_mono hlt (by omega))
  have hbe500 : be1Mult 500 = (20 : Rat) / 19 := by
    unfold be1Mult; grind
  have hbe200 : be1Mult 200 = (50 : Rat) / 49 := by
    unfold be1Mult; grind
  unfold tightBandLow tightBandHigh surgeChaseMult surgeMidMult surgeHighMult
  rw [hbe200]
  rw [hbe500] at hbeLe
  refine ⟨?_, ?_, ?_, ?_⟩ <;> grind

theorem epoch1104_all_key_rates_safe :
    ∀ t ∈ ([150, 200, 300, 375, 386, 450, 500] : List Nat),
      be1Mult t < wideBandLow t ∧
      wideBandLow t < tightBandLow t ∧
      tightBandLow t < surgeChaseMult t ∧
      tightBandLow t < tightBandHigh t := by
  intro t ht
  have hle : t ≤ 500 := by
    simp only [List.mem_cons, List.not_mem_nil, or_false] at ht
    omega
  have hb := keeper_bands_strictly_exceed_breakeven (by omega : t ≤ 9900)
  have hs := resting_spot_below_surge_chase hle
  exact ⟨hb.2.2.1, hb.2.2.2.1, hs.1, hb.2.2.2.2.1⟩

theorem muleta_walk_strictly_exceeds_breakeven
    {nav fDep fOrca : Rat} {t22 edgeBps : Nat}
    (hNav : 0 < nav)
    (hfDep0 : 0 ≤ fDep) (hfDep1 : fDep < 1)
    (hfOrca0 : 0 ≤ fOrca) (hfOrca1 : fOrca < 1)
    (ht : t22 ≤ 9900)
    (hEdge : 1 ≤ edgeBps) :
    nav * be1Mult t22 ≤ muletaMintArbBreakEven nav fDep fOrca t22 ∧
    muletaMintArbBreakEven nav fDep fOrca t22 < muletaWalkTarget nav fDep fOrca t22 edgeBps ∧
    nav * be1Mult t22 < muletaWalkTarget nav fDep fOrca t22 edgeBps := by
  have hlt : t22 < 10000 := by omega
  have h1t : (0 : Rat) < 1 - (t22 : Rat) / 10000 := by
    have hd := denom_pos hlt
    have heq : 1 - (t22 : Rat) / 10000 = (10000 - (t22 : Rat)) / 10000 := by grind
    rw [heq]
    exact rat_div_pos hd (by decide)
  have h1d : (0 : Rat) < 1 - fDep := by grind
  have h1o : (0 : Rat) < 1 - fOrca := by grind
  have hDenPos : (0 : Rat) < (1 - fDep) * (1 - (t22 : Rat) / 10000) * (1 - fOrca) :=
    Rat.mul_pos (Rat.mul_pos h1d h1t) h1o
  have hProdLe : (1 - fDep) * (1 - fOrca) ≤ 1 := by
    have h1 : fDep * (1 - fOrca) ≥ 0 := rat_mul_nonneg hfDep0 (Rat.le_of_lt h1o)
    grind
  have hDenLe : (1 - fDep) * (1 - (t22 : Rat) / 10000) * (1 - fOrca) ≤ 1 - (t22 : Rat) / 10000 := by
    have hsub : (1 - (1 - fDep) * (1 - fOrca)) * (1 - (t22 : Rat) / 10000) ≥ 0 :=
      rat_mul_nonneg (by grind) (Rat.le_of_lt h1t)
    grind
  have hNavBeEq : nav * be1Mult t22 = nav / (1 - (t22 : Rat) / 10000) := by
    unfold be1Mult
    have h1tEq : 1 - (t22 : Rat) / 10000 = (10000 - (t22 : Rat)) / 10000 := by grind
    rw [h1tEq, Rat.div_def, Rat.div_def, Rat.div_def, Rat.inv_mul_rev]
    grind
  have hBeGe : nav * be1Mult t22 ≤ muletaMintArbBreakEven nav fDep fOrca t22 := by
    rw [hNavBeEq]
    unfold muletaMintArbBreakEven
    rcases Rat.le_iff_lt_or_eq.mp hDenLe with hstrict | heq
    · exact Rat.le_of_lt (rat_div_lt_div_of_pos_left hNav hDenPos hstrict)
    · rw [heq]; exact Rat.le_refl
  have hMbePos : (0 : Rat) < muletaMintArbBreakEven nav fDep fOrca t22 :=
    rat_div_pos hNav hDenPos
  have hEdgePos : (0 : Rat) < (edgeBps : Rat) / 10000 :=
    rat_div_pos (rat_natCast_pos (by omega)) (by decide)
  have hWalkGt : muletaMintArbBreakEven nav fDep fOrca t22 < muletaWalkTarget nav fDep fOrca t22 edgeBps := by
    unfold muletaWalkTarget
    have h1 : muletaMintArbBreakEven nav fDep fOrca t22 * 1 <
        muletaMintArbBreakEven nav fDep fOrca t22 * (1 + (edgeBps : Rat) / 10000) :=
      Rat.mul_lt_mul_of_pos_left (by grind) hMbePos
    simpa using h1
  refine ⟨hBeGe, hWalkGt, by grind⟩

theorem launch_muleta_waver_exceeds_breakeven {nav : Rat} {t22 : Nat}
    (hNav : 0 < nav) (ht : t22 ≤ 500) :
    nav * be1Mult t22 < muletaWalkTarget nav ((50 : Rat) / 10000) 0 t22 60 ∧
    muletaMintArbBreakEven nav ((50 : Rat) / 10000) 0 t22 * ((10030 : Rat) / 10000) <
      muletaWalkTarget nav ((50 : Rat) / 10000) 0 t22 60 := by
  have hm := @muleta_walk_strictly_exceeds_breakeven nav ((50 : Rat) / 10000) 0 t22 60 hNav
    (by grind) (by grind) (by grind) (by grind) (by omega : t22 ≤ 9900) (by omega : 1 ≤ 60)
  have hPos : 0 < muletaMintArbBreakEven nav ((50 : Rat) / 10000) 0 t22 := by
    have h1 : 0 < nav * be1Mult t22 := Rat.mul_pos hNav (be1Mult_pos (by omega))
    grind
  refine ⟨hm.2.2, ?_⟩
  unfold muletaWalkTarget
  have hFactor : ((10030 : Rat) / 10000) < 1 + (60 : Rat) / 10000 := by grind
  exact Rat.mul_lt_mul_of_pos_left hFactor hPos

theorem split_60_40_conservation (swept : Nat) :
    let burn := (swept * 60) / 100
    let redeem := swept - burn
    burn + redeem = swept ∧ (swept ≥ 2 → burn ≥ 1) := by
  dsimp only
  omega

theorem burn_and_redeem_strictly_increases_nav
    {L S redeem burn redeemedLam : Nat}
    (hL : L > 0)
    (hBurn : burn > 0)
    (hSupplyRem : redeem + burn < S)
    (hFloor : redeemedLam ≤ (redeem * L) / S) :
    let L' := L - redeemedLam
    let S' := S - redeem - burn
    L' * S > L * S' ∧ ((L' : Rat) / (S' : Rat) > (L : Rat) / (S : Rat)) := by
  dsimp only
  have hS : S > 0 := by omega
  have hS' : S - redeem - burn > 0 := by omega
  have hRedMulLe : redeemedLam * S ≤ redeem * L := by
    calc redeemedLam * S
        ≤ ((redeem * L) / S) * S := Nat.mul_le_mul_right S hFloor
      _ ≤ redeem * L := Nat.div_mul_le_self (redeem * L) S
  have hBurnPos : L * burn > 0 := Nat.mul_pos hL hBurn
  have hIntStrict : (L - redeemedLam) * S > L * (S - redeem - burn) := by
    have hSub1 : (L - redeemedLam) * S = L * S - redeemedLam * S := Nat.sub_mul L redeemedLam S
    have hSub2 : L * (S - redeem - burn) = L * S - L * redeem - L * burn := by
      rw [Nat.mul_sub_left_distrib, Nat.mul_sub_left_distrib]
    have hLS : L * redeem + L * burn ≤ L * S := by
      rw [← Nat.mul_add]
      exact Nat.mul_le_mul_left L (by omega)
    have hComm : redeem * L = L * redeem := Nat.mul_comm redeem L
    omega
  refine ⟨hIntStrict, ?_⟩
  have hSpos : (0 : Rat) < (S : Rat) := rat_natCast_pos hS
  have hS'pos : (0 : Rat) < ((S - redeem - burn : Nat) : Rat) := rat_natCast_pos hS'
  rw [gt_iff_lt, Rat.div_lt_iff hSpos]
  have hMul : (L : Rat) * ((S - redeem - burn : Nat) : Rat) <
      ((L - redeemedLam : Nat) : Rat) * (S : Rat) := by
    have hCast := rat_natCast_lt hIntStrict
    rw [Rat.natCast_mul, Rat.natCast_mul] at hCast
    exact hCast
  have hRew : (((L - redeemedLam : Nat) : Rat) / ((S - redeem - burn : Nat) : Rat)) * (S : Rat) =
      (((L - redeemedLam : Nat) : Rat) * (S : Rat)) / ((S - redeem - burn : Nat) : Rat) := by
    rw [Rat.div_def, Rat.div_def]; grind
  rw [hRew, Rat.lt_div_iff hS'pos]
  exact hMul

theorem crank_60_40_strictly_increases_nav
    {L S swept redeem : Nat}
    (hL : L > 0)
    (hSwept : swept ≥ 2)
    (hSweptLtS : swept < S)
    (hRedeemLe : redeem ≤ swept - (swept * 60) / 100) :
    let burn := (swept * 60) / 100
    let redeemedLam := (redeem * L) / S
    ((L - redeemedLam : Nat) : Rat) / ((S - redeem - burn : Nat) : Rat) > (L : Rat) / (S : Rat) := by
  dsimp only
  exact (burn_and_redeem_strictly_increases_nav hL (by omega) (by omega) (Nat.le_refl _)).2

theorem be1Bps_gt_linear {t : Nat} (hpos : 0 < t) (ht : t < 10000) :
    (t : Rat) < be1Bps t := by
  unfold be1Bps
  have hd := denom_pos ht
  rw [Rat.lt_div_iff hd]
  have htpos := rat_natCast_pos hpos
  have hsq : (0 : Rat) < (t : Rat) * (t : Rat) := Rat.mul_pos htpos htpos
  grind

theorem linear_undershoot_iff {t m : Nat} (ht : t < 10000) :
    (t : Rat) + (m : Rat) < be1Bps t ↔
      (m : Rat) * (10000 - (t : Rat)) < (t : Rat) * (t : Rat) := by
  unfold be1Bps
  have hd := denom_pos ht
  rw [Rat.lt_div_iff hd]
  constructor <;> intro h <;> grind

theorem linear_most_aggro_trig_undershoots_from_280 {t : Nat} (hlo : 280 ≤ t) (hhi : t < 10000) :
    (t : Rat) + 8 < be1Bps t := by
  rw [show (8 : Rat) = ((8 : Nat) : Rat) by rfl, linear_undershoot_iff hhi]
  have h1 : (280 : Rat) ≤ (t : Rat) := rat_natCast_le hlo
  have hsq : (280 : Rat) * 280 ≤ (t : Rat) * (t : Rat) := by
    have : ((t : Rat) - 280) * ((t : Rat) + 280) ≥ 0 :=
      rat_mul_nonneg (by grind) (by grind)
    grind
  grind

theorem linear_underestimates_multiplicative_breakeven :
    (be1Bps 300 > 308) ∧
    (be1Bps 375 > 383) ∧
    (be1Bps 386 > 394) ∧
    (be1Bps 450 > 458) ∧
    (be1Bps 500 > 508) ∧
    (be1Bps 450 - 458 > 13) ∧
    (be1Bps 500 - 508 > 18) ∧
    (be1Bps 450 > 460) ∧
    (be1Bps 500 > 510) ∧
    (be2Bps 375 375 > 794 ∧ (794 : Rat) > 780) ∧
    (be2Bps 450 450 > 964 ∧ (964 : Rat) > 930) ∧
    (be2Bps 500 500 > 1080 ∧ (1080 : Rat) > 1030) ∧
    (be2Bps 500 450 > 1022 ∧ (1022 : Rat) > 950) ∧
    (be2Bps 375 375 - 750 > 44) ∧
    (be2Bps 450 450 - 900 > 64) ∧
    (be2Bps 500 500 - 1000 > 80) := by
  unfold be1Bps be2Bps
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_, ⟨?_, ?_⟩, ⟨?_, ?_⟩, ⟨?_, ?_⟩, ⟨?_, ?_⟩, ?_, ?_, ?_⟩ <;> grind

theorem patched_multiplicative_triggers_strictly_above_breakeven
    {t1 t2 : Nat} {m : Rat} (h1 : t1 < 10000) (h2 : t2 < 10000) (hm : 0 < m) :
    1 + (be1Bps t1 + m) / 10000 > be1Mult t1 ∧
    1 + (be2Bps t1 t2 + m) / 10000 > be2Mult t1 t2 := by
  rw [be1Mult_eq_one_add_be1Bps h1, be2Mult_eq_one_add_be2Bps h1 h2]
  constructor <;> grind

theorem be2Bps_superadditive {t1 t2 : Nat}
    (hp1 : 0 < t1) (h1 : t1 < 10000) (hp2 : 0 < t2) (h2 : t2 < 10000) :
    be1Bps t1 + be1Bps t2 < be2Bps t1 t2 := by
  have hd1 := denom_pos h1
  have hd2 := denom_pos h2
  have hd12 := Rat.mul_pos hd1 hd2
  have h1p := rat_natCast_pos hp1
  have h2p := rat_natCast_pos hp2
  have hprod : (0 : Rat) < (t1 : Rat) * (t2 : Rat) := Rat.mul_pos h1p h2p
  unfold be1Bps be2Bps
  have hAdd : (10000 * (t1 : Rat)) / (10000 - (t1 : Rat)) +
              (10000 * (t2 : Rat)) / (10000 - (t2 : Rat)) =
              ((10000 * (t1 : Rat)) * (10000 - (t2 : Rat)) +
               (10000 * (t2 : Rat)) * (10000 - (t1 : Rat))) /
              ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) := by
    have hd1Ne : (10000 - (t1 : Rat)) ≠ 0 := by grind
    have hd2Ne : (10000 - (t2 : Rat)) ≠ 0 := by grind
    have hd12Ne : (10000 - (t1 : Rat)) * (10000 - (t2 : Rat)) ≠ 0 := by grind
    have hMulEq :
        ((10000 * (t1 : Rat)) / (10000 - (t1 : Rat)) +
         (10000 * (t2 : Rat)) / (10000 - (t2 : Rat))) *
        ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) =
        (10000 * (t1 : Rat)) * (10000 - (t2 : Rat)) +
        (10000 * (t2 : Rat)) * (10000 - (t1 : Rat)) := by
      rw [Rat.add_mul]
      have ha : (10000 * (t1 : Rat)) / (10000 - (t1 : Rat)) * ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) =
          (10000 * (t1 : Rat)) * (10000 - (t2 : Rat)) := by
        calc _ = ((10000 * (t1 : Rat)) / (10000 - (t1 : Rat)) * (10000 - (t1 : Rat))) * (10000 - (t2 : Rat)) := by grind
          _ = (10000 * (t1 : Rat)) * (10000 - (t2 : Rat)) := by rw [rat_div_cancel_right hd1Ne]
      have hb : (10000 * (t2 : Rat)) / (10000 - (t2 : Rat)) * ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) =
          (10000 * (t2 : Rat)) * (10000 - (t1 : Rat)) := by
        calc _ = ((10000 * (t2 : Rat)) / (10000 - (t2 : Rat)) * (10000 - (t2 : Rat))) * (10000 - (t1 : Rat)) := by grind
          _ = (10000 * (t2 : Rat)) * (10000 - (t1 : Rat)) := by rw [rat_div_cancel_right hd2Ne]
      rw [ha, hb]
    calc _ = (((10000 * (t1 : Rat)) / (10000 - (t1 : Rat)) +
               (10000 * (t2 : Rat)) / (10000 - (t2 : Rat))) *
              ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))) /
             ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) := (rat_mul_div_cancel_right hd12Ne).symm
      _ = _ := by rw [hMulEq]
  rw [hAdd]
  exact rat_div_lt_div_of_pos_right (by grind) hd12

theorem capture_ratio_monotonic_in_t22 {t1 t2 e : Rat}
    (ht1 : 0 < t1) (h12 : t1 < t2) (he : 0 < e) :
    captureRatio t1 e < captureRatio t2 e := by
  unfold captureRatio
  have hd1 : 0 < t1 + e := by grind
  have hd2 : 0 < t2 + e := by grind
  rw [Rat.div_lt_iff hd1]
  have hRew : t2 / (t2 + e) * (t1 + e) = (t2 * (t1 + e)) / (t2 + e) := by
    rw [Rat.div_def, Rat.div_def]; grind
  rw [hRew, Rat.lt_div_iff hd2]
  have hDiff : 0 < e * (t2 - t1) := Rat.mul_pos he (by grind)
  grind

theorem epoch1104_capture_and_burn_gain :
    captureRatio 200 10 = (20 : Rat) / 21 ∧
    captureRatio 450 10 = (45 : Rat) / 46 ∧
    captureRatio 200 10 < captureRatio 450 10 ∧
    (((3 : Rat) / 5) * (450 / 10)) / (((3 : Rat) / 5) * (200 / 10)) = (9 : Rat) / 4 := by
  unfold captureRatio
  refine ⟨?_, ?_, ?_, ?_⟩ <;> grind

private theorem maxWithFee_solvency_core {amt t22 d q fee : Nat}
    (ht : t22 < 10_000)
    (hd : d = 10_000 - t22)
    (hq : q = (amt * 10_500) / d)
    (hfee : fee = ((q + 50_000) * t22 + 9_999) / 10_000) :
    (q + 50_000) - fee ≥ amt := by
  have hd_pos : d > 0 := by omega
  have hDivMod : q * d + (amt * 10_500) % d = amt * 10_500 := by
    rw [hq, Nat.mul_comm]; exact Nat.div_add_mod (amt * 10_500) d
  have hModLt : (amt * 10_500) % d < d := Nat.mod_lt _ hd_pos
  have hMaxMul : (q + 50_000) * d = q * d + 50_000 * d := Nat.add_mul q 50_000 d
  have hFeeMul : fee * 10_000 ≤ (q + 50_000) * t22 + 9_999 := by
    rw [hfee]; exact Nat.div_mul_le_self _ 10_000
  have hSplit : (q + 50_000) * 10_000 = (q + 50_000) * d + (q + 50_000) * t22 := by
    rw [← Nat.mul_add]; congr 1; omega
  have hAmt : amt * 10_000 ≤ amt * 10_500 := Nat.mul_le_mul_left amt (by omega)
  have h50k : d + 9_999 ≤ 50_000 * d := by
    have : 50_000 * d = d + 49_999 * d := by omega
    have : 49_999 * 1 ≤ 49_999 * d := Nat.mul_le_mul_left 49_999 hd_pos
    omega
  have h1 : amt * 10_000 + 9_999 ≤ (q + 50_000) * d := by
    calc amt * 10_000 + 9_999
        ≤ amt * 10_500 + 9_999 := Nat.add_le_add_right hAmt 9_999
      _ = q * d + (amt * 10_500) % d + 9_999 := by rw [hDivMod]
      _ ≤ q * d + (d + 9_999) := by omega
      _ ≤ q * d + 50_000 * d := Nat.add_le_add_left h50k (q * d)
      _ = (q + 50_000) * d := hMaxMul.symm
  have h2 : (amt + fee) * 10_000 ≤ (q + 50_000) * 10_000 := by
    calc (amt + fee) * 10_000
        = amt * 10_000 + fee * 10_000 := Nat.add_mul amt fee 10_000
      _ ≤ amt * 10_000 + ((q + 50_000) * t22 + 9_999) := Nat.add_le_add_left hFeeMul _
      _ = (amt * 10_000 + 9_999) + (q + 50_000) * t22 := by ac_rfl
      _ ≤ (q + 50_000) * d + (q + 50_000) * t22 := Nat.add_le_add_right h1 _
      _ = (q + 50_000) * 10_000 := hSplit.symm
  have h3 : amt + fee ≤ q + 50_000 := Nat.le_of_mul_le_mul_right h2 (by decide)
  exact Nat.le_sub_of_add_le h3

theorem launch_muleta_maxWithFee_solvency_general (amt t22 : Nat) (ht : t22 < 10000) :
    let maxIn := (amt * 10_500) / (10_000 - t22) + 50_000
    let fee := (maxIn * t22 + 9_999) / 10_000
    maxIn - fee ≥ amt :=
  maxWithFee_solvency_core ht rfl rfl rfl

theorem launch_muleta_maxWithFee_solvency (amt t22 : Nat) (ht : t22 ≤ 500) :
    let maxIn := (amt * 10_500) / (10_000 - t22) + 50_000
    let fee := (maxIn * t22 + 9_999) / 10_000
    maxIn - fee ≥ amt :=
  launch_muleta_maxWithFee_solvency_general amt t22 (by omega)

end ToroFormal.EpochFeeMathProofs
