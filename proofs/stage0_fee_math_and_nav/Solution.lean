/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 0 Epoch Fee Math,
  60/40 NAV Monotonicity, and T22 Conservation.
-/
import Bounty
import Solution.EpochFeeMath
import Solution.T22Flywheel

open ToroFormal.EpochFeeMathProofs
open ToroFormal.T22FlywheelProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨@denom_pos,
   @be1Mult_pos,
   @be1Mult_ge_one,
   @be1Mult_gt_one,
   @be1Mult_strict_mono,
   @be1Mult_eq_one_add_be1Bps,
   @be2Mult_eq_one_add_be2Bps,
   @keeper_bands_strictly_exceed_breakeven,
   @resting_spot_below_surge_chase,
   epoch1104_all_key_rates_safe,
   @muleta_walk_strictly_exceeds_breakeven,
   @launch_muleta_waver_exceeds_breakeven,
   split_60_40_conservation,
   @burn_and_redeem_strictly_increases_nav,
   @crank_60_40_strictly_increases_nav,
   @be1Bps_gt_linear,
   @linear_undershoot_iff,
   @linear_most_aggro_trig_undershoots_from_280,
   linear_underestimates_multiplicative_breakeven,
   @patched_multiplicative_triggers_strictly_above_breakeven,
   @be2Bps_superadditive,
   @capture_ratio_monotonic_in_t22,
   epoch1104_capture_and_burn_gain,
   launch_muleta_maxWithFee_solvency_general,
   launch_muleta_maxWithFee_solvency,
   recursive_depth2_hurdle_and_ep1104_drop,
   @stacked_nav_lift_superadditive,
   ep1103_withdrawal_cliff_drop,
   keeper_mint_withheld_threshold_conservation,
   keeper_mint_withheld_sev1_witness,
   @self_arb_consolidated_conservation⟩

end Solution
