/-
  Bounty.lean
  Lean Client statement defining `Bounty.Target : Prop` for Stage 0
  Epoch Fee Math, NAV Monotonicity, and T22 Conservation (31 domain theorems
  backed by 17 helper lemmas in `Solution/RatHelpers.lean`, 48 unique total).
  Model proof only: does not claim Rust or sBPF bytecode equivalence.
-/
import Bounty.Model

open ToroFormal.FeeNavModel

namespace Bounty

def Target : Prop :=
  (∀ {t : Nat}, t < 10000 → (0 : Rat) < 10000 - (t : Rat)) ∧
  (∀ {t : Nat}, t < 10000 → (0 : Rat) < be1Mult t) ∧
  (∀ {t : Nat}, t < 10000 → (1 : Rat) ≤ be1Mult t) ∧
  (∀ {t : Nat}, 0 < t → t < 10000 → (1 : Rat) < be1Mult t) ∧
  (∀ {t1 t2 : Nat}, t1 < t2 → t2 < 10000 → be1Mult t1 < be1Mult t2) ∧
  (∀ {t : Nat}, t < 10000 → be1Mult t = 1 + be1Bps t / 10000) ∧
  (∀ {t1 t2 : Nat}, t1 < 10000 → t2 < 10000 →
    be2Mult t1 t2 = 1 + be2Bps t1 t2 / 10000) ∧
  (∀ {t : Nat}, t ≤ 9900 →
    be1Mult t < wideBandLow t - (5 : Rat) / 10_000_000 ∧
    be1Mult t < tightBandLow t - (5 : Rat) / 10_000_000 ∧
    be1Mult t < wideBandLow t ∧
    wideBandLow t < tightBandLow t ∧
    tightBandLow t < tightBandHigh t ∧
    tightBandHigh t < wideBandHigh t) ∧
  (∀ {t : Nat}, t ≤ 500 →
    tightBandLow t < surgeChaseMult t ∧
    tightBandHigh t < surgeMidMult t ∧
    surgeChaseMult t < surgeMidMult t ∧
    surgeMidMult t < surgeHighMult t) ∧
  (∀ t ∈ ([150, 200, 300, 375, 386, 450, 500] : List Nat),
    be1Mult t < wideBandLow t ∧
    wideBandLow t < tightBandLow t ∧
    tightBandLow t < surgeChaseMult t ∧
    tightBandLow t < tightBandHigh t) ∧
  (∀ {nav fDep fOrca : Rat} {t22 edgeBps : Nat},
    0 < nav → 0 ≤ fDep → fDep < 1 → 0 ≤ fOrca → fOrca < 1 →
    t22 ≤ 9900 → 1 ≤ edgeBps →
    nav * be1Mult t22 ≤ muletaMintArbBreakEven nav fDep fOrca t22 ∧
    muletaMintArbBreakEven nav fDep fOrca t22 < muletaWalkTarget nav fDep fOrca t22 edgeBps ∧
    nav * be1Mult t22 < muletaWalkTarget nav fDep fOrca t22 edgeBps) ∧
  (∀ {nav : Rat} {t22 : Nat}, 0 < nav → t22 ≤ 500 →
    nav * be1Mult t22 < muletaWalkTarget nav ((50 : Rat) / 10000) 0 t22 60 ∧
    muletaMintArbBreakEven nav ((50 : Rat) / 10000) 0 t22 * ((10030 : Rat) / 10000) <
      muletaWalkTarget nav ((50 : Rat) / 10000) 0 t22 60) ∧
  (∀ swept : Nat,
    let burn := (swept * 60) / 100
    let redeem := swept - burn
    burn + redeem = swept ∧ (swept ≥ 2 → burn ≥ 1)) ∧
  (∀ {L S redeem burn redeemedLam : Nat},
    L > 0 → burn > 0 → redeem + burn < S → redeemedLam ≤ (redeem * L) / S →
    let L' := L - redeemedLam
    let S' := S - redeem - burn
    L' * S > L * S' ∧ ((L' : Rat) / (S' : Rat) > (L : Rat) / (S : Rat))) ∧
  (∀ {L S swept redeem : Nat},
    L > 0 → swept ≥ 2 → swept < S → redeem ≤ swept - (swept * 60) / 100 →
    let burn := (swept * 60) / 100
    let redeemedLam := (redeem * L) / S
    ((L - redeemedLam : Nat) : Rat) / ((S - redeem - burn : Nat) : Rat) > (L : Rat) / (S : Rat)) ∧
  (∀ {t : Nat}, 0 < t → t < 10000 → (t : Rat) < be1Bps t) ∧
  (∀ {t m : Nat}, t < 10000 →
    ((t : Rat) + (m : Rat) < be1Bps t ↔
      (m : Rat) * (10000 - (t : Rat)) < (t : Rat) * (t : Rat))) ∧
  (∀ {t : Nat}, 280 ≤ t → t < 10000 → (t : Rat) + 8 < be1Bps t) ∧
  (be1Bps 300 > 308 ∧ be1Bps 375 > 383 ∧ be1Bps 386 > 394 ∧
    be1Bps 450 > 458 ∧ be1Bps 500 > 508 ∧
    be1Bps 450 - 458 > 13 ∧ be1Bps 500 - 508 > 18 ∧
    be1Bps 450 > 460 ∧ be1Bps 500 > 510 ∧
    (be2Bps 375 375 > 794 ∧ (794 : Rat) > 780) ∧
    (be2Bps 450 450 > 964 ∧ (964 : Rat) > 930) ∧
    (be2Bps 500 500 > 1080 ∧ (1080 : Rat) > 1030) ∧
    (be2Bps 500 450 > 1022 ∧ (1022 : Rat) > 950) ∧
    be2Bps 375 375 - 750 > 44 ∧
    be2Bps 450 450 - 900 > 64 ∧
    be2Bps 500 500 - 1000 > 80) ∧
  (∀ {t1 t2 : Nat} {m : Rat}, t1 < 10000 → t2 < 10000 → 0 < m →
    1 + (be1Bps t1 + m) / 10000 > be1Mult t1 ∧
    1 + (be2Bps t1 t2 + m) / 10000 > be2Mult t1 t2) ∧
  (∀ {t1 t2 : Nat}, 0 < t1 → t1 < 10000 → 0 < t2 → t2 < 10000 →
    be1Bps t1 + be1Bps t2 < be2Bps t1 t2) ∧
  (∀ {t1 t2 e : Rat}, 0 < t1 → t1 < t2 → 0 < e → captureRatio t1 e < captureRatio t2 e) ∧
  (captureRatio 200 10 = (20 : Rat) / 21 ∧
    captureRatio 450 10 = (45 : Rat) / 46 ∧
    captureRatio 200 10 < captureRatio 450 10 ∧
    (((3 : Rat) / 5) * (450 / 10)) / (((3 : Rat) / 5) * (200 / 10)) = (9 : Rat) / 4) ∧
  (∀ amt t22 : Nat, t22 < 10000 →
    let maxIn := (amt * 10_500) / (10_000 - t22) + 50_000
    let fee := (maxIn * t22 + 9_999) / 10_000
    maxIn - fee ≥ amt) ∧
  (∀ amt t22 : Nat, t22 ≤ 500 →
    let maxIn := (amt * 10_500) / (10_000 - t22) + 50_000
    let fee := (maxIn * t22 + 9_999) / 10_000
    maxIn - fee ≥ amt) ∧
  (H2 300 300 = (59100 : Rat) / 940900 ∧
    H2 300 300 > (628 : Rat) / 10000 ∧
    H2 300 300 - (308 : Rat) / 10000 > (320 : Rat) / 10000 ∧
    H2 150 150 = (29775 : Rat) / 970225 ∧
    H2 150 150 > (306 : Rat) / 10000 ∧
    H2 150 150 - (158 : Rat) / 10000 > (148 : Rat) / 10000 ∧
    H2 300 300 - H2 150 150 > (321 : Rat) / 10000) ∧
  (∀ {g1 g2 : Rat}, 0 < g1 → 0 < g2 → (1 + g1) * (1 + g2) > 1 + g1 + g2) ∧
  (redemptionDiscount 200 50 2 - redemptionDiscount 200 15 2 > (3429 : Rat) / 1_000_000) ∧
  (∀ w_acc w_mint th_count th_ix : Nat,
    let eff := if w_mint ≥ th_count then w_mint else 0
    let pulled := w_acc + (if w_mint ≥ th_ix then w_mint else 0)
    let spent := w_acc + eff
    ((th_count ≤ w_mint ∧ w_mint < th_ix ∧ w_mint > 0) →
      spent = pulled + w_mint ∧ spent > pulled) ∧
    (th_ix = th_count → spent = pulled)) ∧
  (∀ w_acc : Nat,
    let w_mint := 64_161
    let eff := if w_mint ≥ 5_000 then w_mint else 0
    let pulled := w_acc + (if w_mint ≥ 100_000 then w_mint else 0)
    let spent := w_acc + eff
    spent = pulled + 64_161 ∧ spent > pulled) ∧
  (∀ {U_lp U_wal U_esc dx du gas proto : Rat},
    0 < gas → 0 ≤ proto →
    let C := U_lp + U_wal + U_esc
    let U_lp' := U_lp + dx
    let U_wal' := U_wal - dx + du - gas
    let U_esc' := U_esc - du - proto
    let C' := U_lp' + U_wal' + U_esc'
    C' = C - gas - proto ∧ C' < C)

end Bounty
