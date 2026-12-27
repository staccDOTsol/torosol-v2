/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 1
  `cascades.md` multifamily complete-graph model (25 unique pure-Std theorems).
  Model proof only: does not claim Rust/sBPF bytecode equivalence or
  unconditional net profitability.
-/
import Bounty.Model

open ToroFormal.CascadesStdModel

namespace Bounty

def Target : Prop :=
  (∀ M n : Nat, 2 * poolCountEqual M n = M * (n + 1) * (M * (n + 1) - 1)) ∧
  (∀ ms : List Nat, 2 * poolCountUnequal ms = totalAssets ms * (totalAssets ms - 1)) ∧
  (∀ {D : Rat} (r q : Rat), D ≠ 0 →
    triangleProfit D r q =
      D * (r * r) / 6 - 3 / (2 * D) * ((q - optTrade D r) * (q - optTrade D r))) ∧
  (∀ {D : Rat} (r q : Rat), 0 < D →
    (triangleProfit D r q = triangleProfit D r (optTrade D r) ↔ q = optTrade D r)) ∧
  (∀ {D : Rat} (eps : Rat) (k : Nat), D ≠ 0 →
    residualSeq eps (k + 1) = residualSeq eps k - tradeSeq D eps k / D) ∧
  (∀ (eps : Rat) (k : Nat), residualSeq eps k = ratPow ((2 : Rat) / 3) k * eps) ∧
  (∀ {D eps : Rat} (K : Nat), 0 ≤ D → 0 ≤ eps →
    partialTradeSum D eps K = D * (eps - residualSeq eps K) ∧
    0 ≤ D * eps - partialTradeSum D eps K ∧
    D * eps - partialTradeSum D eps K ≤ D * ratPow ((2 : Rat) / 3) K * eps) ∧
  (∀ x : Rat, 3 * x + 2 * x = 5 * x ∧ 1 * x + 1 * x = 2 * x ∧ 2 * x + 2 * x = 4 * x) ∧
  (∀ (D f kappa L S : Rat) (n : Nat),
    let m : Nat := n + 1
    (1 + 5 * ((m : Rat) * (m : Rat) - 1)) * D * S = volPairEqual D m S ∧
    (4 * (n : Rat) + 4 * (n : Rat) * (n : Rat)) * D * S = taxVolPairEqual D n S ∧
    f * taxVolPairEqual (kappa * L) n S = leadingBurn f kappa L n S) ∧
  (∀ (D : Rat) (n : Nat) (S : Rat),
    taxVolPairEqual D n S = 2 * directTaxVolPairEqual D n S) ∧
  (∀ {Tf T0 C f : Rat}, 0 ≤ f → absRat (Tf - T0) ≤ C * f →
    absRat (f * Tf - f * T0) ≤ C * (f * f)) ∧
  (∀ {f kappa L lam : Rat} (M n : Nat) (S : Rat), lam ≠ 0 →
    grossYield f kappa (lam * L) M n S = grossYield f kappa L M n S) ∧
  (∀ {M n : Nat} {f kappa L S : Rat}, 2 ≤ M → L ≠ 0 →
    grossYield f kappa L M n S = yieldFixedMu f kappa n (meanPairwiseShock M S) M) ∧
  (∀ {M n : Nat} (f kappa mu : Rat), 2 ≤ M →
    yieldFixedMu f kappa n mu (M + 1) - yieldFixedMu f kappa n mu M =
      4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
        (((M : Rat) * ((n : Rat) + 1) - 1) * (((M : Rat) + 1) * ((n : Rat) + 1) - 1))) ∧
  (∀ {M n : Nat} {f kappa mu : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < mu →
    0 < yieldFixedMu f kappa n mu (M + 1) - yieldFixedMu f kappa n mu M) ∧
  (∀ {M n : Nat} {f kappa mu : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < mu →
    yieldFixedMu f kappa n mu M < yieldFixedMuLimit f kappa n mu ∧
    yieldFixedMuLimit f kappa n mu - yieldFixedMu f kappa n mu M =
      4 * f * kappa * ((n : Rat) * (n : Rat)) * mu /
        (((n : Rat) + 1) * ((M : Rat) * ((n : Rat) + 1) - 1))) ∧
  (∀ M : Nat, 6 * sumPairDiffNat M = M * (M - 1) * (M + 1)) ∧
  (∀ {M : Nat} {mu : Rat}, 2 ≤ M → 0 < mu →
    realizableWidth mu M < 3 * mu ∧
    meanPairwiseShock M (evenShockSum M (realizableWidth mu M)) = mu) ∧
  (∀ {M n : Nat} {f kappa L eps : Rat}, 2 ≤ M → L ≠ 0 → 0 ≤ eps →
    grossYield f kappa L M n (evenShockSum M eps) = yieldFixedSpread f kappa n eps M) ∧
  (∀ {M n : Nat} {f kappa eps : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < eps →
    yieldFixedSpread f kappa n eps (M + 1) < yieldFixedSpread f kappa n eps M) ∧
  (∀ {M n : Nat} {f kappa L S G : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < L →
    let m : Rat := (n : Rat) + 1
    (grossYield f kappa L (M + 1) n (S + G) > grossYield f kappa L M n S ↔
      G > S * (2 * m * (M : Rat) + m - 1) / ((M : Rat) * (m * (M : Rat) - 1)))) ∧
  (∀ (D eps : Rat) (ma mb n : Nat),
    1 ≤ ma → 1 ≤ mb →
    (1 + 5 * ((ma - 1 : Nat) : Rat) + 5 * ((mb - 1 : Nat) : Rat) +
      5 * ((ma - 1 : Nat) : Rat) * ((mb - 1 : Nat) : Rat)) * D * eps =
        volPairUnequal D ma mb eps ∧
    (2 * ((ma - 1 : Nat) : Rat) + 2 * ((mb - 1 : Nat) : Rat) +
      4 * ((ma - 1 : Nat) : Rat) * ((mb - 1 : Nat) : Rat)) * D * eps =
        taxVolPairUnequal D ma mb eps ∧
    volPairUnequal D (n + 1) (n + 1) eps = volPairEqual D (n + 1) eps ∧
    taxVolPairUnequal D (n + 1) (n + 1) eps = taxVolPairEqual D n eps) ∧
  ((poolCountEqual 2 2 = 15 ∧ leadingBurn 1 1 1 2 1 = 24 ∧
      yieldFixedMu 1 1 2 1 2 = (8 : Rat) / 5 ∧
      absRat (yieldFixedMu 1 1 2 1 2 - (1600 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 3 2 = 36 ∧ leadingBurn 1 1 2 2 3 = 144 ∧
      yieldFixedMu 1 1 2 1 3 = 2 ∧
      absRat (yieldFixedMu 1 1 2 1 3 - (2000 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 4 2 = 66 ∧ leadingBurn 1 1 4 2 6 = 576 ∧
      yieldFixedMu 1 1 2 1 4 = (24 : Rat) / 11 ∧
      absRat (yieldFixedMu 1 1 2 1 4 - (2182 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 8 2 = 276 ∧ leadingBurn 1 1 8 2 28 = 5376 ∧
      yieldFixedMu 1 1 2 1 8 = (56 : Rat) / 23 ∧
      absRat (yieldFixedMu 1 1 2 1 8 - (2435 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (poolCountEqual 16 2 = 1128 ∧ leadingBurn 1 1 16 2 120 = 46080 ∧
      yieldFixedMu 1 1 2 1 16 = (120 : Rat) / 47 ∧
      absRat (yieldFixedMu 1 1 2 1 16 - (2553 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 1 2 (2 * 3 / 6) = 24 ∧
      yieldFixedSpread 1 1 2 1 2 = (8 : Rat) / 5 ∧
      absRat (yieldFixedSpread 1 1 2 1 2 - (1600 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 2 2 (3 * 4 / 6) = 96 ∧
      yieldFixedSpread 1 1 2 1 3 = (4 : Rat) / 3 ∧
      absRat (yieldFixedSpread 1 1 2 1 3 - (1333 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 4 2 (4 * 5 / 6) = 320 ∧
      yieldFixedSpread 1 1 2 1 4 = (40 : Rat) / 33 ∧
      absRat (yieldFixedSpread 1 1 2 1 4 - (1212 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 8 2 (8 * 9 / 6) = 2304 ∧
      yieldFixedSpread 1 1 2 1 8 = (24 : Rat) / 23 ∧
      absRat (yieldFixedSpread 1 1 2 1 8 - (1043 : Rat) / 1000) < (5 : Rat) / 10000) ∧
    (leadingBurn 1 1 16 2 (16 * 17 / 6) = 17408 ∧
      yieldFixedSpread 1 1 2 1 16 = (136 : Rat) / 141 ∧
      absRat (yieldFixedSpread 1 1 2 1 16 - (965 : Rat) / 1000) < (5 : Rat) / 10000)) ∧
  ((∀ {D f phi alpha beta S Q : Rat} {n : Nat}, 0 < D → 0 < S →
      (0 < singleShockNetPnL D f phi alpha beta n S Q ↔
        Q / S < breakEvenShock f phi alpha beta n)) ∧
    (∀ {D f alpha : Rat} {n : Nat} (pairs : List (Rat × Rat)),
      0 < D → 0 ≤ f → 0 ≤ alpha → alpha ≤ 4 →
      0 < totalShockPairs pairs →
      (∀ p ∈ pairs, p.1 ≠ p.2 → 8 * f < absRat (p.1 - p.2)) →
      singleShockNetPnL D f 0 alpha 0 n (totalShockPairs pairs) (totalQuadShockPairs pairs) < 0) ∧
    (∀ {kappa L gamma Cgas : Rat}, 0 < kappa → 0 < gamma →
      (0 < kappa * L * gamma - Cgas ↔ Cgas / (kappa * gamma) < L)) ∧
    (∀ deltas : List Rat, deltas ≠ [] → ratListSum deltas = 0 →
      ¬ (∀ d ∈ deltas, (0 : Rat) < d))) ∧
  ((poolCountEqual 2 0 = 1 ∧ taxVolPairEqual 1 0 1 = 0 ∧ leadingBurn 1 1 1 0 1 = 0) ∧
    (poolCountEqual 2 1 = 6 ∧ taxVolPairEqual 1 1 1 = 8 ∧
      yieldFixedMu 1 1 1 1 2 = (4 : Rat) / 3) ∧
    (∀ D f kappa L : Rat, ∀ n : Nat,
      volPairEqual D (n + 1) 0 = 0 ∧ taxVolPairEqual D n 0 = 0 ∧
      leadingBurn f kappa L n 0 = 0 ∧ leadingBurn 0 1 1 n 1 = 0) ∧
    (∀ S : Rat, leadingBurn 1 1 1 2 S = 24 * S) ∧
    (∀ {M n : Nat} {f kappa L S : Rat}, 2 ≤ M → 1 ≤ n → 0 < f → 0 < kappa → 0 < L →
      let m : Rat := (n : Rat) + 1
      let thr := S * (2 * m * (M : Rat) + m - 1) / ((M : Rat) * (m * (M : Rat) - 1))
      ¬ (grossYield f kappa L (M + 1) n (S + thr) > grossYield f kappa L M n S)))

end Bounty
