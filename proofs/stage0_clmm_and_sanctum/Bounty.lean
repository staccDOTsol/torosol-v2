/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 0 CLMM,
  Deadzone, Sanctum Launch-Muleta, and Red-Team Bounds (24 unique domain theorems).
  Model proof only: does not claim Rust or sBPF bytecode equivalence.
-/
import Bounty.Model

open ToroFormal.ClmmSanctumModel

namespace Bounty

def Target : Prop :=
  (∀ {qT qW : Rat},
    0 < qT → 0 < qW →
    qT * qT * qT * qT = (10028 : Rat) / 10080 →
    qW * qW * qW * qW = (10020 : Rat) / 10128 →
    (0 : Rat) < 1 - qT ∧ (0 : Rat) < 1 - qW ∧
    (1 - qT) < (130 : Rat) / 100_000 ∧
    (267 : Rat) / 100_000 < (1 - qW) ∧
    (1 - qW) > 2 * (1 - qT)) ∧
  (∀ {nav V s0T s0W qT qW : Rat} {t22 : Nat},
    t22 ≤ 9900 → 0 < nav → 0 < V →
    0 < s0T → 0 < s0W → 0 < qT → 0 < qW →
    s0T * s0T * s0T * s0T =
      (nav * be1Mult t22) * (nav * be1Mult t22) * ((10028 : Rat) / 10000) * ((10080 : Rat) / 10000) →
    s0W * s0W * s0W * s0W =
      (nav * be1Mult t22) * (nav * be1Mult t22) * ((10020 : Rat) / 10000) * ((10128 : Rat) / 10000) →
    qT * qT * qT * qT = (10028 : Rat) / 10080 →
    qW * qW * qW * qW = (10020 : Rat) / 10128 →
    V / (2 * s0T * (1 - qT)) > 2 * (V / (2 * s0W * (1 - qW)))) ∧
  (∀ {A sBase sTL sTH sWL sWH : Rat},
    0 < A → 0 < sBase →
    0 < sTL → 0 < sTH → 0 < sWL → 0 < sWH →
    sTL * sTL = (10028 : Rat) / 10000 →
    sTH * sTH = (10080 : Rat) / 10000 →
    sWL * sWL = (10020 : Rat) / 10000 →
    sWH * sWH = (10128 : Rat) / 10000 →
    A * (sBase * sTL) * (sBase * sTH) / ((sBase * sTH) - (sBase * sTL)) >
      2 * (A * (sBase * sWL) * (sBase * sWH) / ((sBase * sWH) - (sBase * sWL)))) ∧
  (∀ chosenTradeLam netSpreadBps : Nat,
    (chosenTradeLam * netSpreadBps) / 10_000 ≥ DZ_MIN_GROSS_LAM ↔
      chosenTradeLam * netSpreadBps ≥ 750_000_000) ∧
  (((50_000_000 * 15) / 10_000 = DZ_MIN_GROSS_LAM) ∧
    ((49_999_999 * 15) / 10_000 < DZ_MIN_GROSS_LAM) ∧
    ((75_000_000 * 10) / 10_000 = DZ_MIN_GROSS_LAM) ∧
    ((74_999_999 * 10) / 10_000 < DZ_MIN_GROSS_LAM)) ∧
  (∀ S optLam : Nat, S ≥ DZ_SAFE_BASE_LAM + DZ_KEEPER_RACE_BUF_LAM →
    S - dzTradeSize S optLam - DZ_KEEPER_RACE_BUF_LAM ≥ DZ_SAFE_BASE_LAM + dzHeadroom S / 10 ∧
    DZ_SAFE_BASE_LAM + dzHeadroom S / 10 ≥ DZ_FLOOR_LAM + 5_000_000) ∧
  (∀ {trade s gross : Nat},
    gross ≤ (trade * s) / 10_000 →
    (trade * s) / 10_000 < DZ_MIN_GROSS_LAM →
    gross < DZ_MIN_NET_PROFIT_LAM + DZ_TX_FEE_LAM) ∧
  (∀ {trade s gross txFee : Nat},
    trade * s ≥ 750_000_000 →
    gross ≥ (trade * s) / 10_000 →
    txFee ≤ DZ_TX_FEE_LAM →
    gross - txFee ≥ DZ_MIN_NET_PROFIT_LAM) ∧
  (∀ {xs : List Nat} {bound : Nat},
    (∀ x ∈ xs, x < bound) →
    listSum (xs.filter (fun x => decide (x ≥ bound))) = 0) ∧
  (∀ (owed : List Nat) (txFee : Nat),
    1 ≤ owed.length → owed.length ≤ 8 → listSum owed ≥ 50 → txFee ≤ 2 →
    (∀ x ∈ owed, x < 200) →
    listSum owed - txFee ≥ 48 ∧
    listSum owed - txFee ≥ 24 * txFee ∧
    listSum (owed.filter (fun x => decide (x ≥ 200))) = 0) ∧
  (∀ (alphaNum : Nat) (nav pWalk pFill L : Rat),
    launchMuletaStep alphaNum nav pWalk pFill L =
      L * (((alphaNum : Rat) / 100) * nav * (1 / pWalk + 1 / pFill))) ∧
  (∀ {nav pWalk pFill L d tau : Rat},
    0 < nav → 0 < L → 0 ≤ d → d < 1 → 0 ≤ tau → tau < 1 →
    nav / ((1 - d) * (1 - tau)) ≤ pWalk →
    nav / ((1 - d) * (1 - tau)) ≤ pFill →
    launchMuletaStep 48 nav pWalk pFill L ≤ ((96 : Rat) / 100) * L) ∧
  (∀ {alphaNum : Nat} {nav pWalk pFill L : Rat},
    0 < L →
    (launchMuletaStep alphaNum nav pWalk pFill L ≥ L ↔
      ((alphaNum : Rat) / 100) * nav * (1 / pWalk + 1 / pFill) ≥ 1)) ∧
  (∀ {alphaNum : Nat} {nav pWalk pFill pHi L : Rat},
    0 < nav → 0 < L → 0 < pWalk → 0 < pFill → pWalk ≤ pHi → pFill ≤ pHi →
    ((alphaNum : Rat) / 100) ≥ pHi / (2 * nav) →
    launchMuletaStep alphaNum nav pWalk pFill L ≥ L) ∧
  (∀ {alphaNum : Nat} {nav pWalk pFill L : Rat},
    0 < nav → 0 < L → 0 < pWalk → 0 < pFill → alphaNum ≥ 54 →
    pWalk ≤ nav * ((100900000 : Rat) / 94525000) →
    pFill ≤ nav * ((100900000 : Rat) / 94525000) →
    launchMuletaStep alphaNum nav pWalk pFill L ≥ L) ∧
  (((1009 : Rat) / 1000) / ((1 - (50 : Rat) / 10000) * (1 - (500 : Rat) / 10000)) =
    (100900000 : Rat) / 94525000) ∧
  (∀ {sL sU A_avail B_avail : Rat},
    0 < sL → sL < sU → 0 < A_avail → 0 < B_avail →
    let L_a := A_avail * sL * sU / (sU - sL)
    let L_b := B_avail / (sU - sL)
    L_a > 0 ∧ L_a * (1 / sL - 1 / sU) = A_avail ∧
    L_b > 0 ∧ L_b * (sU - sL) = B_avail) ∧
  (∀ {toroNAV P tau fOrca fExt : Rat},
    0 < toroNAV → tau < 1 → fOrca < 1 → fExt < 1 →
    ((1 / toroNAV) * (1 - tau) * P * (1 - fOrca) * (1 - fExt) > 1 ↔
      P > toroNAV / ((1 - tau) * (1 - fOrca) * (1 - fExt)))) ∧
  (∀ {tauA tauB fOrca : Rat},
    0 ≤ tauA → tauA < 1 → 0 ≤ tauB → tauB < 1 → 0 ≤ fOrca → fOrca < 1 →
    (0 < tauA ∨ 0 < tauB ∨ 0 < fOrca) →
    tripleMultHurdle tauA tauB fOrca > tauA + tauB + fOrca) ∧
  (let H := tripleMultHurdle ((500 : Rat) / 10000) ((450 : Rat) / 10000) ((5 : Rat) / 10000)
   H > (1027 : Rat) / 10000 ∧
   H - ((955 : Rat) / 10000) > (72 : Rat) / 10000) ∧
  (∀ {s : Rat} {f : Nat}, s < 1 →
    muletaDrain 200 s ((2 : Rat) / 5) = 120 * (1 - s) ∧
    muletaDrain 450 s ((2 : Rat) / 5) = 270 * (1 - s) ∧
    muletaDrain 375 s ((2 : Rat) / 5) / muletaDrain 200 s ((2 : Rat) / 5) = (15 : Rat) / 8 ∧
    muletaDrain 450 s ((2 : Rat) / 5) / muletaDrain 200 s ((2 : Rat) / 5) = (9 : Rat) / 4 ∧
    muletaDrain f s ((19 : Rat) / 20) * 12 = muletaDrain f s ((2 : Rat) / 5) ∧
    muletaDrain f s 1 = 0) ∧
  (∀ nativeNow pulledSol : Nat,
    nativeNow ≤ 370_000_000 → pulledSol ≥ 30_000_000 →
    nativeNow + (370_000_000 - nativeNow) + pulledSol ≥ 400_000_000) ∧
  (∀ nativeNow pulledSol : Nat,
    nativeNow + pulledSol < 400_000_000 →
    nativeNow + ((370_000_000 - nativeNow) - pulledSol) + pulledSol < 400_000_000) ∧
  (∀ S f : Nat, f ≤ 10_000 →
    (S * (10_000 - f)) / 10_000 = S - (S * f + 9_999) / 10_000) ∧
  (∀ S f : Nat, f ≤ 10_000 →
    let actual := S - (S * f + 9_999) / 10_000
    let est_old := (S * 975) / 1_000
    let est_new := (S * (10_000 - f)) / 10_000
    (S ≥ 1_000 → f ≥ 375 → est_old > actual) ∧
    (est_new = actual))

end Bounty
