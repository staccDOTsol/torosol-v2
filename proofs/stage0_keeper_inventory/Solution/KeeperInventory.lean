/-
  Solution/KeeperInventory.lean
  Proofs of all 22 KeeperInventory anti-deadlock and zero-ping-pong theorems.
  Zero sorry, zero custom axioms.
-/
import Std
import Bounty.Model

namespace ToroFormal.KeeperInventoryProofs

open ToroFormal.KeeperInventoryModel

theorem decision_compactEmergency (inp : SolReplenishInput) :
    (computeSolReplenishPolicy inp).compactEmergency = isCompactEmergency inp := by
  unfold computeSolReplenishPolicy; dsimp only
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> rfl

theorem decision_walletOnlyRelief (inp : SolReplenishInput) :
    (computeSolReplenishPolicy inp).walletOnlyRelief = isWalletOnlyRelief inp := by
  unfold computeSolReplenishPolicy; dsimp only
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> rfl

theorem decision_targetSolLam (inp : SolReplenishInput) :
    (computeSolReplenishPolicy inp).targetSolLam = computeTargetSolLam inp := by
  unfold computeSolReplenishPolicy; dsimp only
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> rfl

theorem decision_minAskToro (inp : SolReplenishInput) :
    (computeSolReplenishPolicy inp).minAskToro = computeMinAskToro inp := by
  unfold computeSolReplenishPolicy; dsimp only
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> rfl

theorem decision_minToroForReplenish (inp : SolReplenishInput) :
    (computeSolReplenishPolicy inp).minToroForReplenish = computeMinToroForReplenish inp := by
  unfold computeSolReplenishPolicy; dsimp only
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> try rfl
  split <;> rfl

theorem restock_eligible_bounds {r : CompactAskRestockInput}
    (h : shouldRunCompactAskRestock r = true) :
    r.nativeNowLam ≥ r.compactAskMinNativeLam ∧
    r.availToroInventoryAtoms < r.compactAskMinToroAtoms ∧
    r.nowMs - r.lastSolReplenishMs ≥ r.crossCooldownMs := by
  unfold shouldRunCompactAskRestock at h
  split at h <;> try contradiction
  split at h <;> try contradiction
  split at h <;> try contradiction
  split at h <;> try contradiction
  split at h <;> try contradiction
  split at h <;> try contradiction
  split at h <;> try contradiction
  omega

theorem replenish_eligible_extract {inp : SolReplenishInput}
    (h : (computeSolReplenishPolicy inp).eligible = true) :
    (inp.lpToroAtoms + inp.walletToroAtoms ≥ computeMinToroForReplenish inp ∨
      isWalletOnlyRelief inp = true) ∧
    inp.nativeNowLam + 50_000_000 < computeTargetSolLam inp ∧
    inp.totalLamports > 0 ∧
    inp.poolTokenSupply > 0 := by
  unfold computeSolReplenishPolicy at h; dsimp only at h
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  split at h <;> try (simp at h)
  refine ⟨?_, ?_, ?_, ?_⟩
  · by_cases hlt : inp.lpToroAtoms + inp.walletToroAtoms < computeMinToroForReplenish inp
    · right; grind
    · left; omega
  · omega
  · grind
  · grind

theorem emergency_target_cap_lt_tier1a {inp : SolReplenishInput}
    (hEmerg : (computeSolReplenishPolicy inp).compactEmergency = true)
    (hBuf : inp.compactAskMinNativeLam > REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM)
    (hCapLeTarget : inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM < inp.solReplenishTargetLam) :
    (computeSolReplenishPolicy inp).targetSolLam =
      inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM ∧
    (computeSolReplenishPolicy inp).targetSolLam < inp.compactAskMinNativeLam := by
  rw [decision_compactEmergency] at hEmerg
  rw [decision_targetSolLam]
  have hCapEq : computeEmergencyTargetCap inp =
      inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM := by
    unfold computeEmergencyTargetCap; simp [hBuf]
  have hTgtEq : computeTargetSolLam inp =
      inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM := by
    unfold computeTargetSolLam; dsimp only; rw [hCapEq, hEmerg]; simp [hCapLeTarget]
  refine ⟨hTgtEq, ?_⟩
  rw [hTgtEq]
  unfold REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM at *
  omega

theorem disjoint_compact_emergency_vs_tier1a
    {inp : SolReplenishInput} {restock : CompactAskRestockInput}
    (hSameNative : restock.nativeNowLam = inp.nativeNowLam)
    (hFloor : restock.compactAskMinNativeLam ≥ 300_000_000)
    (hEmerg : (computeSolReplenishPolicy inp).compactEmergency = true) :
    shouldRunCompactAskRestock restock = false := by
  rw [decision_compactEmergency] at hEmerg
  unfold isCompactEmergency at hEmerg
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hEmerg
  have hNativeLt : inp.nativeNowLam < 300_000_000 := hEmerg.1.2
  cases hr : shouldRunCompactAskRestock restock
  · rfl
  · exfalso
    have ⟨hGe, _, _⟩ := restock_eligible_bounds hr
    omega

theorem minToroForReplenish_ge_135M_of_not_emergency {inp : SolReplenishInput}
    (hNotEmerg : isCompactEmergency inp = false) :
    computeMinToroForReplenish inp ≥ 135_000_000 := by
  unfold computeMinToroForReplenish
  simp only [hNotEmerg, Bool.false_eq_true, ↓reduceIte]
  split
  · omega
  · split <;> omega

theorem disjoint_normal_mode_vs_tier1a
    {inp : SolReplenishInput} {restock : CompactAskRestockInput}
    (hSameAvail : restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms)
    (hAskFloor : restock.compactAskMinToroAtoms ≤ 135_000_000)
    (hNotEmerg : (computeSolReplenishPolicy inp).compactEmergency = false)
    (hNotWalletRelief : (computeSolReplenishPolicy inp).walletOnlyRelief = false)
    (hRepElig : (computeSolReplenishPolicy inp).eligible = true) :
    shouldRunCompactAskRestock restock = false := by
  rw [decision_compactEmergency] at hNotEmerg
  rw [decision_walletOnlyRelief] at hNotWalletRelief
  have hMinToro := minToroForReplenish_ge_135M_of_not_emergency hNotEmerg
  have ⟨hAvailOr, _, _, _⟩ := replenish_eligible_extract hRepElig
  have hAvailGe : inp.lpToroAtoms + inp.walletToroAtoms ≥ 135_000_000 := by
    rcases hAvailOr with hGe | hWR
    · omega
    · rw [hNotWalletRelief] at hWR; contradiction
  cases hr : shouldRunCompactAskRestock restock
  · rfl
  · exfalso
    have ⟨_, hLt, _⟩ := restock_eligible_bounds hr
    omega

theorem keeper_coupling_excludes_critically_starved
    {nativeNowLam lpSolLam wsolLam resLam minWaveSolBidLam : Nat}
    (hRes : resLam = PROD_SOL_DEPLOY_FLOOR_LAM)
    (hBid : minWaveSolBidLam ≤ 49_000_000)
    (hNative : nativeNowLam ≥ PROD_COMPACT_ASK_MIN_NATIVE_LAM) :
    ¬ (keeperEstMuletaSolAvail nativeNowLam lpSolLam wsolLam resLam < minWaveSolBidLam * 3) := by
  unfold keeperEstMuletaSolAvail PROD_SOL_DEPLOY_FLOOR_LAM PROD_COMPACT_ASK_MIN_NATIVE_LAM at *
  have hGt : nativeNowLam > 250_000_000 + 2_000_000 := by omega
  simp only [hRes, hGt, ↓reduceIte]
  omega

theorem main_simultaneous_disjointness_theorem
    (inp : SolReplenishInput) (restock : CompactAskRestockInput) (wsolLam : Nat)
    (hSameNative : restock.nativeNowLam = inp.nativeNowLam)
    (hSameAvail : restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms)
    (hProdNativeFloor : restock.compactAskMinNativeLam = PROD_COMPACT_ASK_MIN_NATIVE_LAM)
    (hProdToroFloor : restock.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS)
    (hBid : inp.minWaveSolBidLam ≤ 49_000_000)
    (hCoupling : inp.estMuletaSolAvailLam =
      keeperEstMuletaSolAvail inp.nativeNowLam inp.lpSolLam wsolLam PROD_SOL_DEPLOY_FLOOR_LAM) :
    ¬ ((computeSolReplenishPolicy inp).eligible = true ∧
       shouldRunCompactAskRestock restock = true) := by
  rintro ⟨hRep, hRes⟩
  have ⟨hNatGe, _, _⟩ := restock_eligible_bounds hRes
  rw [hSameNative, hProdNativeFloor] at hNatGe
  have hNotStarved : ¬ (inp.estMuletaSolAvailLam < inp.minWaveSolBidLam * 3) := by
    rw [hCoupling]
    exact keeper_coupling_excludes_critically_starved rfl hBid hNatGe
  have hStarvedFalse : isCriticallyStarved inp = false := by
    unfold isCriticallyStarved; simp [hNotStarved]
  have hNotEmerg : (computeSolReplenishPolicy inp).compactEmergency = false := by
    rw [decision_compactEmergency]; unfold isCompactEmergency; simp [hStarvedFalse]
  have hNotWR : (computeSolReplenishPolicy inp).walletOnlyRelief = false := by
    rw [decision_walletOnlyRelief]; unfold isWalletOnlyRelief; simp [hStarvedFalse]
  have hFalse := disjoint_normal_mode_vs_tier1a hSameAvail
    (by rw [hProdToroFloor]; unfold PROD_COMPACT_ASK_MIN_TORO_ATOMS; omega)
    hNotEmerg hNotWR hRep
  rw [hFalse] at hRes
  contradiction

theorem wallet_only_uncoupled_overlap_counterexample :
    ∃ (inp : SolReplenishInput) (restock : CompactAskRestockInput),
      restock.nativeNowLam = inp.nativeNowLam ∧
      restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms ∧
      restock.compactAskMinNativeLam = PROD_COMPACT_ASK_MIN_NATIVE_LAM ∧
      restock.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS ∧
      (computeSolReplenishPolicy inp).eligible = true ∧
      shouldRunCompactAskRestock restock = true := by
  refine ⟨
    { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_000_000
      lastSolReplenishMs := 0, solReplenishCooldownMs := 45_000
      nativeNowLam := 420_000_000, lpSolLam := 10_000_000, lpToroAtoms := 50_000_000
      walletToroAtoms := 40_000_000, estMuletaSolAvailLam := 10_000_000
      minWaveSolBidLam := 10_000_000, solReplenishTargetLam := PROD_SOL_REPLENISH_TARGET_LAM
      compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
      maxResTokens := 7_250_000_000, totalLamports := 23_309_694_560
      poolTokenSupply := 10_000_000_000 },
    { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_000_000
      lastCompactAskRestockMs := 0, lastSolReplenishMs := 0
      compactAskCooldownMs := 45_000, crossCooldownMs := ANTI_PINGPONG_CROSS_COOLDOWN_MS
      nativeNowLam := 420_000_000, compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
      availToroInventoryAtoms := 90_000_000, compactAskMinToroAtoms := PROD_COMPACT_ASK_MIN_TORO_ATOMS
      totalLamports := 23_309_694_560, poolTokenSupply := 10_000_000_000 },
    rfl, rfl, rfl, rfl, by decide, by decide⟩

theorem minAskToro_ge_120M_of_not_emergency {inp : SolReplenishInput}
    (hNotEmerg : isCompactEmergency inp = false) :
    computeMinAskToro inp ≥ REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS := by
  unfold computeMinAskToro REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS; dsimp only
  split
  · omega
  · split
    · exact Nat.le_max_right _ _
    · simp only [hNotEmerg, Bool.false_eq_true, ↓reduceIte]; omega

theorem post_replenish_normal_zero_pingpong
    {inp : SolReplenishInput} {restockPost : CompactAskRestockInput}
    {pulledFromLp postWalletToro : Nat}
    (hNotEmerg : (computeSolReplenishPolicy inp).compactEmergency = false)
    (hLpGe : inp.lpToroAtoms ≥ REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS)
    (hPullBound : pulledFromLp ≤ inp.lpToroAtoms - (computeSolReplenishPolicy inp).minAskToro)
    (hPostAvail : restockPost.availToroInventoryAtoms = (inp.lpToroAtoms - pulledFromLp) + postWalletToro)
    (hProdToroFloor : restockPost.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS) :
    shouldRunCompactAskRestock restockPost = false := by
  rw [decision_compactEmergency] at hNotEmerg
  rw [decision_minAskToro] at hPullBound
  have hMinAskGe := minAskToro_ge_120M_of_not_emergency hNotEmerg
  have hPostGe : restockPost.availToroInventoryAtoms ≥ PROD_COMPACT_ASK_MIN_TORO_ATOMS := by
    unfold REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS PROD_COMPACT_ASK_MIN_TORO_ATOMS at *
    omega
  cases hr : shouldRunCompactAskRestock restockPost
  · rfl
  · exfalso
    have ⟨_, hLt, _⟩ := restock_eligible_bounds hr
    omega

theorem withdraw_sol_post_native_bound
    {nativeNow targetSol L S redeemTokens pad : Nat}
    (hS : S > 0) (hNatLe : nativeNow ≤ targetSol)
    (hRedeemLe : redeemTokens ≤ ((targetSol - nativeNow) * S) / L + pad) :
    nativeNow + (redeemTokens * L) / S ≤ targetSol + (pad * L) / S := by
  have h1 : redeemTokens * L ≤ (((targetSol - nativeNow) * S) / L + pad) * L :=
    Nat.mul_le_mul_right L hRedeemLe
  have h2 : (((targetSol - nativeNow) * S) / L) * L ≤ (targetSol - nativeNow) * S :=
    Nat.div_mul_le_self ((targetSol - nativeNow) * S) L
  have h3 : redeemTokens * L ≤ (targetSol - nativeNow) * S + pad * L := by
    have hexp : (((targetSol - nativeNow) * S) / L + pad) * L =
        (((targetSol - nativeNow) * S) / L) * L + pad * L := Nat.add_mul _ _ _
    omega
  have h4 : (redeemTokens * L) / S ≤ ((targetSol - nativeNow) * S + pad * L) / S :=
    Nat.div_le_div_right h3
  have h5 : ((targetSol - nativeNow) * S + pad * L) / S = (targetSol - nativeNow) + (pad * L) / S := by
    rw [Nat.add_comm, Nat.add_mul_div_right _ _ hS, Nat.add_comm]
  omega

theorem post_replenish_emergency_zero_pingpong
    {inp : SolReplenishInput} {restockPost : CompactAskRestockInput}
    {redeemTokens pulledSol : Nat}
    (hEmerg : (computeSolReplenishPolicy inp).compactEmergency = true)
    (hElig : (computeSolReplenishPolicy inp).eligible = true)
    (hBuf : inp.compactAskMinNativeLam > REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM)
    (hCapLeTarget : inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM < inp.solReplenishTargetLam)
    (hRedeemLe : redeemTokens ≤ ((computeSolReplenishPolicy inp).targetSolLam - inp.nativeNowLam) *
      inp.poolTokenSupply / inp.totalLamports + 2_000_000)
    (hNavMargin : (2_000_000 * inp.totalLamports) / inp.poolTokenSupply + pulledSol <
      REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM)
    (hSameFloor : restockPost.compactAskMinNativeLam = inp.compactAskMinNativeLam)
    (hPostNative : restockPost.nativeNowLam =
      inp.nativeNowLam + (redeemTokens * inp.totalLamports) / inp.poolTokenSupply + pulledSol) :
    shouldRunCompactAskRestock restockPost = false := by
  have ⟨_, hNatLtTgt, _, hSPos⟩ := replenish_eligible_extract hElig
  have ⟨hTgtEq, _⟩ := emergency_target_cap_lt_tier1a hEmerg hBuf hCapLeTarget
  rw [decision_targetSolLam] at hTgtEq hRedeemLe
  have hBound := withdraw_sol_post_native_bound hSPos (by omega) hRedeemLe
  have hPostLt : restockPost.nativeNowLam < restockPost.compactAskMinNativeLam := by
    rw [hPostNative, hSameFloor]; omega
  cases hr : shouldRunCompactAskRestock restockPost
  · rfl
  · exfalso
    have ⟨hGe, _, _⟩ := restock_eligible_bounds hr
    omega

theorem emergency_nav15_boundary_sharp :
    370_000_000 + (2_000_000 * 150_000_000_000) / 10_000_000_000 = PROD_COMPACT_ASK_MIN_NATIVE_LAM := by
  decide

theorem cross_cooldown_immediate_zero_pingpong
    {restock : CompactAskRestockInput}
    (hCross : restock.crossCooldownMs = ANTI_PINGPONG_CROSS_COOLDOWN_MS)
    (hWithin : restock.nowMs - restock.lastSolReplenishMs < ANTI_PINGPONG_CROSS_COOLDOWN_MS) :
    shouldRunCompactAskRestock restock = false := by
  cases hr : shouldRunCompactAskRestock restock
  · rfl
  · exfalso
    have ⟨_, _, hGe⟩ := restock_eligible_bounds hr
    omega

theorem anti_deadlock_2026_12_01_witness :
    let navL := 23_309_694_560
    let navS := 10_000_000_000
    let inp : SolReplenishInput :=
      { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_796_161_500_000
        lastSolReplenishMs := 1_796_160_900_000, solReplenishCooldownMs := 45_000
        nativeNowLam := 252_100_000, lpSolLam := 15_100_000, lpToroAtoms := 140_700_000
        walletToroAtoms := 37_900_000, estMuletaSolAvailLam := 15_200_000
        minWaveSolBidLam := 10_000_000, solReplenishTargetLam := PROD_SOL_REPLENISH_TARGET_LAM
        compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        maxResTokens := 7_250_000_000, totalLamports := navL, poolTokenSupply := navS }
    let d := computeSolReplenishPolicy inp
    let postNative := inp.nativeNowLam + ((d.wantFromLp + d.walletExcessToro) * navL) / navS
    let postAvailToro := (inp.lpToroAtoms - d.wantFromLp) + REPLENISH_KEEP_WALLET_TORO_ATOMS
    let restockAfterCooldown : CompactAskRestockInput :=
      { solIsA := true, epochFreshForWithdraw := true
        nowMs := inp.nowMs + ANTI_PINGPONG_CROSS_COOLDOWN_MS + 10_000
        lastCompactAskRestockMs := 0, lastSolReplenishMs := inp.nowMs
        compactAskCooldownMs := 45_000, crossCooldownMs := ANTI_PINGPONG_CROSS_COOLDOWN_MS
        nativeNowLam := postNative, compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        availToroInventoryAtoms := postAvailToro
        compactAskMinToroAtoms := PROD_COMPACT_ASK_MIN_TORO_ATOMS
        totalLamports := navL, poolTokenSupply := navS }
    d.eligible = true ∧ d.compactEmergency = false ∧ d.wantFromLp = 20_700_000 ∧
    postAvailToro = 130_000_000 ∧ shouldRunCompactAskRestock restockAfterCooldown = false := by
  decide

theorem anti_deadlock_compact_emergency_witness :
    let navL := 23_309_694_560
    let navS := 10_000_000_000
    let inp : SolReplenishInput :=
      { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_796_161_500_000
        lastSolReplenishMs := 0, solReplenishCooldownMs := 45_000
        nativeNowLam := 253_000_000, lpSolLam := 15_500_000, lpToroAtoms := 94_900_000
        walletToroAtoms := 10_000_000, estMuletaSolAvailLam := 15_500_000
        minWaveSolBidLam := 10_000_000, solReplenishTargetLam := PROD_SOL_REPLENISH_TARGET_LAM
        compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        maxResTokens := 7_250_000_000, totalLamports := navL, poolTokenSupply := navS }
    let d := computeSolReplenishPolicy inp
    let postNative := inp.nativeNowLam + (d.wantFromLp * navL) / navS
    let restockAfterCooldown : CompactAskRestockInput :=
      { solIsA := true, epochFreshForWithdraw := true
        nowMs := inp.nowMs + ANTI_PINGPONG_CROSS_COOLDOWN_MS + 10_000
        lastCompactAskRestockMs := 0, lastSolReplenishMs := inp.nowMs
        compactAskCooldownMs := 45_000, crossCooldownMs := ANTI_PINGPONG_CROSS_COOLDOWN_MS
        nativeNowLam := postNative, compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        availToroInventoryAtoms := (inp.lpToroAtoms - d.wantFromLp) + REPLENISH_KEEP_WALLET_TORO_ATOMS
        compactAskMinToroAtoms := PROD_COMPACT_ASK_MIN_TORO_ATOMS
        totalLamports := navL, poolTokenSupply := navS }
    d.eligible = true ∧ d.compactEmergency = true ∧ d.minAskToro = 40_000_000 ∧
    d.targetSolLam = 370_000_000 ∧ postNative < PROD_COMPACT_ASK_MIN_NATIVE_LAM ∧
    shouldRunCompactAskRestock restockAfterCooldown = false := by
  decide

end ToroFormal.KeeperInventoryProofs
