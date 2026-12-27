/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 0
  Arithmetic, Orca Dynamic-Fee, Sovereign-State, and Mint-Capacity Extremes.
-/
import Bounty
import Solution.ExtremesAndCapacity

open ToroFormal.ExtremesProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨t22_zero_and_one_extremes,
   t22_u64_u128_max_extremes,
   t22_fee_le_amount,
   t22_hard_ceiling_10pct_bound,
   epoch_boundary_switch,
   slot_gap_decay_extremes,
   orca_fee_rate_capped,
   orca_fee_rate_extremes,
   orca_proto_rate_capped,
   orca_proto_rate_extremes,
   burn_pol_split_conservation,
   burn_pol_split_extremes,
   empty_vault_redeem,
   single_unit_dust_redeem,
   total_last_exit_redeem,
   redeem_conservation,
   mint_capacity_zero_refuses,
   mint_capacity_one_boundary,
   mint_capacity_u64_max_clamped,
   frozen_or_pda_blocks_eoa_override,
   trace_mint_redeem_conservation,
   trace_burn_pol_split_sum,
   trace_slot_ref_never_exceeds_cap,
   trace_adaptive_orca_never_exceeds_cap⟩

end Solution
