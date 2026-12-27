/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 0
  SlotReferenceFee real-time ratchet/decay, FeeLever hard ceilings, and Orca PDA config (20 unique theorems).
  Model proof only: does not claim Rust or sBPF bytecode equivalence.
-/
import Bounty.Model

open ToroFormal.SlotRefLeverModel

namespace Bounty

def Target : Prop :=
  (∀ c : SlotRefConfig, c.valid = true →
    c.floorBps ≤ c.capBps ∧ c.capBps ≤ MAX_FEE_BASIS_POINTS ∧
    c.slowFloorBps ≤ c.slowCapBps ∧ c.slowCapBps ≤ MAX_FEE_BASIS_POINTS) ∧
  (∀ floor cap free n : Nat, scheduleBps floor cap free n ≤ min cap MAX_FEE_BASIS_POINTS) ∧
  (∀ floor cap free n : Nat, n ≤ free → scheduleBps floor cap free n = 0) ∧
  (∀ floor cap free n1 n2 : Nat, n1 ≤ n2 →
    scheduleBps floor cap free n1 ≤ scheduleBps floor cap free n2) ∧
  (∀ (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome),
    cfg.slot ≠ curSlot →
    src.slot ≠ curSlot →
    dst.slot ≠ curSlot →
    cfg.enabled = true →
    amt ≥ cfg.minReferenceAmount →
    amt > 0 →
    evaluateAndRecord cfg src dst amt curSlot = some out →
    out.config.slot = curSlot ∧ out.config.count = 1 ∧
    out.ownSlotOrd = 1 ∧ out.fastBps = 0) ∧
  (∀ (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome),
    let win := cfg.windowForSlot curSlot
    src.window ≠ win →
    dst.window ≠ win →
    cfg.enabled = true →
    amt > 0 →
    cfg.slowFreeRefs ≥ 1 →
    evaluateAndRecord cfg src dst amt curSlot = some out →
    out.windowM = 1 ∧ out.slowBps = 0) ∧
  (∀ amt bps fee : Nat, calculateFeeAt amt bps = some fee → fee ≤ amt) ∧
  (∀ amt bps fee : Nat,
    bps > 0 → amt > 0 → calculateFeeAt amt bps = some fee →
    fee * 10_000 ≥ amt * bps ∧ (fee - 1) * 10_000 < amt * bps) ∧
  (∀ (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome),
    cfg.enabled = true → amt > 0 → amt < cfg.minReferenceAmount →
    evaluateAndRecord cfg src dst amt curSlot = some out →
    out.countsGlobally = false ∧
    out.config.slot = cfg.slot ∧ out.config.count = cfg.count ∧
    out.dest = dst ∧ out.fastBps = 0) ∧
  (∀ (cfg : SlotRefConfig) (src dst : ActorRefState) (amt curSlot : Nat) (out : EvalOutcome),
    cfg.enabled = true → amt ≥ cfg.minReferenceAmount → amt > 0 →
    evaluateAndRecord cfg src dst amt curSlot = some out →
    out.ownSlotOrd ≤ (src.refSlot curSlot).2 ∧
    out.ownSlotOrd ≤ (dst.refSlot curSlot).2 ∧
    out.windowM ≤ (src.refWindow (cfg.windowForSlot curSlot)).2 ∧
    out.windowM ≤ (dst.refWindow (cfg.windowForSlot curSlot)).2) ∧
  (∀ p : AggroPreset,
    (SlotRefConfig.fromPreset p).valid = true ∧
    (SlotRefConfig.fromPreset p).freeRefs = 2 ∧
    (SlotRefConfig.fromPreset p).slowFreeRefs = 16) ∧
  (let c := SlotRefConfig.fromPreset .MostAggro
   scheduleBps c.floorBps c.capBps c.freeRefs 1 = 0 ∧
   scheduleBps c.floorBps c.capBps c.freeRefs 2 = 0 ∧
   scheduleBps c.floorBps c.capBps c.freeRefs 3 = 135) ∧
  (∀ (l l' : FeeLeverState) (newMax : Nat),
    l.wf = true → applyCeilingTighten l newMax = some l' →
    l'.maxBps ≤ l.maxBps ∧ l'.maxBps ≤ MAX_FEE_BASIS_POINTS ∧ l'.wf = true) ∧
  (∀ (l : FeeLeverState) (signerIsCreator : Bool) (nextBps : Nat),
    l.creatorIsZero = true →
    applyCreatorSet l signerIsCreator nextBps = none ∧
    applyCeilingTighten l nextBps = none) ∧
  (∀ (l : FeeLeverState) (rawTarget : Nat),
    l.wf = true →
    let l' := applyAutoTwapStep l rawTarget
    l'.wf = true ∧
    l'.currentBps ≤ l.currentBps + l.maxStepBps ∧
    l.currentBps ≤ l'.currentBps + l.maxStepBps) ∧
  (∀ amt : Nat, directDepositNet amt = amt) ∧
  (∀ collected burnShareBps : Nat,
    MIN_BURN_SHARE_BPS ≤ burnShareBps → burnShareBps ≤ MAX_BURN_SHARE_BPS →
    let (burn, pol) := orcaProtocolFeeSplit collected burnShareBps
    burn + pol = collected ∧ burn ≤ collected ∧ pol ≤ collected) ∧
  (∀ (s : OrcaConfigPdaState) (rawTarget : Nat),
    s.wf = true →
    let p' := applyAutoTwapStep s.poolFeeLever rawTarget
    p'.wf = true ∧ p'.currentBps ≤ MAX_WHIRLPOOL_FEE_RATE ∧
    p'.currentBps ≤ s.poolFeeLever.currentBps + s.poolFeeLever.maxStepBps ∧
    s.poolFeeLever.currentBps ≤ p'.currentBps + s.poolFeeLever.maxStepBps) ∧
  (∀ (s : OrcaConfigPdaState) (rawTarget : Nat),
    s.wf = true →
    let pr' := applyAutoTwapStep s.protoFeeLever rawTarget
    pr'.wf = true ∧ pr'.currentBps ≤ s.protoHardCap ∧
    pr'.currentBps ≤ s.protoFeeLever.currentBps + s.protoFeeLever.maxStepBps ∧
    s.protoFeeLever.currentBps ≤ pr'.currentBps + s.protoFeeLever.maxStepBps) ∧
  (∀ (s : OrcaConfigPdaState) (signerIsEoa : Bool) (nextRate : Nat),
    s.feeAuthIsPda = true → s.collectAuthIsPda = true →
    manualEoaSetPoolFee s signerIsEoa nextRate = none ∧
    manualEoaCollectRedirect s signerIsEoa = none)

end Bounty
