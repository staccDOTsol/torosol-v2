/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 1 `cascades.md`
  multifamily complete-graph pure-Std model (24 unique theorems).
-/
import Bounty
import Solution.CascadesModel

open ToroFormal.CascadesStdProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨poolCount_equal_formula,
   poolCount_unequal_formula,
   @triangleProfit_eq_sub_sq,
   @triangleProfit_eq_opt_iff,
   @residualSeq_step_from_trade,
   residualSeq_closed,
   @partialTradeSum_exact,
   target_leg_volumes,
   equal_family_V_T_B,
   cascade_doubles_direct_taxVol,
   @burn_remainder_sq_bound,
   @grossYield_scale_invariant,
   @grossYield_eq_yieldFixedMu,
   @yieldFixedMu_step_diff,
   @yieldFixedMu_step_pos,
   @yieldFixedMu_lt_limit_and_gap,
   sum_pair_diff_nat_exact,
   @realizable_fixed_mean_shock,
   @grossYield_fixedSpread,
   @yieldFixedSpread_step_neg,
   @yield_snoc_gt_iff,
   unequal_family_V_T_exact,
   tables_section3_and_section4_exact,
   netLedger_honest_bounds,
   cascades_boundary_extremes⟩

end Solution
