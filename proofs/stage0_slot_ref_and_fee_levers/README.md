# Stage 0: SlotReferenceFee Ratchet/Decay and Fee-Lever Hard Ceilings

Model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, Lean `4.36.0` commit `611c117bfaf7`, `Std` only, zero Mathlib).

## Scope
Faithful Lean `4.36.0` `Std` model of the deterministic real-time fee mechanics in `staccDOTsol/toro-protocol` (`5bd3acb94987ab4b80af888efb6fca171bbe2acf`, `crates/toro-common/src/{slot_reference_fee,fee_lever}.rs`).
Covers 20 unique Lean theorems (16 SlotReferenceFee/FeeLever + 4 Orca PDA config invariants) proving:
1. Valid `SlotReferenceFeeConfig` enforces `floor <= cap <= 10_000` bps on both fast and slow schedules.
2. Quadratic repetition ratchet `schedule_bps` is bounded by `min cap 10_000`, equals `0` for casual actors (`n <= free`), and is monotone non-decreasing in `n`.
3. Deterministic real-time decay: advancing to any new slot resets global count and actor slot count to `1` (`fast_bps = 0`), and advancing to any new slow window resets `window_count` to `1 <= 16` (`slow_bps = 0`).
4. Ceiling fee calculation `ceil(amount * bps / 10_000)` never exceeds `amount` and satisfies exact ceiling lower/upper bounds.
5. Anti-dust griefing protection: transfers strictly below `min_reference_amount` leave global `(slot, count)` and destination `ActorRefState` byte-for-byte unchanged and charge `fast_bps = 0`.
6. Quieter-side rule `min(src_ordinal, dst_ordinal)` ensures a busy counterparty cannot inflate a quieter actor's ordinal past its own.
7. All three `AggroPreset` tiers (`Chill`, `Balanced`, `MostAggro`) pass `validate`, and `MostAggro` ratchets the 3rd same-slot reference to `15 * 3^2 = 135` bps.
8. Fee-lever ceiling monotonicity (`max_bps' <= max_bps <= 10_000`), zero discretionary EOA override once renounced (`creator_authority = 0` or PDA-locked), deterministic `AutoTwap` step bounds (`min_bps <= next <= max_bps` and step `<= max_step_bps`), and `0` bps default direct deposit fee (`100%` credited).
9. Orca PDA config invariants: immutable burn/POL split conservation on collected protocol fees, bounded pool `fee_rate` (`<= 60_000`, `600 bps`) and protocol fee rate steps, and zero EOA override once `fee_authority` and `collect_protocol_fees_authority` point to the PDA.

## Honest Omissions
- **Model proof only**: does not prove Rust source or sBPF bytecode equivalence, PDA signer derivation in the Solana runtime, `u128` overflow traps in other instructions, or `TwapRingBuffer` cumulative timestamp wrap-around.
- `program` in `bounty.json` is `null` until ToroSOL v2 is deployed, hash-verified, and frozen (`upgrade_authority = null`).
