# ToroSOL v2 Proof Index (5-Layer Recursive Dependency Ladder)

Lean `4.36.0` (commit `611c117bfaf7`), `Std` only (zero Mathlib), `leanclient.app` free model-proof format (`0 SOL`, `2` off-chain sigs per bundle). Total: **163 unique theorems** across 6 bundles (`146` domain in `Bounty.Target` + `17` `RatHelpers` lemmas). Model proofs only: zero sBPF bytecode-equivalence claims.

```mermaid
flowchart TD
    L0["L0: Exact Arithmetic & Extremes (36 theorems)"] --> L1["L1: Slot Ratchet, Epoch & Orca Knobs (36 theorems)"]
    L1 --> L2["L2: Sovereign-State & Mint-Capacity Extremes (19 theorems)"]
    L2 --> L3["L3: Inductive Multi-Step Traces & Keeper Policy (47 theorems)"]
    L3 --> L4["L4: cascades.md Complete-Graph & NetLedger (25 theorems)"]
```

## Layer 0: Exact Arithmetic & Extremes (`36` theorems, depends on Lean `Std`)
| Theorem | Plain-English Guarantee | Bundle | Omission |
| - | - | - | - |
| `rat_natCast_lt` .. `rat_lt_of_pow4_lt_pow4` (17) | Exact rational casting, division, square, and 4th-power order lemmas | `stage0_fee_math_and_nav` | Idealized `Rat` (not IEEE float) |
| `denom_pos` .. `be2Mult_eq_one_add_be2Bps` (7) | Exact single-leg and double-leg multiplicative T22 break-even algebra | `stage0_fee_math_and_nav` | Excludes lamport rounding |
| `be1Bps_gt_linear` .. `be2Bps_superadditive` (6) | Proves linear triggers undershoot multiplicative break-even and patched formula clears it | `stage0_fee_math_and_nav` | Model formula only |
| `launch_muleta_maxWithFee_solvency_general`, `launch_muleta_maxWithFee_solvency` (2) | Ceiling-fee `maxIn - fee >= amt` prevents T22 shortfalls for all `t22 < 10_000` | `stage0_fee_math_and_nav` | Assumes integer math without overflow |
| `t22_zero_and_one_extremes`, `t22_u64_u128_max_extremes` (2) | `t22FeeCeil` exact at `0`, `1`, `u64::MAX`, `u128::MAX`, `1000`, `10000` bps | `stage0_extremes_and_capacity` | No sBPF u128 ABI model |
| `t22_fee_le_amount`, `t22_hard_ceiling_10pct_bound` (2) | Ceiling fee never exceeds `amt`; at `<= 1000` bps satisfies `10 * fee <= amt + 9` | `stage0_extremes_and_capacity` | Model only |

## Layer 1: Slot Ratchet/Decay, Epoch Transitions & Orca Dynamic Knobs (`36` theorems, depends on L0)
| Theorem | Plain-English Guarantee | Bundle | Omission |
| - | - | - | - |
| `keeper_bands_strictly_exceed_breakeven` .. `launch_muleta_waver_exceeds_breakeven` (5) | Resting bands exceed break-even and stay below surge chase for `150..500` bps | `stage0_fee_math_and_nav` | Off-chain pricing model |
| `capture_ratio_monotonic_in_t22`, `epoch1104_capture_and_burn_gain` (2) | Higher `t22` strictly raises fee capture ratio `t/(t+e)` | `stage0_fee_math_and_nav` | Excludes volume elasticity |
| `recursive_depth2_hurdle_and_ep1104_drop`, `stacked_nav_lift_superadditive`, `ep1103_withdrawal_cliff_drop` (3) | Exact depth-2 unwrap hurdle, super-additive NAV lift, and Epoch 1103 exit drop | `stage0_fee_math_and_nav` | Model only |
| `valid_config_bounds` .. `slot_decay_resets_to_zero`, `window_decay_resets_to_zero` (6) | `SlotReferenceFee` ratchets monotonically to cap, resets to `0` on new slot/window | `stage0_slot_ref_and_fee_levers` | No live RPC clock |
| `calculateFeeAt_le_amount`, `calculateFeeAt_ceil_exact`, `dust_never_griefs_global_or_dest`, `quieter_side_bounds_fee` (4) | Exact ceiling fee, dust cannot bump global/victim counters, quieter side sets rate | `stage0_slot_ref_and_fee_levers` | No runtime account borrow |
| `all_presets_valid_and_bounded`, `most_aggro_third_ref_witness` (2) | `Chill`/`Balanced`/`MostAggro` pass `validate`; 3rd same-slot hit = `135` bps | `stage0_slot_ref_and_fee_levers` | Preset constants only |
| `ceiling_monotonically_nonincreasing`, `auto_twap_step_bounded`, `deposit_fee_zero_default` (3) | Ceiling only tightens, `AutoTwap` stays in `[min, max]`, direct deposit fee = `0` | `stage0_slot_ref_and_fee_levers` | No TWAP wrap-around |
| `orca_fee_rate_bounded_step`, `orca_protocol_fee_rate_bounded_step` (2) | Orca pool `fee_rate` and protocol fee stay within caps and step bounds | `stage0_slot_ref_and_fee_levers` | No unix timestamp drift |
| `epoch_boundary_switch`, `slot_gap_decay_extremes` (2) | Exact `older`/`newer` switch at epoch boundary; `0` and `u64::MAX` slot gaps decay to `1` | `stage0_extremes_and_capacity` | Model only |
| `orca_fee_rate_capped`, `orca_fee_rate_extremes`, `orca_proto_rate_capped`, `orca_proto_rate_extremes` (4) | Dynamic Orca knobs bounded `0..60_000` (`600 bps`) and `0..2_500` (`25%`) at `volAcc = 0, u64::MAX` | `stage0_extremes_and_capacity` | `SetAdaptiveFeeConstants` resets vol |
| `reposition_exact_net_identity`, `reposition_hardcoded_975_shortfall`, `t_lst3_triple_hurdle_dominates_linear` (3) | Exact integer net identity after T22 fee and 3-factor multiplicative hurdle gap | `stage0_clmm_and_sanctum` | Model only |

## Layer 2: Sovereign-State & Mint-Capacity Extremes (`19` theorems, depends on L0 + L1)
| Theorem | Plain-English Guarantee | Bundle | Omission |
| - | - | - | - |
| `split_60_40_conservation`, `burn_and_redeem_strictly_increases_nav`, `crank_60_40_strictly_increases_nav` (3) | Zero dust lost in 60/40 split; floor-division burn+redeem strictly raises NAV | `stage0_fee_math_and_nav` | Assumes `burn > 0`, `burn+redeem < S` |
| `keeper_mint_withheld_threshold_conservation`, `keeper_mint_withheld_sev1_witness`, `self_arb_consolidated_conservation` (3) | Matching withheld thresholds conserve tokens; self-arb cannot mint underlying | `stage0_fee_math_and_nav` | Model only |
| `renounced_zero_eoa_override`, `orca_protocol_fee_split_conservation`, `orca_config_pda_zero_eoa_override` (3) | Renounced/PDA authorities reject EOA overrides; Orca protocol fee splits with 0 loss | `stage0_slot_ref_and_fee_levers` | No BPF PDA signer proof |
| `burn_pol_split_conservation`, `burn_pol_split_extremes` (2) | `burn + pol = collected` at `0`, `1`, and `u64::MAX` (`60%`, `90%`) | `stage0_extremes_and_capacity` | Model only |
| `empty_vault_redeem`, `single_unit_dust_redeem`, `total_last_exit_redeem`, `redeem_conservation` (4) | Safe empty, 1-unit dust, and last-exit redemption conserving reserve and supply | `stage0_extremes_and_capacity` | No StakePool stake queue |
| `mint_capacity_zero_refuses`, `mint_capacity_one_boundary`, `mint_capacity_u64_max_clamped`, `frozen_or_pda_blocks_eoa_override` (4) | Capacity `0`, `1`, `u64::MAX` refuse/clamp safely; frozen/PDA blocks EOA override | `stage0_extremes_and_capacity` | No CPI runtime model |

Note: Layer totals deduplicate across owning bundles: L0 (`36`) + L1 (`36`) + L2 (`19`) + L3 (`47`) + L4 (`25`) = **163** unique Lean `4.36.0` theorems.

## Layer 3: Inductive Multi-Step Traces, CLMM/Sanctum & Keeper Policy (`47` theorems, depends on L0..L2)
| Theorem | Plain-English Guarantee | Bundle | Omission |
| - | - | - | - |
| `trace_mint_redeem_conservation` | Induction over arbitrary `List VaultOp`: capacity, reserve+paidOut=deposited, and authority flags preserved | `stage0_extremes_and_capacity` | Model trace only |
| `trace_burn_pol_split_sum` | Induction over arbitrary fee sequence: `sum(burn) + sum(pol) = sum(collected)` | `stage0_extremes_and_capacity` | Model trace only |
| `trace_slot_ref_never_exceeds_cap` | Induction over arbitrary `(amt, slot)` stream: `fee <= amt` and `count >= 1` at every step | `stage0_extremes_and_capacity` | Model trace only |
| `trace_adaptive_orca_never_exceeds_cap` | Induction over arbitrary `volAcc` stream: adaptive `fee_rate <= 60_000` at every step | `stage0_extremes_and_capacity` | Model trace only |
| `clmm_fourth_root_denominator_gap` .. `batched_fleet_harvest_dominance` (10) | Tight-vs-wide CLMM `> 2x` liquidity, Deadzone `0.255 SOL` headroom, batched harvest | `stage0_clmm_and_sanctum` | Idealized continuous ticks |
| `launchMuletaStep_eq_mul` .. `compact_emergency_pulled_sol_cap_breach` (11) | Launch-Muleta decay/non-decay, zero-counter-liq, drain ratio, emergency cap fix | `stage0_clmm_and_sanctum` | Off-chain policy model |
| `decision_compactEmergency` .. `anti_deadlock_compact_emergency_witness` (22) | Full anti-deadlock, disjointness, cross-cooldown, post-replenish zero-ping-pong + overlap counterexample | `stage0_keeper_inventory` | No RPC staleness or tx inclusion |

## Layer 4: `cascades.md` Complete-Graph Induction & `NetLedger` (`25` theorems, depends on L0..L3)
| Theorem | Plain-English Guarantee | Bundle | Omission |
| - | - | - | - |
| `poolCount_equal_formula`, `poolCount_unequal_formula` (2) | `P = Mm(Mm-1)/2` and `P = N(N-1)/2` exact complete-graph counts | `stage1_cascades_model` | Complete graph assumed funded |
| `triangleProfit_eq_sub_sq` .. `target_leg_volumes` (6) | Unique maximizer `q* = Dr/3`, `2/3` contraction, finite telescoping sum, `5/2/4` legs | `stage1_cascades_model` | Local quadratic approx |
| `equal_family_V_T_B`, `cascade_doubles_direct_taxVol`, `burn_remainder_sq_bound` (3) | `V`, `T` (`2x` direct), `B_1`, quantitative `|f*T_f - f*T_0| <= C*f^2` | `stage1_cascades_model` | `O(f^2)` not numeric error at `1e-6` |
| `grossYield_scale_invariant` .. `realizable_fixed_mean_shock` (7) | Scale invariance, `Y_M` step `> 0`, gap to `4f*kappa*n*mu/(n+1)`, width `< 3*mu` | `stage1_cascades_model` | Comparable scenarios, not literal append |
| `grossYield_fixedSpread`, `yieldFixedSpread_step_neg`, `yield_snoc_gt_iff` (3) | Fixed-spread yield strictly falls; exact `G(v) > S_M*(2mM+m-1)/(M*(mM-1))` iff | `stage1_cascades_model` | Feasible schedule only |
| `unequal_family_V_T_exact`, `tables_section3_and_section4_exact` (2) | Unequal-family `V_ab`, `T_ab` and exact Section 3/4 table verification (`< 0.0005`) | `stage1_cascades_model` | Idealized equal range depth `D` |
| `netLedger_honest_bounds` (1) | Separates burn+LP fees vs LVR; burn-only permanent shock `< 0`; gas threshold; zero-sum | `stage1_cascades_model` | Gross burn != consolidated net profit |
| `cascades_boundary_extremes` (1) | `S_M = 0 -> V=T=B=0` (no free burn), `n=0`, `n=1`, `f=0`, `G(v)=thr` fails strict gate | `stage1_cascades_model` | No perpetual-motion claim |
