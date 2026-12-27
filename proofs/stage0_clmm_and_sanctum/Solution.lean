/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 0 CLMM,
  Deadzone, Sanctum Launch-Muleta, and Red-Team Bounds.
-/
import Bounty
import Solution.ClmmAndDeadzone
import Solution.SanctumAndRedTeam

open ToroFormal.ClmmDeadzoneProofs
open ToroFormal.SanctumRedTeamProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨@clmm_fourth_root_denominator_gap,
   @tight_band_liquidity_gain_midpoint,
   @tight_band_sol_bid_liquidity_gt_2x,
   deadzone_min_profitability_iff,
   deadzone_min_trade_concrete,
   deadzone_headroom_safety,
   @deadzone_presim_filter_necessity,
   @deadzone_presim_filter_net_profit,
   @listSum_filter_eq_zero_of_all_lt,
   batched_fleet_harvest_dominance,
   launchMuletaStep_eq_mul,
   @t_lst1_live_geometric_decay,
   @t_lst1_non_decay_iff,
   @t_lst1_sufficient_alpha,
   @t_lst1_epoch1104_alpha_ge_54_non_decay,
   t_lst1_epoch1104_pHi_ratio_exact,
   @t_lst2_single_sided_zero_counter_liquidity,
   @t_lst2_cross_lst_mint_arb_breakeven_iff,
   @t_lst3_triple_hurdle_dominates_linear,
   t_lst3_epoch1104_arpp_torosol_gap,
   @muleta_principal_drain_epoch1104,
   compact_emergency_pulled_sol_cap_breach.1,
   compact_emergency_pulled_sol_cap_breach.2,
   reposition_exact_net_identity,
   reposition_hardcoded_975_shortfall⟩

end Solution
