/-
  Bounty/Model.lean
  Pure definitions (no theorem proofs) for ToroSOL v2 Stage 0 Epoch Fee Math,
  60/40 burn+redeem NAV monotonicity, and Token-2022 conservation.
  Zero external dependencies (Std only), zero sorry, zero custom axioms.
-/
import Std

namespace ToroFormal.FeeNavModel

def BPS_DENOM : Rat := 10000

def be1Mult (t : Nat) : Rat :=
  (10000 : Rat) / (10000 - (t : Rat))

def be1Bps (t : Nat) : Rat :=
  (10000 * (t : Rat)) / (10000 - (t : Rat))

def be2Mult (t1 t2 : Nat) : Rat :=
  be1Mult t1 * be1Mult t2

def be2Bps (t1 t2 : Nat) : Rat :=
  (10000 * (10000 * ((t1 : Rat) + (t2 : Rat)) - (t1 : Rat) * (t2 : Rat))) /
    ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat)))

def tightBandLow (t : Nat) : Rat := be1Mult t * (10028 / 10000)
def tightBandHigh (t : Nat) : Rat := be1Mult t * (10080 / 10000)
def wideBandLow (t : Nat) : Rat := be1Mult t * (10020 / 10000)
def wideBandHigh (t : Nat) : Rat := be1Mult t * (10128 / 10000)

def surgeChaseMult (t : Nat) : Rat := be1Mult t + ((10255 : Rat) / 10000 - be1Mult 200)
def surgeMidMult (t : Nat) : Rat := be1Mult t + ((10340 : Rat) / 10000 - be1Mult 200)
def surgeHighMult (t : Nat) : Rat := be1Mult t + ((10600 : Rat) / 10000 - be1Mult 200)

def muletaMintArbBreakEven (nav fDep fOrca : Rat) (t22 : Nat) : Rat :=
  nav / ((1 - fDep) * (1 - (t22 : Rat) / 10000) * (1 - fOrca))

def muletaWalkTarget (nav fDep fOrca : Rat) (t22 edgeBps : Nat) : Rat :=
  muletaMintArbBreakEven nav fDep fOrca t22 * (1 + (edgeBps : Rat) / 10000)

def captureRatio (t e : Rat) : Rat := t / (t + e)

def H1 (t1 : Nat) : Rat :=
  (10000 : Rat) / (10000 - (t1 : Rat)) - 1

def H2 (t1 t2 : Nat) : Rat :=
  ((10000 : Rat) * 10000) / ((10000 - (t1 : Rat)) * (10000 - (t2 : Rat))) - 1

def redemptionDiscount (t w f : Nat) : Rat :=
  1 - ((10000 - (t : Rat)) / 10000) * ((10000 - (w : Rat)) / 10000) * ((10000 - (f : Rat)) / 10000)

end ToroFormal.FeeNavModel
