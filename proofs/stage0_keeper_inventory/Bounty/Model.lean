/-
  Bounty/Model.lean
  Pure definitions (no theorem proofs) for Stage 0 Keeper Inventory policy.
  Zero external dependencies (Std only), zero sorry, zero custom axioms.
-/

namespace ToroFormal.KeeperInventoryModel

def REPLENISH_KEEP_WALLET_TORO_ATOMS : Nat := 10_000_000
def REPLENISH_MIN_STEP_TORO_ATOMS : Nat := 10_000_000
def REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS : Nat := 120_000_000
def REPLENISH_EMERGENCY_ASK_MIN_TORO_ATOMS : Nat := 40_000_000
def REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM : Nat := 30_000_000
def ANTI_PINGPONG_CROSS_COOLDOWN_MS : Nat := 120_000

def PROD_COMPACT_ASK_MIN_NATIVE_LAM : Nat := 400_000_000
def PROD_COMPACT_ASK_MIN_TORO_ATOMS : Nat := 120_000_000
def PROD_SOL_REPLENISH_TARGET_LAM : Nat := 650_000_000
def PROD_SOL_DEPLOY_FLOOR_LAM : Nat := 250_000_000
def PROD_MIN_WAVE_SOL_BID_LAM : Nat := 10_000_000

structure SolReplenishInput where
  solIsA : Bool
  epochFreshForWithdraw : Bool
  nowMs : Nat
  lastSolReplenishMs : Nat
  solReplenishCooldownMs : Nat
  nativeNowLam : Nat
  lpSolLam : Nat
  lpToroAtoms : Nat
  walletToroAtoms : Nat
  estMuletaSolAvailLam : Nat
  minWaveSolBidLam : Nat
  solReplenishTargetLam : Nat
  compactAskMinNativeLam : Nat
  maxResTokens : Nat
  totalLamports : Nat
  poolTokenSupply : Nat
  deriving Repr

structure SolReplenishDecision where
  eligible : Bool
  compactEmergency : Bool
  walletOnlyRelief : Bool
  targetSolLam : Nat
  minToroForReplenish : Nat
  minAskToro : Nat
  keepWalletToro : Nat
  walletExcessToro : Nat
  needToroTotal : Nat
  needFromLp : Nat
  maxFromLp : Nat
  wantFromLp : Nat
  deriving Repr

def isCriticallyStarved (inp : SolReplenishInput) : Bool :=
  decide (inp.estMuletaSolAvailLam < inp.minWaveSolBidLam * 3)

def isModeratelyTight (inp : SolReplenishInput) : Bool :=
  decide (inp.estMuletaSolAvailLam < inp.minWaveSolBidLam * 6)

def isSolInventoryTight (inp : SolReplenishInput) : Bool :=
  decide (inp.estMuletaSolAvailLam < 220_000_000) ||
  (decide (inp.nativeNowLam < 450_000_000) && decide (inp.lpSolLam < 150_000_000))

def isCompactEmergency (inp : SolReplenishInput) : Bool :=
  isCriticallyStarved inp &&
  decide (inp.nativeNowLam < 300_000_000) &&
  decide (inp.lpToroAtoms < 140_000_000)

def computeEmergencyTargetCap (inp : SolReplenishInput) : Nat :=
  if inp.compactAskMinNativeLam > REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM then
    inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM
  else
    inp.solReplenishTargetLam

def computeTargetSolLam (inp : SolReplenishInput) : Nat :=
  let cap := computeEmergencyTargetCap inp
  if isCompactEmergency inp && decide (cap < inp.solReplenishTargetLam) then
    cap
  else
    inp.solReplenishTargetLam

def computeMinAskToro (inp : SolReplenishInput) : Nat :=
  let pct35Ask := (inp.lpToroAtoms * 35) / 100
  if inp.lpToroAtoms ≥ 700_000_000 then 500_000_000
  else if inp.lpToroAtoms ≥ 300_000_000 then max pct35Ask REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS
  else if isCompactEmergency inp then REPLENISH_EMERGENCY_ASK_MIN_TORO_ATOMS
  else REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS

def computeMinToroForReplenish (inp : SolReplenishInput) : Nat :=
  if isCompactEmergency inp then 55_000_000
  else if isCriticallyStarved inp then 135_000_000
  else if isModeratelyTight inp then 150_000_000
  else 250_000_000

def computeWalletExcessToro (inp : SolReplenishInput) : Nat :=
  inp.walletToroAtoms - REPLENISH_KEEP_WALLET_TORO_ATOMS

def isWalletOnlyRelief (inp : SolReplenishInput) : Bool :=
  isCriticallyStarved inp &&
  decide (computeWalletExcessToro inp ≥ REPLENISH_MIN_STEP_TORO_ATOMS) &&
  decide (inp.lpToroAtoms + inp.walletToroAtoms ≥ 50_000_000)

def computeSolReplenishPolicy (inp : SolReplenishInput) : SolReplenishDecision :=
  let availToroInventory := inp.lpToroAtoms + inp.walletToroAtoms
  let keepWalletToro := REPLENISH_KEEP_WALLET_TORO_ATOMS
  let walletExcessToro := computeWalletExcessToro inp
  let compactEmergency := isCompactEmergency inp
  let walletOnlyRelief := isWalletOnlyRelief inp
  let targetSolLam := computeTargetSolLam inp
  let minAskToro := computeMinAskToro inp
  let minToroForReplenish := computeMinToroForReplenish inp
  let baseFail : SolReplenishDecision :=
    { eligible := false
      compactEmergency := compactEmergency
      walletOnlyRelief := walletOnlyRelief
      targetSolLam := targetSolLam
      minToroForReplenish := minToroForReplenish
      minAskToro := minAskToro
      keepWalletToro := keepWalletToro
      walletExcessToro := walletExcessToro
      needToroTotal := 0
      needFromLp := 0
      maxFromLp := 0
      wantFromLp := 0 }
  if !inp.solIsA then baseFail
  else if !inp.epochFreshForWithdraw then baseFail
  else if inp.nowMs - inp.lastSolReplenishMs < inp.solReplenishCooldownMs then baseFail
  else if inp.nativeNowLam + 50_000_000 ≥ targetSolLam then baseFail
  else if !isSolInventoryTight inp then baseFail
  else if availToroInventory < minToroForReplenish && !walletOnlyRelief then baseFail
  else if inp.maxResTokens < REPLENISH_MIN_STEP_TORO_ATOMS then baseFail
  else if inp.totalLamports == 0 || inp.poolTokenSupply == 0 then baseFail
  else
    let needSolLam := targetSolLam - inp.nativeNowLam
    let needToroTotal := (needSolLam * inp.poolTokenSupply) / inp.totalLamports + 2_000_000
    let needFromLp := needToroTotal - walletExcessToro
    let maxFromLp := inp.lpToroAtoms - minAskToro
    let wantFromLp := min needFromLp maxFromLp
    let canRunWalletOnly :=
      (decide (needFromLp == 0) || decide (wantFromLp < REPLENISH_MIN_STEP_TORO_ATOMS)) &&
      decide (walletExcessToro ≥ REPLENISH_MIN_STEP_TORO_ATOMS)
    let canRunLpAndWallet := decide (wantFromLp ≥ REPLENISH_MIN_STEP_TORO_ATOMS)
    { eligible := canRunWalletOnly || canRunLpAndWallet
      compactEmergency := compactEmergency
      walletOnlyRelief := walletOnlyRelief
      targetSolLam := targetSolLam
      minToroForReplenish := minToroForReplenish
      minAskToro := minAskToro
      keepWalletToro := keepWalletToro
      walletExcessToro := walletExcessToro
      needToroTotal := needToroTotal
      needFromLp := needFromLp
      maxFromLp := maxFromLp
      wantFromLp := wantFromLp }

structure CompactAskRestockInput where
  solIsA : Bool
  epochFreshForWithdraw : Bool
  nowMs : Nat
  lastCompactAskRestockMs : Nat
  lastSolReplenishMs : Nat
  compactAskCooldownMs : Nat
  crossCooldownMs : Nat := ANTI_PINGPONG_CROSS_COOLDOWN_MS
  nativeNowLam : Nat
  compactAskMinNativeLam : Nat
  availToroInventoryAtoms : Nat
  compactAskMinToroAtoms : Nat
  totalLamports : Nat
  poolTokenSupply : Nat
  deriving Repr

def shouldRunCompactAskRestock (inp : CompactAskRestockInput) : Bool :=
  if !inp.solIsA then false
  else if !inp.epochFreshForWithdraw then false
  else if inp.nowMs - inp.lastCompactAskRestockMs < inp.compactAskCooldownMs then false
  else if inp.nowMs - inp.lastSolReplenishMs < inp.crossCooldownMs then false
  else if inp.nativeNowLam < inp.compactAskMinNativeLam then false
  else if inp.availToroInventoryAtoms ≥ inp.compactAskMinToroAtoms then false
  else if inp.totalLamports == 0 || inp.poolTokenSupply == 0 then false
  else true

def keeperEstMuletaSolAvail (nativeNowLam lpSolLam wsolLam resLam : Nat) : Nat :=
  let freeSol := if nativeNowLam > resLam + 2_000_000 then nativeNowLam - resLam - 2_000_000 else 0
  ((lpSolLam + wsolLam + freeSol) * 995) / 1000

end ToroFormal.KeeperInventoryModel
