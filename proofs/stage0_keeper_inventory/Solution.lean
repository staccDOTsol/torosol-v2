/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 0 Keeper Inventory.
-/
import Bounty
import Solution.KeeperInventory

open ToroFormal.KeeperInventoryProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨decision_compactEmergency,
   decision_walletOnlyRelief,
   decision_targetSolLam,
   decision_minAskToro,
   decision_minToroForReplenish,
   @restock_eligible_bounds,
   @replenish_eligible_extract,
   @emergency_target_cap_lt_tier1a,
   @disjoint_compact_emergency_vs_tier1a,
   @minToroForReplenish_ge_135M_of_not_emergency,
   @disjoint_normal_mode_vs_tier1a,
   @keeper_coupling_excludes_critically_starved,
   main_simultaneous_disjointness_theorem,
   wallet_only_uncoupled_overlap_counterexample,
   @minAskToro_ge_120M_of_not_emergency,
   @post_replenish_normal_zero_pingpong,
   @withdraw_sol_post_native_bound,
   @post_replenish_emergency_zero_pingpong,
   emergency_nav15_boundary_sharp,
   @cross_cooldown_immediate_zero_pingpong,
   anti_deadlock_2026_12_01_witness,
   anti_deadlock_compact_emergency_witness⟩

end Solution
