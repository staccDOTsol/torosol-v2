/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 0
  Arithmetic, Orca Dynamic-Fee, Sovereign-State, and Mint-Capacity Extremes
  (24 unique pure-Std theorems, incl. 4 inductive multi-step traces).
  Model proof only: does not claim Rust or sBPF bytecode equivalence.
-/
import Bounty.Model

open ToroFormal.ExtremesModel

namespace Bounty

def Target : Prop :=
  (t22FeeCeil 0 0 = 0 ∧ t22FeeCeil 0 MAX_FEE_BASIS_POINTS = 0 ∧
    t22FeeCeil 1 0 = 0 ∧ t22FeeCeil 1 1 = 1 ∧
    t22FeeCeil 1 HARD_T22_CEILING_BPS = 1 ∧
    t22FeeCeil 1 MAX_FEE_BASIS_POINTS = 1) ∧
  (t22FeeCeil U64_MAX 0 = 0 ∧
    t22FeeCeil U64_MAX MAX_FEE_BASIS_POINTS = U64_MAX ∧
    t22FeeCeil U128_MAX 0 = 0 ∧
    t22FeeCeil U128_MAX MAX_FEE_BASIS_POINTS = U128_MAX) ∧
  (∀ amt bps : Nat, t22FeeCeil amt bps ≤ amt) ∧
  (∀ amt bps : Nat, bps ≤ HARD_T22_CEILING_BPS → 10 * t22FeeCeil amt bps ≤ amt + 9) ∧
  (∀ cur newer olderBps newerBps : Nat,
    (cur < newer → t22ActiveEpochFee cur newer olderBps newerBps = olderBps) ∧
    (cur = newer → t22ActiveEpochFee cur newer olderBps newerBps = newerBps) ∧
    (cur > newer → t22ActiveEpochFee cur newer olderBps newerBps = newerBps)) ∧
  (slotDecayCount 0 0 0 = 1 ∧
    slotDecayCount 0 100 0 = 101 ∧
    slotDecayCount 0 U64_MAX 1 = 1 ∧
    slotDecayCount 100 U64_MAX U64_MAX = 1 ∧
    slotDecayCount U64_MAX U64_MAX 0 = 1) ∧
  (∀ baseRate variableGain volAcc maxVolAcc : Nat,
    adaptiveOrcaFeeRate baseRate variableGain volAcc maxVolAcc ≤ MAX_ORCA_FEE_RATE) ∧
  (adaptiveOrcaFeeRate 0 0 0 0 = 0 ∧
    adaptiveOrcaFeeRate 0 0 U64_MAX U64_MAX = 0 ∧
    adaptiveOrcaFeeRate 0 1_000_000 U64_MAX 60_000 = MAX_ORCA_FEE_RATE ∧
    adaptiveOrcaFeeRate MAX_ORCA_FEE_RATE 1_000_000 U64_MAX U64_MAX = MAX_ORCA_FEE_RATE) ∧
  (∀ rawProto : Nat, adaptiveOrcaProtoRate rawProto ≤ MAX_ORCA_PROTOCOL_FEE_RATE) ∧
  (adaptiveOrcaProtoRate 0 = 0 ∧
    adaptiveOrcaProtoRate MAX_ORCA_PROTOCOL_FEE_RATE = MAX_ORCA_PROTOCOL_FEE_RATE ∧
    adaptiveOrcaProtoRate U64_MAX = MAX_ORCA_PROTOCOL_FEE_RATE) ∧
  (∀ collected bps : Nat,
    let (burn, pol) := burnPolSplit collected bps
    burn + pol = collected ∧ burn ≤ collected ∧ pol ≤ collected) ∧
  (burnPolSplit 0 6_000 = (0, 0) ∧
    burnPolSplit 1 6_000 = (0, 1) ∧
    (burnPolSplit U64_MAX 6_000).1 + (burnPolSplit U64_MAX 6_000).2 = U64_MAX ∧
    (burnPolSplit U64_MAX 9_000).1 + (burnPolSplit U64_MAX 9_000).2 = U64_MAX) ∧
  (∀ v : SovereignVault,
    v.reserveLamports = 0 → v.supplyAtoms = 0 →
    vaultRedeem v 0 = some (v, 0) ∧ vaultRedeem v 1 = none) ∧
  (∀ v : SovereignVault,
    v.reserveLamports = 1 → v.supplyAtoms = 1 →
    vaultRedeem v 1 = some ({ v with reserveLamports := 0, supplyAtoms := 0 }, 1)) ∧
  (∀ v : SovereignVault,
    v.supplyAtoms > 0 →
    vaultRedeem v v.supplyAtoms =
      some ({ v with reserveLamports := 0, supplyAtoms := 0 }, v.reserveLamports)) ∧
  (∀ (v v' : SovereignVault) (burn payout : Nat),
    vaultRedeem v burn = some (v', payout) →
    v'.reserveLamports + payout = v.reserveLamports ∧
    v'.supplyAtoms + burn = v.supplyAtoms) ∧
  (∀ (v : SovereignVault) (delta : Nat),
    v.mintCapacity = 0 → delta > 0 → vaultMint v delta = none) ∧
  (∀ (v : SovereignVault) (delta : Nat),
    v.mintCapacity = 1 → v.supplyAtoms = 0 → v.reserveLamports < U64_MAX →
    (vaultMint v 1).isSome = true ∧ (delta ≥ 2 → vaultMint v delta = none)) ∧
  (∀ (v : SovereignVault) (delta : Nat),
    v.mintCapacity = U64_MAX →
    let (v', minted) := vaultMintClamped v delta
    v'.supplyAtoms ≤ max v.supplyAtoms U64_MAX ∧
    v'.reserveLamports ≤ max v.reserveLamports U64_MAX ∧
    v'.supplyAtoms = v.supplyAtoms + minted ∧
    v'.reserveLamports = v.reserveLamports + minted) ∧
  (∀ (v : SovereignVault) (signerIsEoa : Bool),
    (v.upgradeAuthIsNone = true ∨ v.solWithdrawAuthIsNone = true ∨ v.feeAuthIsPda = true) →
    vaultEoaOverride v signerIsEoa = none) ∧
  (∀ (st : VaultTraceState) (ops : List VaultOp),
    st.vault.supplyAtoms ≤ st.vault.mintCapacity →
    st.vault.reserveLamports + st.totalPaidOut = st.totalDeposited →
    let st' := runVaultTrace st ops
    st'.vault.supplyAtoms ≤ st'.vault.mintCapacity ∧
    st'.vault.reserveLamports + st'.totalPaidOut = st'.totalDeposited ∧
    st'.vault.upgradeAuthIsNone = st.vault.upgradeAuthIsNone ∧
    st'.vault.solWithdrawAuthIsNone = st.vault.solWithdrawAuthIsNone ∧
    st'.vault.feeAuthIsPda = st.vault.feeAuthIsPda ∧
    st'.vault.mintCapacity = st.vault.mintCapacity) ∧
  (∀ (burnShareBps : Nat) (xs : List Nat),
    (sumFeeSplits burnShareBps xs).1 + (sumFeeSplits burnShareBps xs).2 = natListSum xs) ∧
  (∀ (prevSlot prevCount cap : Nat) (ops : List (Nat × Nat)),
    runSlotTrace prevSlot prevCount cap ops = true) ∧
  (∀ (baseRate gain maxVolAcc : Nat) (vols : List Nat),
    runAdaptiveTrace baseRate gain maxVolAcc vols = true)

end Bounty
