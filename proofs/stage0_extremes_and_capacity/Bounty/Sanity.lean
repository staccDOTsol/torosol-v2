/-
  Bounty/Sanity.lean
  Boundary non-vacuity and discrimination witnesses for Stage 0 Extremes.
-/
import Bounty

open ToroFormal.ExtremesModel

namespace Bounty.Sanity

theorem satisfiable :
    let v0 : SovereignVault :=
      { reserveLamports := 0, supplyAtoms := 0, mintCapacity := 1
        upgradeAuthIsNone := true, solWithdrawAuthIsNone := true, feeAuthIsPda := true }
    (vaultMint v0 1).isSome = true ∧
    adaptiveOrcaFeeRate 0 0 0 0 = 0 ∧
    adaptiveOrcaProtoRate 0 = 0 := by
  decide

/- Minting 2 units against mintCapacity = 1 is refused, and over-cap protocol rate clamps to 2500. -/
theorem discriminates :
    let v0 : SovereignVault :=
      { reserveLamports := 0, supplyAtoms := 0, mintCapacity := 1
        upgradeAuthIsNone := true, solWithdrawAuthIsNone := true, feeAuthIsPda := true }
    vaultMint v0 2 = none ∧
    adaptiveOrcaProtoRate 2_501 = MAX_ORCA_PROTOCOL_FEE_RATE ∧
    t22ActiveEpochFee 1119 1120 100 300 = 100 ∧
    t22ActiveEpochFee 1120 1120 100 300 = 300 := by
  decide

end Bounty.Sanity
