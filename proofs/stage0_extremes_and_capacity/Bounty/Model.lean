/-
  Bounty/Model.lean
  Pure Lean 4.36.0 `Std` definitions covering arithmetic extremes,
  Orca AdaptiveFeeTier `0..60_000` / protocol `0..2_500` extremes,
  sovereign-state extremes, and sovereign-state mint-capacity extremes.
-/

namespace ToroFormal.ExtremesModel

def U64_MAX : Nat := 18_446_744_073_709_551_615
def U128_MAX : Nat := 340_282_366_920_938_463_463_374_607_431_768_211_455
def MAX_FEE_BASIS_POINTS : Nat := 10_000
def HARD_T22_CEILING_BPS : Nat := 1_000
def MAX_ORCA_FEE_RATE : Nat := 60_000
def MAX_ORCA_PROTOCOL_FEE_RATE : Nat := 2_500
def MIN_BURN_SHARE_BPS : Nat := 4_000
def MAX_BURN_SHARE_BPS : Nat := 9_000

def t22FeeCeil (amount bps : Nat) : Nat :=
  if bps == 0 || amount == 0 then 0
  else (amount * min bps MAX_FEE_BASIS_POINTS + 9_999) / 10_000

def t22ActiveEpochFee (currentEpoch newerEpoch olderBps newerBps : Nat) : Nat :=
  if currentEpoch ≥ newerEpoch then newerBps else olderBps

def slotDecayCount (prevSlot prevCount currentSlot : Nat) : Nat :=
  if currentSlot != prevSlot then 1 else prevCount + 1

def adaptiveOrcaFeeRate (baseRate variableGain volAcc maxVolAcc : Nat) : Nat :=
  let clampedVol := min volAcc maxVolAcc
  min (baseRate + (clampedVol * variableGain) / 1_000_000) MAX_ORCA_FEE_RATE

def adaptiveOrcaProtoRate (rawProtoRate : Nat) : Nat :=
  min rawProtoRate MAX_ORCA_PROTOCOL_FEE_RATE

def burnPolSplit (collected burnShareBps : Nat) : Nat × Nat :=
  let b := min burnShareBps MAX_BURN_SHARE_BPS
  let burn := (collected * b) / 10_000
  (burn, collected - burn)

structure SovereignVault where
  reserveLamports : Nat
  supplyAtoms : Nat
  mintCapacity : Nat
  upgradeAuthIsNone : Bool
  solWithdrawAuthIsNone : Bool
  feeAuthIsPda : Bool
  deriving DecidableEq, Repr

def vaultMint (v : SovereignVault) (delta : Nat) : Option SovereignVault :=
  if v.supplyAtoms > v.mintCapacity then none
  else if delta > v.mintCapacity - v.supplyAtoms then none
  else if v.reserveLamports > U64_MAX - delta then none
  else some { v with
    reserveLamports := v.reserveLamports + delta
    supplyAtoms := v.supplyAtoms + delta }

def vaultMintClamped (v : SovereignVault) (delta : Nat) : SovereignVault × Nat :=
  let headroom := if v.mintCapacity ≥ v.supplyAtoms then v.mintCapacity - v.supplyAtoms else 0
  let roomU64 := if U64_MAX ≥ v.reserveLamports then U64_MAX - v.reserveLamports else 0
  let minted := min delta (min headroom roomU64)
  ({ v with
    reserveLamports := v.reserveLamports + minted
    supplyAtoms := v.supplyAtoms + minted }, minted)

def vaultRedeem (v : SovereignVault) (burnAtoms : Nat) : Option (SovereignVault × Nat) :=
  if burnAtoms > v.supplyAtoms then none
  else if v.supplyAtoms == 0 then some (v, 0)
  else
    let payout := (burnAtoms * v.reserveLamports) / v.supplyAtoms
    some ({ v with
      reserveLamports := v.reserveLamports - payout
      supplyAtoms := v.supplyAtoms - burnAtoms }, payout)

def vaultEoaOverride (v : SovereignVault) (signerIsEoa : Bool) : Option SovereignVault :=
  if v.upgradeAuthIsNone || v.solWithdrawAuthIsNone || v.feeAuthIsPda || signerIsEoa then none
  else some v

inductive VaultOp where
  | mint (delta : Nat)
  | redeem (burnAtoms : Nat)
  deriving DecidableEq, Repr

structure VaultTraceState where
  vault : SovereignVault
  totalDeposited : Nat
  totalPaidOut : Nat
  deriving DecidableEq, Repr

def applyVaultOp (st : VaultTraceState) : VaultOp → VaultTraceState
  | .mint d =>
    match vaultMint st.vault d with
    | none => st
    | some v' => { vault := v', totalDeposited := st.totalDeposited + d, totalPaidOut := st.totalPaidOut }
  | .redeem b =>
    match vaultRedeem st.vault b with
    | none => st
    | some (v', payout) => { vault := v', totalDeposited := st.totalDeposited, totalPaidOut := st.totalPaidOut + payout }

def runVaultTrace (st : VaultTraceState) : List VaultOp → VaultTraceState
  | [] => st
  | op :: ops => runVaultTrace (applyVaultOp st op) ops

def sumFeeSplits (burnShareBps : Nat) : List Nat → Nat × Nat
  | [] => (0, 0)
  | x :: xs =>
    let (b, p) := burnPolSplit x burnShareBps
    let (bs, ps) := sumFeeSplits burnShareBps xs
    (b + bs, p + ps)

def natListSum : List Nat → Nat
  | [] => 0
  | x :: xs => x + natListSum xs

def runSlotTrace (prevSlot prevCount cap : Nat) : List (Nat × Nat) → Bool
  | [] => true
  | (amt, curSlot) :: rest =>
    let nextCount := slotDecayCount prevSlot prevCount curSlot
    let fee := t22FeeCeil amt (min cap MAX_FEE_BASIS_POINTS)
    decide (fee ≤ amt ∧ nextCount ≥ 1) && runSlotTrace curSlot nextCount cap rest

def runAdaptiveTrace (baseRate gain maxVolAcc : Nat) : List Nat → Bool
  | [] => true
  | vol :: rest =>
    decide (adaptiveOrcaFeeRate baseRate gain vol maxVolAcc ≤ MAX_ORCA_FEE_RATE) &&
    runAdaptiveTrace baseRate gain maxVolAcc rest

end ToroFormal.ExtremesModel
