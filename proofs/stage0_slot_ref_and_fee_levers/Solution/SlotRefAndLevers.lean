/-
  Solution/SlotRefAndLevers.lean
  Proofs of all 20 SlotReferenceFee, FeeLever, and Orca PDA config-authority theorems.
  Zero sorry, zero custom axioms.
-/
import Bounty.Model

namespace ToroFormal.SlotRefLeverProofs

open ToroFormal.SlotRefLeverModel

theorem valid_config_bounds (c : SlotRefConfig) (hv : c.valid = true) :
    c.floorBps ≤ c.capBps ∧ c.capBps ≤ MAX_FEE_BASIS_POINTS ∧
    c.slowFloorBps ≤ c.slowCapBps ∧ c.slowCapBps ≤ MAX_FEE_BASIS_POINTS := by
  unfold SlotRefConfig.valid at hv
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hv
  exact ⟨hv.1.1.2, hv.1.1.1, hv.2, hv.1.2⟩

theorem scheduleBps_le_cap (floor cap free n : Nat) :
    scheduleBps floor cap free n ≤ min cap MAX_FEE_BASIS_POINTS := by
  unfold scheduleBps
  split
  · exact Nat.zero_le _
  · exact Nat.min_le_right _ _

theorem scheduleBps_free_zero (floor cap free n : Nat) (h : n ≤ free) :
    scheduleBps floor cap free n = 0 := by
  unfold scheduleBps
  simp [h]

theorem scheduleBps_mono (floor cap free n1 n2 : Nat) (h : n1 ≤ n2) :
    scheduleBps floor cap free n1 ≤ scheduleBps floor cap free n2 := by
  unfold scheduleBps
  by_cases h1 : n1 ≤ free
  · simp [h1]
  · have h2 : ¬ n2 ≤ free := by omega
    simp only [h1, h2, ↓reduceIte]
    have hmul : floor * n1 * n1 ≤ floor * n2 * n2 :=
      Nat.mul_le_mul (Nat.mul_le_mul_left floor h) h
    omega

private theorem eval_extract_ge
    {cfg : SlotRefConfig} {src dst : ActorRefState} {amt curSlot : Nat} {out : EvalOutcome}
    (hen : cfg.enabled = true) (hpos : amt > 0) (hge : amt ≥ cfg.minReferenceAmount)
    (heval : evaluateAndRecord cfg src dst amt curSlot = some out) :
    let win := cfg.windowForSlot curSlot
    let (c1, gn) := cfg.refGlobal curSlot
    let (s1, ss) := src.refSlot curSlot
    let (d1, ds) := dst.refSlot curSlot
    let (_, sw) := s1.refWindow win
    let (_, dw) := d1.refWindow win
    let own := min ss ds
    let m := min sw dw
    let fast := if own ≥ FAST_OWN_MIN then scheduleBps c1.floorBps c1.capBps c1.freeRefs gn else 0
    let slow := scheduleBps c1.slowFloorBps c1.slowCapBps c1.slowFreeRefs m
    out.config.slot = c1.slot ∧ out.config.count = c1.count ∧
    out.ownSlotOrd = own ∧ out.windowM = m ∧
    out.fastBps = fast ∧ out.slowBps = slow ∧ out.countsGlobally = true := by
  unfold evaluateAndRecord at heval
  have hne0 : (amt == 0) = false := by
    cases h : (amt == 0)
    · rfl
    · have : amt = 0 := eq_of_beq h; omega
  simp only [hen, Bool.not_true, hne0, Bool.false_or, Bool.false_eq_true, ↓reduceIte] at heval
  by_cases hv : cfg.valid = true
  · simp only [hv, Bool.not_true, Bool.false_eq_true, ↓reduceIte, hge] at heval
    cases hf : calculateFeeAt amt
        (max (if min (src.refSlot curSlot).2 (dst.refSlot curSlot).2 ≥ FAST_OWN_MIN
              then scheduleBps (cfg.refGlobal curSlot).1.floorBps (cfg.refGlobal curSlot).1.capBps
                (cfg.refGlobal curSlot).1.freeRefs (cfg.refGlobal curSlot).2
              else 0)
             (scheduleBps (cfg.refGlobal curSlot).1.slowFloorBps (cfg.refGlobal curSlot).1.slowCapBps
                (cfg.refGlobal curSlot).1.slowFreeRefs
                (min ((src.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2
                     ((dst.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2))) with
    | none => simp [hf] at heval
    | some fee =>
      simp only [hf, Option.some.injEq] at heval
      subst heval
      exact ⟨rfl, rfl, rfl, rfl, rfl, rfl, rfl⟩
  · have hvf : cfg.valid = false := by cases hc : cfg.valid <;> simp_all
    simp [hvf] at heval

theorem slot_decay_resets_to_zero
    (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome)
    (hcg : cfg.slot ≠ curSlot) (hsg : src.slot ≠ curSlot) (hdg : dst.slot ≠ curSlot)
    (hen : cfg.enabled = true) (hge : amt ≥ cfg.minReferenceAmount) (hpos : amt > 0)
    (heval : evaluateAndRecord cfg src dst amt curSlot = some out) :
    out.config.slot = curSlot ∧ out.config.count = 1 ∧
    out.ownSlotOrd = 1 ∧ out.fastBps = 0 := by
  have hx := eval_extract_ge hen hpos hge heval
  have hc : cfg.refGlobal curSlot = ({ cfg with slot := curSlot, count := 1 }, 1) := by
    unfold SlotRefConfig.refGlobal; simp [hcg]
  have hs : src.refSlot curSlot = ({ src with slot := curSlot, slotCount := 1 }, 1) := by
    unfold ActorRefState.refSlot; simp [hsg]
  have hd : dst.refSlot curSlot = ({ dst with slot := curSlot, slotCount := 1 }, 1) := by
    unfold ActorRefState.refSlot; simp [hdg]
  simp only [hc, hs, hd] at hx
  refine ⟨hx.1, hx.2.1, hx.2.2.1, ?_⟩
  rw [hx.2.2.2.2.1]
  simp [FAST_OWN_MIN]

theorem window_decay_resets_to_zero
    (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome)
    (hsw : src.window ≠ cfg.windowForSlot curSlot)
    (hdw : dst.window ≠ cfg.windowForSlot curSlot)
    (hen : cfg.enabled = true) (hpos : amt > 0) (hfree : cfg.slowFreeRefs ≥ 1)
    (heval : evaluateAndRecord cfg src dst amt curSlot = some out) :
    out.windowM = 1 ∧ out.slowBps = 0 := by
  unfold evaluateAndRecord at heval
  have hne0 : (amt == 0) = false := by
    cases h : (amt == 0)
    · rfl
    · have : amt = 0 := eq_of_beq h; omega
  simp only [hen, Bool.not_true, hne0, Bool.false_or, Bool.false_eq_true, ↓reduceIte] at heval
  by_cases hv : cfg.valid = true
  · simp only [hv, Bool.not_true, Bool.false_eq_true, ↓reduceIte] at heval
    by_cases hge : amt ≥ cfg.minReferenceAmount
    · simp only [hge, ↓reduceIte] at heval
      have hss : (src.refSlot curSlot).1.window = src.window := by
        unfold ActorRefState.refSlot; split <;> rfl
      have hds : (dst.refSlot curSlot).1.window = dst.window := by
        unfold ActorRefState.refSlot; split <;> rfl
      have hsw' : ((src.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2 = 1 := by
        unfold ActorRefState.refWindow; rw [hss]; simp [hsw]
      have hdw' : ((dst.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2 = 1 := by
        unfold ActorRefState.refWindow; rw [hds]; simp [hdw]
      have hcf : (cfg.refGlobal curSlot).1.slowFreeRefs = cfg.slowFreeRefs := by
        unfold SlotRefConfig.refGlobal; split <;> rfl
      rw [hsw', hdw', hcf] at heval
      have hmin1 : min 1 1 = 1 := rfl
      have hslow0 : scheduleBps (cfg.refGlobal curSlot).1.slowFloorBps
          (cfg.refGlobal curSlot).1.slowCapBps cfg.slowFreeRefs 1 = 0 :=
        scheduleBps_free_zero _ _ _ _ hfree
      rw [hmin1, hslow0, Nat.max_zero] at heval
      cases hf : calculateFeeAt amt
          (if min (src.refSlot curSlot).2 (dst.refSlot curSlot).2 ≥ FAST_OWN_MIN
           then scheduleBps (cfg.refGlobal curSlot).1.floorBps (cfg.refGlobal curSlot).1.capBps
             (cfg.refGlobal curSlot).1.freeRefs (cfg.refGlobal curSlot).2
           else 0) with
      | none => simp [hf] at heval
      | some fee =>
        simp only [hf, Option.some.injEq] at heval
        subst heval
        exact ⟨rfl, rfl⟩
    · simp only [hge, ↓reduceIte] at heval
      have hsw' : (src.refWindow (cfg.windowForSlot curSlot)).2 = 1 := by
        unfold ActorRefState.refWindow; simp [hsw]
      have hdw' : dst.nextInWindow (cfg.windowForSlot curSlot) = 1 := by
        unfold ActorRefState.nextInWindow; simp [hdw]
      rw [hsw', hdw'] at heval
      have hmin1 : min 1 1 = 1 := rfl
      have hslow0 : scheduleBps cfg.slowFloorBps cfg.slowCapBps cfg.slowFreeRefs 1 = 0 :=
        scheduleBps_free_zero _ _ _ _ hfree
      rw [hmin1, hslow0] at heval
      have hfast0 : (if (0 : Nat) ≥ FAST_OWN_MIN then scheduleBps cfg.floorBps cfg.capBps cfg.freeRefs 0 else 0) = 0 := by
        simp [FAST_OWN_MIN]
      rw [hfast0] at heval
      have hmax0 : max (0 : Nat) 0 = 0 := rfl
      rw [hmax0] at heval
      cases hf : calculateFeeAt amt 0 with
      | none => simp [hf] at heval
      | some fee =>
        simp only [hf, Option.some.injEq] at heval
        subst heval
        exact ⟨rfl, rfl⟩
  · have hvf : cfg.valid = false := by cases hc : cfg.valid <;> simp_all
    simp [hvf] at heval

theorem calculateFeeAt_le_amount (amt bps fee : Nat) (h : calculateFeeAt amt bps = some fee) :
    fee ≤ amt := by
  unfold calculateFeeAt at h
  by_cases hz : (bps == 0 || amt == 0) = true
  · simp only [hz, ↓reduceIte, Option.some.injEq] at h
    omega
  · have hzf : (bps == 0 || amt == 0) = false := by cases hc : (bps == 0 || amt == 0) <;> simp_all
    simp only [hzf, Bool.false_eq_true, ↓reduceIte] at h
    by_cases hgt : bps > MAX_FEE_BASIS_POINTS
    · simp [hgt] at h
    · simp only [hgt, ↓reduceIte, Option.some.injEq] at h
      subst h
      unfold MAX_FEE_BASIS_POINTS at hgt
      have hle : amt * bps ≤ amt * 10_000 := Nat.mul_le_mul_left amt (by omega)
      omega

theorem calculateFeeAt_ceil_exact (amt bps fee : Nat)
    (hbps : bps > 0) (hamt : amt > 0) (h : calculateFeeAt amt bps = some fee) :
    fee * 10_000 ≥ amt * bps ∧ (fee - 1) * 10_000 < amt * bps := by
  unfold calculateFeeAt at h
  have hnb : (bps == 0) = false := by
    cases hc : (bps == 0)
    · rfl
    · have : bps = 0 := eq_of_beq hc; omega
  have hna : (amt == 0) = false := by
    cases hc : (amt == 0)
    · rfl
    · have : amt = 0 := eq_of_beq hc; omega
  simp only [hnb, hna, Bool.false_or, Bool.false_eq_true, ↓reduceIte] at h
  by_cases hgt : bps > MAX_FEE_BASIS_POINTS
  · simp [hgt] at h
  · simp only [hgt, ↓reduceIte, Option.some.injEq] at h
    subst h
    have hpos : amt * bps ≥ 1 := Nat.mul_pos hamt hbps
    omega

theorem dust_never_griefs_global_or_dest
    (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome)
    (hen : cfg.enabled = true) (hpos : amt > 0) (hdu : amt < cfg.minReferenceAmount)
    (heval : evaluateAndRecord cfg src dst amt curSlot = some out) :
    out.countsGlobally = false ∧
    out.config.slot = cfg.slot ∧ out.config.count = cfg.count ∧
    out.dest = dst ∧ out.fastBps = 0 := by
  unfold evaluateAndRecord at heval
  have hne0 : (amt == 0) = false := by
    cases h : (amt == 0)
    · rfl
    · have : amt = 0 := eq_of_beq h; omega
  simp only [hen, Bool.not_true, hne0, Bool.false_or, Bool.false_eq_true, ↓reduceIte] at heval
  by_cases hv : cfg.valid = true
  · have hnge : ¬ amt ≥ cfg.minReferenceAmount := by omega
    simp only [hv, Bool.not_true, Bool.false_eq_true, ↓reduceIte, hnge] at heval
    have hfast0 : (if (0 : Nat) ≥ FAST_OWN_MIN then scheduleBps cfg.floorBps cfg.capBps cfg.freeRefs 0 else 0) = 0 := by
      simp [FAST_OWN_MIN]
    rw [hfast0, Nat.zero_max] at heval
    cases hf : calculateFeeAt amt
        (scheduleBps cfg.slowFloorBps cfg.slowCapBps cfg.slowFreeRefs
          (min (src.refWindow (cfg.windowForSlot curSlot)).2
               (dst.nextInWindow (cfg.windowForSlot curSlot)))) with
    | none => simp [hf] at heval
    | some fee =>
      simp only [hf, Option.some.injEq] at heval
      subst heval
      exact ⟨rfl, rfl, rfl, rfl, rfl⟩
  · have hvf : cfg.valid = false := by cases hc : cfg.valid <;> simp_all
    simp [hvf] at heval

theorem quieter_side_bounds_fee
    (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome)
    (hen : cfg.enabled = true) (hge : amt ≥ cfg.minReferenceAmount) (hpos : amt > 0)
    (heval : evaluateAndRecord cfg src dst amt curSlot = some out) :
    out.ownSlotOrd ≤ (src.refSlot curSlot).2 ∧
    out.ownSlotOrd ≤ (dst.refSlot curSlot).2 ∧
    out.windowM ≤ (src.refWindow (cfg.windowForSlot curSlot)).2 ∧
    out.windowM ≤ (dst.refWindow (cfg.windowForSlot curSlot)).2 := by
  have hx := eval_extract_ge hen hpos hge heval
  have hsw_snd : ((src.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2 =
      (src.refWindow (cfg.windowForSlot curSlot)).2 := by
    unfold ActorRefState.refWindow ActorRefState.refSlot
    split <;> split <;> rfl
  have hdw_snd : ((dst.refSlot curSlot).1.refWindow (cfg.windowForSlot curSlot)).2 =
      (dst.refWindow (cfg.windowForSlot curSlot)).2 := by
    unfold ActorRefState.refWindow ActorRefState.refSlot
    split <;> split <;> rfl
  refine ⟨?_, ?_, ?_, ?_⟩
  · rw [hx.2.2.1]; exact Nat.min_le_left _ _
  · rw [hx.2.2.1]; exact Nat.min_le_right _ _
  · rw [hx.2.2.2.1, ← hsw_snd]; exact Nat.min_le_left _ _
  · rw [hx.2.2.2.1, ← hdw_snd]; exact Nat.min_le_right _ _

theorem all_presets_valid_and_bounded (p : AggroPreset) :
    (SlotRefConfig.fromPreset p).valid = true ∧
    (SlotRefConfig.fromPreset p).freeRefs = 2 ∧
    (SlotRefConfig.fromPreset p).slowFreeRefs = 16 := by
  cases p <;> decide

theorem most_aggro_third_ref_witness :
    let c := SlotRefConfig.fromPreset .MostAggro
    scheduleBps c.floorBps c.capBps c.freeRefs 1 = 0 ∧
    scheduleBps c.floorBps c.capBps c.freeRefs 2 = 0 ∧
    scheduleBps c.floorBps c.capBps c.freeRefs 3 = 135 := by
  decide

theorem ceiling_monotonically_nonincreasing
    (l l' : FeeLeverState) (newMax : Nat) (hwf : l.wf = true)
    (h : applyCeilingTighten l newMax = some l') :
    l'.maxBps ≤ l.maxBps ∧ l'.maxBps ≤ MAX_FEE_BASIS_POINTS ∧ l'.wf = true := by
  unfold FeeLeverState.wf at hwf
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hwf
  unfold applyCeilingTighten at h
  by_cases hz : l.creatorIsZero = true
  · simp [hz] at h
  · have hzf : l.creatorIsZero = false := by cases hc : l.creatorIsZero <;> simp_all
    simp only [hzf, Bool.false_eq_true, ↓reduceIte] at h
    by_cases h1 : newMax > l.maxBps
    · simp [h1] at h
    · by_cases h2 : newMax < l.minBps
      · simp [h1, h2] at h
      · simp only [h1, h2, decide_false, Bool.false_or, Bool.false_eq_true, ↓reduceIte,
                   Option.some.injEq] at h
        subst h
        dsimp only
        refine ⟨by omega, by omega, ?_⟩
        unfold FeeLeverState.wf
        simp only [Bool.and_eq_true, decide_eq_true_eq]
        omega

theorem renounced_zero_eoa_override (l : FeeLeverState) (signerIsCreator : Bool) (nextBps : Nat)
    (hzero : l.creatorIsZero = true) :
    applyCreatorSet l signerIsCreator nextBps = none ∧
    applyCeilingTighten l nextBps = none := by
  unfold applyCreatorSet applyCeilingTighten
  simp [hzero]

theorem auto_twap_step_bounded (l : FeeLeverState) (rawTarget : Nat) (hwf : l.wf = true) :
    let l' := applyAutoTwapStep l rawTarget
    l'.wf = true ∧
    l'.currentBps ≤ l.currentBps + l.maxStepBps ∧
    l.currentBps ≤ l'.currentBps + l.maxStepBps := by
  unfold FeeLeverState.wf at hwf
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hwf
  unfold applyAutoTwapStep clampToRange FeeLeverState.wf
  dsimp only
  simp only [Bool.and_eq_true, decide_eq_true_eq]
  split <;> omega

theorem deposit_fee_zero_default (amt : Nat) : directDepositNet amt = amt := by
  unfold directDepositNet DEFAULT_DIRECT_DEPOSIT_FEE_BPS
  dsimp only
  omega

theorem orca_protocol_fee_split_conservation (collected burnShareBps : Nat)
    (_hlo : MIN_BURN_SHARE_BPS ≤ burnShareBps) (hhi : burnShareBps ≤ MAX_BURN_SHARE_BPS) :
    let (burn, pol) := orcaProtocolFeeSplit collected burnShareBps
    burn + pol = collected ∧ burn ≤ collected ∧ pol ≤ collected := by
  unfold orcaProtocolFeeSplit MAX_BURN_SHARE_BPS at *
  dsimp only
  have hle : (collected * burnShareBps) / 10_000 ≤ collected := by
    have hmul : collected * burnShareBps ≤ collected * 10_000 :=
      Nat.mul_le_mul_left collected (by omega)
    omega
  omega

theorem orca_fee_rate_bounded_step (s : OrcaConfigPdaState) (rawTarget : Nat) (hwf : s.wf = true) :
    let p' := applyAutoTwapStep s.poolFeeLever rawTarget
    p'.wf = true ∧ p'.currentBps ≤ MAX_WHIRLPOOL_FEE_RATE ∧
    p'.currentBps ≤ s.poolFeeLever.currentBps + s.poolFeeLever.maxStepBps ∧
    s.poolFeeLever.currentBps ≤ p'.currentBps + s.poolFeeLever.maxStepBps := by
  unfold OrcaConfigPdaState.wf at hwf
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hwf
  have hb := auto_twap_step_bounded s.poolFeeLever rawTarget hwf.1.1.1
  have hmax : (applyAutoTwapStep s.poolFeeLever rawTarget).maxBps = s.poolFeeLever.maxBps := by
    unfold applyAutoTwapStep; rfl
  have hle : (applyAutoTwapStep s.poolFeeLever rawTarget).currentBps ≤
      (applyAutoTwapStep s.poolFeeLever rawTarget).maxBps := by
    have h1 := hb.1; unfold FeeLeverState.wf at h1
    simp only [Bool.and_eq_true, decide_eq_true_eq] at h1; exact h1.1.2
  exact ⟨hb.1, by rw [hmax] at hle; omega, hb.2.1, hb.2.2⟩

theorem orca_protocol_fee_rate_bounded_step (s : OrcaConfigPdaState) (rawTarget : Nat) (hwf : s.wf = true) :
    let pr' := applyAutoTwapStep s.protoFeeLever rawTarget
    pr'.wf = true ∧ pr'.currentBps ≤ s.protoHardCap ∧
    pr'.currentBps ≤ s.protoFeeLever.currentBps + s.protoFeeLever.maxStepBps ∧
    s.protoFeeLever.currentBps ≤ pr'.currentBps + s.protoFeeLever.maxStepBps := by
  unfold OrcaConfigPdaState.wf at hwf
  simp only [Bool.and_eq_true, decide_eq_true_eq] at hwf
  have hb := auto_twap_step_bounded s.protoFeeLever rawTarget hwf.1.2
  have hmax : (applyAutoTwapStep s.protoFeeLever rawTarget).maxBps = s.protoFeeLever.maxBps := by
    unfold applyAutoTwapStep; rfl
  have hle : (applyAutoTwapStep s.protoFeeLever rawTarget).currentBps ≤
      (applyAutoTwapStep s.protoFeeLever rawTarget).maxBps := by
    have h1 := hb.1; unfold FeeLeverState.wf at h1
    simp only [Bool.and_eq_true, decide_eq_true_eq] at h1; exact h1.1.2
  exact ⟨hb.1, by rw [hmax] at hle; omega, hb.2.1, hb.2.2⟩

theorem orca_config_pda_zero_eoa_override (s : OrcaConfigPdaState) (signerIsEoa : Bool) (nextRate : Nat)
    (hf : s.feeAuthIsPda = true) (hc : s.collectAuthIsPda = true) :
    manualEoaSetPoolFee s signerIsEoa nextRate = none ∧
    manualEoaCollectRedirect s signerIsEoa = none := by
  unfold manualEoaSetPoolFee manualEoaCollectRedirect
  simp [hf, hc]

end ToroFormal.SlotRefLeverProofs
