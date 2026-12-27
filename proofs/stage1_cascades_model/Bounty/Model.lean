/-
  Bounty/Model.lean
  Pure Lean 4.36.0 `Std` definitions (no Mathlib, no theorem proofs) for Stage 1
  `cascades.md` multifamily complete-graph cascade math and honest net-ledger bounds.
-/
import Std

namespace ToroFormal.CascadesStdModel

def totalAssets : List Nat → Nat
  | [] => 0
  | x :: xs => x + totalAssets xs

def poolCountEqual (M n : Nat) : Nat :=
  M * (n + 1) * (M * (n + 1) - 1) / 2

def poolCountUnequal (ms : List Nat) : Nat :=
  let N := totalAssets ms
  N * (N - 1) / 2

def absRat (x : Rat) : Rat :=
  if x < 0 then -x else x

def ratPow (b : Rat) : Nat → Rat
  | 0 => 1
  | k + 1 => b * ratPow b k

def triangleProfit (D r q : Rat) : Rat :=
  r * q - 3 * (q * q) / (2 * D)

def optTrade (D r : Rat) : Rat :=
  D * r / 3

def residualSeq (eps : Rat) : Nat → Rat
  | 0 => eps
  | k + 1 => (2 / 3 : Rat) * residualSeq eps k

def tradeSeq (D eps : Rat) (k : Nat) : Rat :=
  optTrade D (residualSeq eps k)

def partialTradeSum (D eps : Rat) : Nat → Rat
  | 0 => 0
  | K + 1 => partialTradeSum D eps K + tradeSeq D eps K

def volPairEqual (D : Rat) (m : Nat) (eps : Rat) : Rat :=
  (5 * (m : Rat) * (m : Rat) - 4) * D * eps

def taxVolPairEqual (D : Rat) (n : Nat) (eps : Rat) : Rat :=
  4 * (n : Rat) * ((n : Rat) + 1) * D * eps

def directTaxVolPairEqual (D : Rat) (n : Nat) (eps : Rat) : Rat :=
  2 * (n : Rat) * ((n : Rat) + 1) * D * eps

def volPairUnequal (D : Rat) (ma mb : Nat) (eps : Rat) : Rat :=
  (5 * (ma : Rat) * (mb : Rat) - 4) * D * eps

def taxVolPairUnequal (D : Rat) (ma mb : Nat) (eps : Rat) : Rat :=
  (4 * (ma : Rat) * (mb : Rat) - 2 * (ma : Rat) - 2 * (mb : Rat)) * D * eps

def leadingBurn (f kappa L : Rat) (n : Nat) (S : Rat) : Rat :=
  4 * f * kappa * L * (n : Rat) * ((n : Rat) + 1) * S

def poolCountRat (M n : Nat) : Rat :=
  (M : Rat) * ((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1) / 2

def poolCapital (L : Rat) (M n : Nat) : Rat :=
  L * poolCountRat M n

def grossYield (f kappa L : Rat) (M n : Nat) (S : Rat) : Rat :=
  leadingBurn f kappa L n S / poolCapital L M n

def meanPairwiseShock (M : Nat) (S : Rat) : Rat :=
  2 * S / ((M : Rat) * ((M : Rat) - 1))

def yieldFixedMu (f kappa : Rat) (n : Nat) (mu : Rat) (M : Nat) : Rat :=
  4 * f * kappa * (n : Rat) * mu * ((M : Rat) - 1) / ((M : Rat) * ((n : Rat) + 1) - 1)

def yieldFixedMuLimit (f kappa : Rat) (n : Nat) (mu : Rat) : Rat :=
  4 * f * kappa * (n : Rat) * mu / ((n : Rat) + 1)

def yieldFixedSpread (f kappa : Rat) (n : Nat) (eps : Rat) (M : Nat) : Rat :=
  4 * f * kappa * (n : Rat) * eps * ((M : Rat) + 1) / (3 * ((M : Rat) * ((n : Rat) + 1) - 1))

def sumRangeSucc : Nat → Nat
  | 0 => 0
  | k + 1 => sumRangeSucc k + (k + 1)

def sumPairDiffNat : Nat → Nat
  | 0 => 0
  | k + 1 => sumPairDiffNat k + sumRangeSucc k

def evenShockSum (M : Nat) (w : Rat) : Rat :=
  (w / ((M : Rat) - 1)) * (sumPairDiffNat M : Rat)

def realizableWidth (mu : Rat) (M : Nat) : Rat :=
  3 * mu * ((M : Rat) - 1) / ((M : Rat) + 1)

def totalShockPairs : List (Rat × Rat) → Rat
  | [] => 0
  | p :: ps => absRat (p.1 - p.2) + totalShockPairs ps

def totalQuadShockPairs : List (Rat × Rat) → Rat
  | [] => 0
  | p :: ps => (p.1 - p.2) * (p.1 - p.2) + totalQuadShockPairs ps

def totalLVR (D : Rat) (n : Nat) (Q : Rat) : Rat :=
  (D / 2) * (((n : Rat) + 1) * ((n : Rat) + 1)) * Q

def singleShockNetPnL (D f phi alpha beta : Rat) (n : Nat) (S Q : Rat) : Rat :=
  (alpha * f * (n : Rat) * ((n : Rat) + 1) + phi * beta) * D * S - totalLVR D n Q

def breakEvenShock (f phi alpha beta : Rat) (n : Nat) : Rat :=
  2 * (alpha * (n : Rat) / ((n : Rat) + 1) * f +
    beta / (((n : Rat) + 1) * ((n : Rat) + 1)) * phi)

def ratListSum : List Rat → Rat
  | [] => 0
  | x :: xs => x + ratListSum xs

end ToroFormal.CascadesStdModel
