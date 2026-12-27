/-
  Bounty/Model.lean
  Pure definitions (no theorem proofs) for Stage 0 CLMM Concentration,
  Deadzone Safety, Sanctum Launch-Muleta, and Red-Team Bounds.
  Zero external dependencies (Std only), zero sorry, zero custom axioms.
-/
import Std

namespace ToroFormal.ClmmSanctumModel

def be1Mult (t : Nat) : Rat :=
  (10000 : Rat) / (10000 - (t : Rat))

def DZ_FLOOR_LAM : Nat := 250_000_000
def DZ_SAFE_BASE_LAM : Nat := 255_000_000
def DZ_KEEPER_RACE_BUF_LAM : Nat := 5_000_000
def DZ_MIN_NET_PROFIT_LAM : Nat := 50_000
def DZ_TX_FEE_LAM : Nat := 25_000
def DZ_MIN_GROSS_LAM : Nat := 75_000

def dzHeadroom (S : Nat) : Nat := S - (DZ_SAFE_BASE_LAM + DZ_KEEPER_RACE_BUF_LAM)

def dzTradeSize (S optLam : Nat) : Nat := min optLam ((dzHeadroom S * 90) / 100)

def listSum : List Nat → Nat
  | [] => 0
  | x :: xs => x + listSum xs

def launchMuletaStep (alphaNum : Nat) (nav pWalk pFill L : Rat) : Rat :=
  let S := ((alphaNum : Rat) / 100) * nav * L
  S / pWalk + S / pFill

def tripleMultHurdle (tauA tauB fOrca : Rat) : Rat :=
  1 / ((1 - tauA) * (1 - tauB) * (1 - fOrca)) - 1

def muletaDrain (f : Nat) (s r : Rat) : Rat :=
  (1 - s) * (1 - r) * (f : Rat)

end ToroFormal.ClmmSanctumModel
