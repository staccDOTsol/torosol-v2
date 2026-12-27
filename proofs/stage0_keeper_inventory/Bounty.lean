/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 0
  Keeper Inventory anti-deadlock and zero-ping-pong proofs (22 unique theorems).
  Model proof only: does not claim Rust or sBPF bytecode equivalence.
-/
import Bounty.Model

open ToroFormal.KeeperInventoryModel

namespace Bounty

def Target : Prop :=
  (∀ inp : SolReplenishInput,
    (computeSolReplenishPolicy inp).compactEmergency = isCompactEmergency inp) ∧
  (∀ inp : SolReplenishInput,
    (computeSolReplenishPolicy inp).walletOnlyRelief = isWalletOnlyRelief inp) ∧
  (∀ inp : SolReplenishInput,
    (computeSolReplenishPolicy inp).targetSolLam = computeTargetSolLam inp) ∧
  (∀ inp : SolReplenishInput,
    (computeSolReplenishPolicy inp).minAskToro = computeMinAskToro inp) ∧
  (∀ inp : SolReplenishInput,
    (computeSolReplenishPolicy inp).minToroForReplenish = computeMinToroForReplenish inp) ∧
  (∀ {r : CompactAskRestockInput}, shouldRunCompactAskRestock r = true →
    r.nativeNowLam ≥ r.compactAskMinNativeLam ∧
    r.availToroInventoryAtoms < r.compactAskMinToroAtoms ∧
    r.nowMs - r.lastSolReplenishMs ≥ r.crossCooldownMs) ∧
  (∀ {inp : SolReplenishInput}, (computeSolReplenishPolicy inp).eligible = true →
    (inp.lpToroAtoms + inp.walletToroAtoms ≥ computeMinToroForReplenish inp ∨
      isWalletOnlyRelief inp = true) ∧
    inp.nativeNowLam + 50_000_000 < computeTargetSolLam inp ∧
    inp.totalLamports > 0 ∧ inp.poolTokenSupply > 0) ∧
  (∀ {inp : SolReplenishInput},
    (computeSolReplenishPolicy inp).compactEmergency = true →
    inp.compactAskMinNativeLam > REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM →
    inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM < inp.solReplenishTargetLam →
    (computeSolReplenishPolicy inp).targetSolLam =
      inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM ∧
    (computeSolReplenishPolicy inp).targetSolLam < inp.compactAskMinNativeLam) ∧
  (∀ {inp : SolReplenishInput} {restock : CompactAskRestockInput},
    restock.nativeNowLam = inp.nativeNowLam →
    restock.compactAskMinNativeLam ≥ 300_000_000 →
    (computeSolReplenishPolicy inp).compactEmergency = true →
    shouldRunCompactAskRestock restock = false) ∧
  (∀ {inp : SolReplenishInput}, isCompactEmergency inp = false →
    computeMinToroForReplenish inp ≥ 135_000_000) ∧
  (∀ {inp : SolReplenishInput} {restock : CompactAskRestockInput},
    restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms →
    restock.compactAskMinToroAtoms ≤ 135_000_000 →
    (computeSolReplenishPolicy inp).compactEmergency = false →
    (computeSolReplenishPolicy inp).walletOnlyRelief = false →
    (computeSolReplenishPolicy inp).eligible = true →
    shouldRunCompactAskRestock restock = false) ∧
  (∀ {nativeNowLam lpSolLam wsolLam resLam minWaveSolBidLam : Nat},
    resLam = PROD_SOL_DEPLOY_FLOOR_LAM →
    minWaveSolBidLam ≤ 49_000_000 →
    nativeNowLam ≥ PROD_COMPACT_ASK_MIN_NATIVE_LAM →
    ¬ (keeperEstMuletaSolAvail nativeNowLam lpSolLam wsolLam resLam < minWaveSolBidLam * 3)) ∧
  (∀ (inp : SolReplenishInput) (restock : CompactAskRestockInput) (wsolLam : Nat),
    restock.nativeNowLam = inp.nativeNowLam →
    restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms →
    restock.compactAskMinNativeLam = PROD_COMPACT_ASK_MIN_NATIVE_LAM →
    restock.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS →
    inp.minWaveSolBidLam ≤ 49_000_000 →
    inp.estMuletaSolAvailLam =
      keeperEstMuletaSolAvail inp.nativeNowLam inp.lpSolLam wsolLam PROD_SOL_DEPLOY_FLOOR_LAM →
    ¬ ((computeSolReplenishPolicy inp).eligible = true ∧
       shouldRunCompactAskRestock restock = true)) ∧
  (∃ (inp : SolReplenishInput) (restock : CompactAskRestockInput),
    restock.nativeNowLam = inp.nativeNowLam ∧
    restock.availToroInventoryAtoms = inp.lpToroAtoms + inp.walletToroAtoms ∧
    restock.compactAskMinNativeLam = PROD_COMPACT_ASK_MIN_NATIVE_LAM ∧
    restock.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS ∧
    (computeSolReplenishPolicy inp).eligible = true ∧
    shouldRunCompactAskRestock restock = true) ∧
  (∀ {inp : SolReplenishInput}, isCompactEmergency inp = false →
    computeMinAskToro inp ≥ REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS) ∧
  (∀ {inp : SolReplenishInput} {restockPost : CompactAskRestockInput}
     {pulledFromLp postWalletToro : Nat},
    (computeSolReplenishPolicy inp).compactEmergency = false →
    inp.lpToroAtoms ≥ REPLENISH_COMPACT_ASK_MIN_TORO_ATOMS →
    pulledFromLp ≤ inp.lpToroAtoms - (computeSolReplenishPolicy inp).minAskToro →
    restockPost.availToroInventoryAtoms = (inp.lpToroAtoms - pulledFromLp) + postWalletToro →
    restockPost.compactAskMinToroAtoms = PROD_COMPACT_ASK_MIN_TORO_ATOMS →
    shouldRunCompactAskRestock restockPost = false) ∧
  (∀ {nativeNow targetSol L S redeemTokens pad : Nat},
    S > 0 → nativeNow ≤ targetSol →
    redeemTokens ≤ ((targetSol - nativeNow) * S) / L + pad →
    nativeNow + (redeemTokens * L) / S ≤ targetSol + (pad * L) / S) ∧
  (∀ {inp : SolReplenishInput} {restockPost : CompactAskRestockInput}
     {redeemTokens pulledSol : Nat},
    (computeSolReplenishPolicy inp).compactEmergency = true →
    (computeSolReplenishPolicy inp).eligible = true →
    inp.compactAskMinNativeLam > REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM →
    inp.compactAskMinNativeLam - REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM < inp.solReplenishTargetLam →
    redeemTokens ≤ ((computeSolReplenishPolicy inp).targetSolLam - inp.nativeNowLam) *
      inp.poolTokenSupply / inp.totalLamports + 2_000_000 →
    (2_000_000 * inp.totalLamports) / inp.poolTokenSupply + pulledSol <
      REPLENISH_EMERGENCY_NATIVE_CAP_BUFFER_LAM →
    restockPost.compactAskMinNativeLam = inp.compactAskMinNativeLam →
    restockPost.nativeNowLam =
      inp.nativeNowLam + (redeemTokens * inp.totalLamports) / inp.poolTokenSupply + pulledSol →
    shouldRunCompactAskRestock restockPost = false) ∧
  (370_000_000 + (2_000_000 * 150_000_000_000) / 10_000_000_000 = PROD_COMPACT_ASK_MIN_NATIVE_LAM) ∧
  (∀ {restock : CompactAskRestockInput},
    restock.crossCooldownMs = ANTI_PINGPONG_CROSS_COOLDOWN_MS →
    restock.nowMs - restock.lastSolReplenishMs < ANTI_PINGPONG_CROSS_COOLDOWN_MS →
    shouldRunCompactAskRestock restock = false) ∧
  (let navL := 23_309_694_560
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
   postAvailToro = 130_000_000 ∧ shouldRunCompactAskRestock restockAfterCooldown = false) ∧
  (let navL := 23_309_694_560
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
   shouldRunCompactAskRestock restockAfterCooldown = false)

end Bounty
