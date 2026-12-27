/-
  Solution/ExtremesAndCapacity.lean
  Proofs of all 20 arithmetic, Orca dynamic-fee, sovereign-state,
  and sovereign mint-capacity extreme theorems.
  Zero sorry, zero custom axioms.
-/
import Bounty.Model

namespace ToroFormal.ExtremesProofs

open ToroFormal.ExtremesModel

theorem t22_zero_and_one_extremes :
    t22FeeCeil 0 0 = 0 ∧ t22FeeCeil 0 MAX_FEE_BASIS_POINTS = 0 ∧
    t22FeeCeil 1 0 = 0 ∧ t22FeeCeil 1 1 = 1 ∧
    t22FeeCeil 1 HARD_T22_CEILING_BPS = 1 ∧
    t22FeeCeil 1 MAX_FEE_BASIS_POINTS = 1 := by
  decide

theorem t22_u64_u128_max_extremes :
    t22FeeCeil U64_MAX 0 = 0 ∧
    t22FeeCeil U64_MAX MAX_FEE_BASIS_POINTS = U64_MAX ∧
    t22FeeCeil U128_MAX 0 = 0 ∧
    t22FeeCeil U128_MAX MAX_FEE_BASIS_POINTS = U128_MAX := by
  decide

theorem t22_fee_le_amount (amt bps : Nat) : t22FeeCeil amt bps ≤ amt := by
  unfold t22FeeCeil MAX_FEE_BASIS_POINTS
  by_cases hz : (bps == 0 || amt == 0) = true
  · simp [hz]
  · have hzf : (bps == 0 || amt == 0) = false := by cases hc : (bps == 0 || amt == 0) <;> simp_all
    simp only [hzf, Bool.false_eq_true, ↓reduceIte]
    have hmul : amt * min bps 10_000 ≤ amt * 10_000 :=
      Nat.mul_le_mul_left amt (Nat.min_le_right bps 10_000)
    omega

theorem t22_hard_ceiling_10pct_bound (amt bps : Nat) (h : bps ≤ HARD_T22_CEILING_BPS) :
    10 * t22FeeCeil amt bps ≤ amt + 9 := by
  unfold t22FeeCeil HARD_T22_CEILING_BPS MAX_FEE_BASIS_POINTS at *
  by_cases hz : (bps == 0 || amt == 0) = true
  · simp [hz]
  · have hzf : (bps == 0 || amt == 0) = false := by cases hc : (bps == 0 || amt == 0) <;> simp_all
    simp only [hzf, Bool.false_eq_true, ↓reduceIte]
    have hmin : min bps 10_000 ≤ 1_000 := by omega
    have hmul : amt * min bps 10_000 ≤ amt * 1_000 := Nat.mul_le_mul_left amt hmin
    omega

theorem epoch_boundary_switch (cur newer olderBps newerBps : Nat) :
    (cur < newer → t22ActiveEpochFee cur newer olderBps newerBps = olderBps) ∧
    (cur = newer → t22ActiveEpochFee cur newer olderBps newerBps = newerBps) ∧
    (cur > newer → t22ActiveEpochFee cur newer olderBps newerBps = newerBps) := by
  unfold t22ActiveEpochFee
  refine ⟨fun h => ?_, fun h => ?_, fun h => ?_⟩
  · simp [Nat.not_le.mpr h]
  · simp [h]
  · simp [Nat.le_of_lt h]

theorem slot_gap_decay_extremes :
    slotDecayCount 0 0 0 = 1 ∧
    slotDecayCount 0 100 0 = 101 ∧
    slotDecayCount 0 U64_MAX 1 = 1 ∧
    slotDecayCount 100 U64_MAX U64_MAX = 1 ∧
    slotDecayCount U64_MAX U64_MAX 0 = 1 := by
  decide

theorem orca_fee_rate_capped (baseRate variableGain volAcc maxVolAcc : Nat) :
    adaptiveOrcaFeeRate baseRate variableGain volAcc maxVolAcc ≤ MAX_ORCA_FEE_RATE := by
  unfold adaptiveOrcaFeeRate
  exact Nat.min_le_right _ _

theorem orca_fee_rate_extremes :
    adaptiveOrcaFeeRate 0 0 0 0 = 0 ∧
    adaptiveOrcaFeeRate 0 0 U64_MAX U64_MAX = 0 ∧
    adaptiveOrcaFeeRate 0 1_000_000 U64_MAX 60_000 = MAX_ORCA_FEE_RATE ∧
    adaptiveOrcaFeeRate MAX_ORCA_FEE_RATE 1_000_000 U64_MAX U64_MAX = MAX_ORCA_FEE_RATE := by
  decide

theorem orca_proto_rate_capped (rawProto : Nat) :
    adaptiveOrcaProtoRate rawProto ≤ MAX_ORCA_PROTOCOL_FEE_RATE := by
  unfold adaptiveOrcaProtoRate
  exact Nat.min_le_right _ _

theorem orca_proto_rate_extremes :
    adaptiveOrcaProtoRate 0 = 0 ∧
    adaptiveOrcaProtoRate MAX_ORCA_PROTOCOL_FEE_RATE = MAX_ORCA_PROTOCOL_FEE_RATE ∧
    adaptiveOrcaProtoRate U64_MAX = MAX_ORCA_PROTOCOL_FEE_RATE := by
  decide

theorem burn_pol_split_conservation (collected bps : Nat) :
    let (burn, pol) := burnPolSplit collected bps
    burn + pol = collected ∧ burn ≤ collected ∧ pol ≤ collected := by
  unfold burnPolSplit MAX_BURN_SHARE_BPS
  dsimp only
  have hle : collected * min bps 9_000 ≤ collected * 10_000 :=
    Nat.mul_le_mul_left collected (by omega)
  omega

theorem burn_pol_split_extremes :
    burnPolSplit 0 6_000 = (0, 0) ∧
    burnPolSplit 1 6_000 = (0, 1) ∧
    (burnPolSplit U64_MAX 6_000).1 + (burnPolSplit U64_MAX 6_000).2 = U64_MAX ∧
    (burnPolSplit U64_MAX 9_000).1 + (burnPolSplit U64_MAX 9_000).2 = U64_MAX := by
  decide

theorem empty_vault_redeem (v : SovereignVault)
    (_hr : v.reserveLamports = 0) (hs : v.supplyAtoms = 0) :
    vaultRedeem v 0 = some (v, 0) ∧ vaultRedeem v 1 = none := by
  unfold vaultRedeem
  simp [hs]

theorem single_unit_dust_redeem (v : SovereignVault)
    (hr : v.reserveLamports = 1) (hs : v.supplyAtoms = 1) :
    vaultRedeem v 1 = some ({ v with reserveLamports := 0, supplyAtoms := 0 }, 1) := by
  unfold vaultRedeem
  simp [hs]
  exact hr

theorem total_last_exit_redeem (v : SovereignVault) (hs : v.supplyAtoms > 0) :
    vaultRedeem v v.supplyAtoms =
      some ({ v with reserveLamports := 0, supplyAtoms := 0 }, v.reserveLamports) := by
  unfold vaultRedeem
  have hne : (v.supplyAtoms == 0) = false := by
    cases hc : (v.supplyAtoms == 0)
    · rfl
    · have : v.supplyAtoms = 0 := eq_of_beq hc; omega
  have hdiv : v.supplyAtoms * v.reserveLamports / v.supplyAtoms = v.reserveLamports :=
    Nat.mul_div_cancel_left v.reserveLamports hs
  simp [hne, hdiv]

theorem redeem_conservation (v v' : SovereignVault) (burn payout : Nat)
    (h : vaultRedeem v burn = some (v', payout)) :
    v'.reserveLamports + payout = v.reserveLamports ∧
    v'.supplyAtoms + burn = v.supplyAtoms := by
  unfold vaultRedeem at h
  by_cases hgt : burn > v.supplyAtoms
  · simp [hgt] at h
  · simp only [hgt, ↓reduceIte] at h
    by_cases hz : (v.supplyAtoms == 0) = true
    · have hs0 : v.supplyAtoms = 0 := eq_of_beq hz
      simp only [hz, ↓reduceIte, Option.some.injEq, Prod.mk.injEq] at h
      rcases h with ⟨hv, hp⟩
      subst hv; subst hp
      omega
    · have hzf : (v.supplyAtoms == 0) = false := by cases hc : (v.supplyAtoms == 0) <;> simp_all
      have hspos : v.supplyAtoms > 0 := by
        cases hsz : v.supplyAtoms with
        | zero => simp [hsz] at hzf
        | succ k => exact Nat.succ_pos k
      simp only [hzf, Bool.false_eq_true, ↓reduceIte, Option.some.injEq, Prod.mk.injEq] at h
      rcases h with ⟨hv, hp⟩
      subst hv; subst hp
      dsimp only
      have hmul : burn * v.reserveLamports ≤ v.supplyAtoms * v.reserveLamports :=
        Nat.mul_le_mul_right v.reserveLamports (by omega)
      have hpay_le : (burn * v.reserveLamports) / v.supplyAtoms ≤ v.reserveLamports := by
        rw [Nat.div_le_iff_le_mul_add_pred hspos]
        have hcomm : v.supplyAtoms * v.reserveLamports = v.reserveLamports * v.supplyAtoms :=
          Nat.mul_comm _ _
        omega
      omega

theorem mint_capacity_zero_refuses (v : SovereignVault) (delta : Nat)
    (hcap : v.mintCapacity = 0) (hd : delta > 0) :
    vaultMint v delta = none := by
  unfold vaultMint
  simp only [hcap]
  split
  · rfl
  · split
    · rfl
    · omega

theorem mint_capacity_one_boundary (v : SovereignVault) (delta : Nat)
    (hcap : v.mintCapacity = 1) (hs : v.supplyAtoms = 0) (hr : v.reserveLamports < U64_MAX) :
    (vaultMint v 1).isSome = true ∧ (delta ≥ 2 → vaultMint v delta = none) := by
  unfold vaultMint
  constructor
  · have hroom : v.reserveLamports ≤ U64_MAX - 1 := by omega
    simp [hcap, hs, hroom]
  · intro h2
    simp only [hcap, hs]
    have hgt : delta > 1 - 0 := by omega
    simp [hgt]

theorem mint_capacity_u64_max_clamped (v : SovereignVault) (delta : Nat)
    (_hcap : v.mintCapacity = U64_MAX) :
    let (v', minted) := vaultMintClamped v delta
    v'.supplyAtoms ≤ max v.supplyAtoms U64_MAX ∧
    v'.reserveLamports ≤ max v.reserveLamports U64_MAX ∧
    v'.supplyAtoms = v.supplyAtoms + minted ∧
    v'.reserveLamports = v.reserveLamports + minted := by
  unfold vaultMintClamped
  dsimp only
  split <;> split <;> omega

theorem frozen_or_pda_blocks_eoa_override (v : SovereignVault) (signerIsEoa : Bool)
    (h : v.upgradeAuthIsNone = true ∨ v.solWithdrawAuthIsNone = true ∨ v.feeAuthIsPda = true) :
    vaultEoaOverride v signerIsEoa = none := by
  unfold vaultEoaOverride
  rcases h with h1 | h2 | h3
  · simp [h1]
  · simp [h2]
  · simp [h3]

private theorem applyVaultOp_preserves (st : VaultTraceState) (op : VaultOp)
    (hcap : st.vault.supplyAtoms ≤ st.vault.mintCapacity)
    (hcons : st.vault.reserveLamports + st.totalPaidOut = st.totalDeposited) :
    let st' := applyVaultOp st op
    st'.vault.supplyAtoms ≤ st'.vault.mintCapacity ∧
    st'.vault.reserveLamports + st'.totalPaidOut = st'.totalDeposited ∧
    st'.vault.upgradeAuthIsNone = st.vault.upgradeAuthIsNone ∧
    st'.vault.solWithdrawAuthIsNone = st.vault.solWithdrawAuthIsNone ∧
    st'.vault.feeAuthIsPda = st.vault.feeAuthIsPda ∧
    st'.vault.mintCapacity = st.vault.mintCapacity := by
  dsimp only [applyVaultOp]
  cases op with
  | mint d =>
    cases hm : vaultMint st.vault d with
    | none =>
      simp only [hm]
      exact ⟨hcap, hcons, trivial, trivial, trivial, trivial⟩
    | some v' =>
      simp only [hm]
      unfold vaultMint at hm
      by_cases h1 : st.vault.supplyAtoms > st.vault.mintCapacity
      · simp [h1] at hm
      · by_cases h2 : d > st.vault.mintCapacity - st.vault.supplyAtoms
        · simp [h1, h2] at hm
        · by_cases h3 : st.vault.reserveLamports > U64_MAX - d
          · simp [h1, h2, h3] at hm
          · simp only [h1, h2, h3, ↓reduceIte, Option.some.injEq] at hm
            subst hm
            dsimp only
            exact ⟨by omega, by omega, rfl, rfl, rfl, rfl⟩
  | redeem b =>
    cases hr : vaultRedeem st.vault b with
    | none =>
      simp only [hr]
      exact ⟨hcap, hcons, trivial, trivial, trivial, trivial⟩
    | some pair =>
      rcases pair with ⟨v', payout⟩
      simp only [hr]
      have hrc := redeem_conservation st.vault v' b payout hr
      have hmeta : v'.upgradeAuthIsNone = st.vault.upgradeAuthIsNone ∧
          v'.solWithdrawAuthIsNone = st.vault.solWithdrawAuthIsNone ∧
          v'.feeAuthIsPda = st.vault.feeAuthIsPda ∧
          v'.mintCapacity = st.vault.mintCapacity := by
        unfold vaultRedeem at hr
        split at hr
        · contradiction
        · split at hr
          · simp only [Option.some.injEq, Prod.mk.injEq] at hr
            rw [← hr.1]; exact ⟨rfl, rfl, rfl, rfl⟩
          · simp only [Option.some.injEq, Prod.mk.injEq] at hr
            rw [← hr.1]; exact ⟨rfl, rfl, rfl, rfl⟩
      exact ⟨by omega, by omega, hmeta.1, hmeta.2.1, hmeta.2.2.1, hmeta.2.2.2⟩

theorem trace_mint_redeem_conservation (st : VaultTraceState) (ops : List VaultOp)
    (hcap : st.vault.supplyAtoms ≤ st.vault.mintCapacity)
    (hcons : st.vault.reserveLamports + st.totalPaidOut = st.totalDeposited) :
    let st' := runVaultTrace st ops
    st'.vault.supplyAtoms ≤ st'.vault.mintCapacity ∧
    st'.vault.reserveLamports + st'.totalPaidOut = st'.totalDeposited ∧
    st'.vault.upgradeAuthIsNone = st.vault.upgradeAuthIsNone ∧
    st'.vault.solWithdrawAuthIsNone = st.vault.solWithdrawAuthIsNone ∧
    st'.vault.feeAuthIsPda = st.vault.feeAuthIsPda ∧
    st'.vault.mintCapacity = st.vault.mintCapacity := by
  induction ops generalizing st with
  | nil => exact ⟨hcap, hcons, rfl, rfl, rfl, rfl⟩
  | cons op rest ih =>
    have hstep := applyVaultOp_preserves st op hcap hcons
    have hrest := ih (applyVaultOp st op) hstep.1 hstep.2.1
    exact ⟨hrest.1, hrest.2.1,
           hrest.2.2.1.trans hstep.2.2.1,
           hrest.2.2.2.1.trans hstep.2.2.2.1,
           hrest.2.2.2.2.1.trans hstep.2.2.2.2.1,
           hrest.2.2.2.2.2.trans hstep.2.2.2.2.2⟩

theorem trace_burn_pol_split_sum (burnShareBps : Nat) (xs : List Nat) :
    (sumFeeSplits burnShareBps xs).1 + (sumFeeSplits burnShareBps xs).2 = natListSum xs := by
  induction xs with
  | nil => rfl
  | cons x rest ih =>
    unfold sumFeeSplits natListSum
    have hx := burn_pol_split_conservation x burnShareBps
    dsimp only at hx ⊢
    omega

theorem trace_slot_ref_never_exceeds_cap (prevSlot prevCount cap : Nat) (ops : List (Nat × Nat)) :
    runSlotTrace prevSlot prevCount cap ops = true := by
  induction ops generalizing prevSlot prevCount with
  | nil => rfl
  | cons hd rest ih =>
    rcases hd with ⟨amt, curSlot⟩
    unfold runSlotTrace
    have hfee := t22_fee_le_amount amt (min cap MAX_FEE_BASIS_POINTS)
    have hcnt : slotDecayCount prevSlot prevCount curSlot ≥ 1 := by
      unfold slotDecayCount; split <;> omega
    have hhead : decide (t22FeeCeil amt (min cap MAX_FEE_BASIS_POINTS) ≤ amt ∧
        slotDecayCount prevSlot prevCount curSlot ≥ 1) = true := by
      simp [hfee, hcnt]
    simp [hhead, ih curSlot (slotDecayCount prevSlot prevCount curSlot)]

theorem trace_adaptive_orca_never_exceeds_cap (baseRate gain maxVolAcc : Nat) (vols : List Nat) :
    runAdaptiveTrace baseRate gain maxVolAcc vols = true := by
  induction vols with
  | nil => rfl
  | cons v rest ih =>
    unfold runAdaptiveTrace
    have hcap := orca_fee_rate_capped baseRate gain v maxVolAcc
    simp [hcap, ih]

end ToroFormal.ExtremesProofs
