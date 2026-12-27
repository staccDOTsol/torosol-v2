/-
  Bounty/Sanity.lean
  Non-vacuity and discrimination checks for Stage 0 Keeper Inventory.
-/
import Bounty

open ToroFormal.KeeperInventoryModel

namespace Bounty.Sanity

theorem satisfiable :
    (computeSolReplenishPolicy
      { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_796_161_500_000
        lastSolReplenishMs := 1_796_160_900_000, solReplenishCooldownMs := 45_000
        nativeNowLam := 252_100_000, lpSolLam := 15_100_000, lpToroAtoms := 140_700_000
        walletToroAtoms := 37_900_000, estMuletaSolAvailLam := 15_200_000
        minWaveSolBidLam := 10_000_000, solReplenishTargetLam := PROD_SOL_REPLENISH_TARGET_LAM
        compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        maxResTokens := 7_250_000_000, totalLamports := 23_309_694_560
        poolTokenSupply := 10_000_000_000 }).eligible = true := by
  decide

/- Without the coupling invariant, uncoupled walletOnlyRelief overlaps Tier-1A restock. -/
theorem discriminates :
    (computeSolReplenishPolicy
      { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_000_000
        lastSolReplenishMs := 0, solReplenishCooldownMs := 45_000
        nativeNowLam := 420_000_000, lpSolLam := 10_000_000, lpToroAtoms := 50_000_000
        walletToroAtoms := 40_000_000, estMuletaSolAvailLam := 10_000_000
        minWaveSolBidLam := 10_000_000, solReplenishTargetLam := PROD_SOL_REPLENISH_TARGET_LAM
        compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        maxResTokens := 7_250_000_000, totalLamports := 23_309_694_560
        poolTokenSupply := 10_000_000_000 }).eligible = true ∧
    shouldRunCompactAskRestock
      { solIsA := true, epochFreshForWithdraw := true, nowMs := 1_000_000
        lastCompactAskRestockMs := 0, lastSolReplenishMs := 0
        compactAskCooldownMs := 45_000, crossCooldownMs := ANTI_PINGPONG_CROSS_COOLDOWN_MS
        nativeNowLam := 420_000_000, compactAskMinNativeLam := PROD_COMPACT_ASK_MIN_NATIVE_LAM
        availToroInventoryAtoms := 90_000_000
        compactAskMinToroAtoms := PROD_COMPACT_ASK_MIN_TORO_ATOMS
        totalLamports := 23_309_694_560, poolTokenSupply := 10_000_000_000 } = true := by
  decide

end Bounty.Sanity
