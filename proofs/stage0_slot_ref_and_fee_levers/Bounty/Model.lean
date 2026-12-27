/-
  Bounty/Model.lean
  Pure definitions (no theorem proofs) faithfully modeling `toro-common`'s
  PR #1508 `SlotReferenceFee` real-time slot ratchet/decay, `AggroPreset`
  hard ceilings, renounced zero-EOA-override `FeeLever` rules, and `0%`
  default direct deposit fee.
  Zero external dependencies (Std only), zero sorry, zero custom axioms.
-/

namespace ToroFormal.SlotRefLeverModel

def MAX_FEE_BASIS_POINTS : Nat := 10_000
def FAST_OWN_MIN : Nat := 3
def DEFAULT_SLOW_WINDOW_SLOTS : Nat := 1_512_000
def DEFAULT_SLOW_FREE_REFERENCES : Nat := 16
def DEFAULT_DIRECT_DEPOSIT_FEE_BPS : Nat := 0

def scheduleBps (floor cap free n : Nat) : Nat :=
  if n ≤ free then 0
  else
    let raw := floor * n * n
    let hardCap := min cap MAX_FEE_BASIS_POINTS
    min raw hardCap

def calculateFeeAt (preFeeAmount bps : Nat) : Option Nat :=
  if bps == 0 || preFeeAmount == 0 then some 0
  else if bps > MAX_FEE_BASIS_POINTS then none
  else some ((preFeeAmount * bps + 9_999) / 10_000)

inductive AggroPreset where
  | Chill
  | Balanced
  | MostAggro
  deriving DecidableEq, Repr

structure SlotRefConfig where
  slowWindowSlots : Nat
  minReferenceAmount : Nat
  slot : Nat
  count : Nat
  totalFeeCollected : Nat
  floorBps : Nat
  capBps : Nat
  freeRefs : Nat
  slowFloorBps : Nat
  slowCapBps : Nat
  slowFreeRefs : Nat
  enabled : Bool
  deriving DecidableEq, Repr

def SlotRefConfig.fromPreset (p : AggroPreset) : SlotRefConfig :=
  let (ff, fc, sf, sc) := match p with
    | .Chill => (2, 500, 1, 200)
    | .Balanced => (5, 1_000, 2, 500)
    | .MostAggro => (15, 2_500, 5, 1_000)
  { slowWindowSlots := DEFAULT_SLOW_WINDOW_SLOTS
    minReferenceAmount := 1_000
    slot := 0
    count := 0
    totalFeeCollected := 0
    floorBps := ff
    capBps := fc
    freeRefs := 2
    slowFloorBps := sf
    slowCapBps := sc
    slowFreeRefs := DEFAULT_SLOW_FREE_REFERENCES
    enabled := true }

def SlotRefConfig.valid (c : SlotRefConfig) : Bool :=
  decide (c.capBps ≤ MAX_FEE_BASIS_POINTS) &&
  decide (c.floorBps ≤ c.capBps) &&
  decide (c.slowCapBps ≤ MAX_FEE_BASIS_POINTS) &&
  decide (c.slowFloorBps ≤ c.slowCapBps)

def SlotRefConfig.windowForSlot (c : SlotRefConfig) (currentSlot : Nat) : Nat :=
  currentSlot / (max c.slowWindowSlots 1)

def SlotRefConfig.refGlobal (c : SlotRefConfig) (currentSlot : Nat) : SlotRefConfig × Nat :=
  if c.slot ≠ currentSlot then
    ({ c with slot := currentSlot, count := 1 }, 1)
  else
    let next := c.count + 1
    ({ c with count := next }, next)

structure ActorRefState where
  withheldAmount : Nat
  window : Nat
  windowCount : Nat
  slot : Nat
  slotCount : Nat
  deriving DecidableEq, Repr

def ActorRefState.refSlot (a : ActorRefState) (currentSlot : Nat) : ActorRefState × Nat :=
  if a.slot ≠ currentSlot then
    ({ a with slot := currentSlot, slotCount := 1 }, 1)
  else
    let next := a.slotCount + 1
    ({ a with slotCount := next }, next)

def ActorRefState.refWindow (a : ActorRefState) (win : Nat) : ActorRefState × Nat :=
  if a.window ≠ win then
    ({ a with window := win, windowCount := 1 }, 1)
  else
    let next := a.windowCount + 1
    ({ a with windowCount := next }, next)

def ActorRefState.nextInWindow (a : ActorRefState) (win : Nat) : Nat :=
  if a.window ≠ win then 1 else a.windowCount + 1

structure EvalOutcome where
  config : SlotRefConfig
  source : ActorRefState
  dest : ActorRefState
  countsGlobally : Bool
  globalN : Nat
  ownSlotOrd : Nat
  windowM : Nat
  fastBps : Nat
  slowBps : Nat
  effectiveBps : Nat
  feeAmount : Nat
  deriving DecidableEq, Repr

def evaluateAndRecord (cfg : SlotRefConfig) (src dst : ActorRefState)
    (preFeeAmount currentSlot : Nat) : Option EvalOutcome :=
  if !cfg.enabled || preFeeAmount == 0 then
    some { config := cfg, source := src, dest := dst, countsGlobally := false,
           globalN := 0, ownSlotOrd := 0, windowM := 0,
           fastBps := 0, slowBps := 0, effectiveBps := 0, feeAmount := 0 }
  else if !cfg.valid then none
  else
    let win := cfg.windowForSlot currentSlot
    let (cfg1, src1, dst1, counts, n, own, m) :=
      if preFeeAmount ≥ cfg.minReferenceAmount then
        let (c', gn) := cfg.refGlobal currentSlot
        let (s1, ss) := src.refSlot currentSlot
        let (d1, ds) := dst.refSlot currentSlot
        let (s2, sw) := s1.refWindow win
        let (d2, dw) := d1.refWindow win
        (c', s2, d2, true, gn, min ss ds, min sw dw)
      else
        let (s2, sw) := src.refWindow win
        let dwPeek := dst.nextInWindow win
        (cfg, s2, dst, false, 0, 0, min sw dwPeek)
    let fast := if own ≥ FAST_OWN_MIN then scheduleBps cfg1.floorBps cfg1.capBps cfg1.freeRefs n else 0
    let slow := scheduleBps cfg1.slowFloorBps cfg1.slowCapBps cfg1.slowFreeRefs m
    let eff := max fast slow
    match calculateFeeAt preFeeAmount eff with
    | none => none
    | some fee =>
      let cfg2 := { cfg1 with totalFeeCollected := cfg1.totalFeeCollected + fee }
      let src2 := { src1 with withheldAmount := src1.withheldAmount + fee }
      some { config := cfg2, source := src2, dest := dst1, countsGlobally := counts,
             globalN := n, ownSlotOrd := own, windowM := m,
             fastBps := fast, slowBps := slow, effectiveBps := eff, feeAmount := fee }

structure FeeLeverState where
  minBps : Nat
  maxBps : Nat
  currentBps : Nat
  maxStepBps : Nat
  creatorIsZero : Bool
  deriving DecidableEq, Repr

def FeeLeverState.wf (l : FeeLeverState) : Bool :=
  decide (l.minBps ≤ l.currentBps) &&
  decide (l.currentBps ≤ l.maxBps) &&
  decide (l.maxBps ≤ MAX_FEE_BASIS_POINTS)

def applyCeilingTighten (l : FeeLeverState) (newMax : Nat) : Option FeeLeverState :=
  if l.creatorIsZero then none
  else if newMax > l.maxBps || newMax < l.minBps then none
  else some { l with maxBps := newMax, currentBps := min l.currentBps newMax }

def applyCreatorSet (l : FeeLeverState) (signerIsCreator : Bool) (nextBps : Nat) :
    Option FeeLeverState :=
  if l.creatorIsZero || !signerIsCreator then none
  else if nextBps < l.minBps || nextBps > l.maxBps then none
  else if nextBps > l.currentBps + l.maxStepBps || l.currentBps > nextBps + l.maxStepBps then none
  else some { l with currentBps := nextBps }

def clampToRange (x lo hi : Nat) : Nat :=
  min (max x lo) hi

def applyAutoTwapStep (l : FeeLeverState) (rawTarget : Nat) : FeeLeverState :=
  let clampedTarget := clampToRange rawTarget l.minBps l.maxBps
  let stepped :=
    if clampedTarget > l.currentBps then
      min clampedTarget (l.currentBps + l.maxStepBps)
    else
      max clampedTarget (l.currentBps - l.maxStepBps)
  { l with currentBps := clampToRange stepped l.minBps l.maxBps }

def directDepositNet (amt : Nat) : Nat :=
  let fee := (amt * DEFAULT_DIRECT_DEPOSIT_FEE_BPS + 9_999) / 10_000
  amt - fee

def MAX_WHIRLPOOL_FEE_RATE : Nat := 60_000
def MIN_BURN_SHARE_BPS : Nat := 4_000
def MAX_BURN_SHARE_BPS : Nat := 9_000

def orcaProtocolFeeSplit (collected burnShareBps : Nat) : Nat × Nat :=
  let burn := (collected * burnShareBps) / 10_000
  (burn, collected - burn)

structure OrcaConfigPdaState where
  poolFeeLever : FeeLeverState
  protoFeeLever : FeeLeverState
  protoHardCap : Nat
  feeAuthIsPda : Bool
  collectAuthIsPda : Bool
  deriving DecidableEq, Repr

def OrcaConfigPdaState.wf (s : OrcaConfigPdaState) : Bool :=
  s.poolFeeLever.wf &&
  decide (s.poolFeeLever.maxBps ≤ MAX_WHIRLPOOL_FEE_RATE) &&
  s.protoFeeLever.wf &&
  decide (s.protoFeeLever.maxBps ≤ s.protoHardCap)

def manualEoaSetPoolFee (s : OrcaConfigPdaState) (signerIsEoa : Bool) (nextRate : Nat) :
    Option OrcaConfigPdaState :=
  if s.feeAuthIsPda || signerIsEoa then none
  else some { s with poolFeeLever := { s.poolFeeLever with currentBps := nextRate } }

def manualEoaCollectRedirect (s : OrcaConfigPdaState) (signerIsEoa : Bool) : Option Bool :=
  if s.collectAuthIsPda || signerIsEoa then none
  else some true

end ToroFormal.SlotRefLeverModel
