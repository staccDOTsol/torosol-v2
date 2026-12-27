/-
  Solution.lean
  Assembles `Solution.target : Bounty.Target` for Stage 0 SlotReferenceFee
  real-time ratchet/decay and FeeLever hard ceilings.
-/
import Bounty
import Solution.SlotRefAndLevers

open ToroFormal.SlotRefLeverProofs

namespace Solution

theorem target : Bounty.Target :=
  ⟨valid_config_bounds,
   scheduleBps_le_cap,
   scheduleBps_free_zero,
   scheduleBps_mono,
   slot_decay_resets_to_zero,
   window_decay_resets_to_zero,
   calculateFeeAt_le_amount,
   calculateFeeAt_ceil_exact,
   dust_never_griefs_global_or_dest,
   quieter_side_bounds_fee,
   all_presets_valid_and_bounded,
   most_aggro_third_ref_witness,
   ceiling_monotonically_nonincreasing,
   renounced_zero_eoa_override,
   auto_twap_step_bounded,
   deposit_fee_zero_default,
   orca_protocol_fee_split_conservation,
   orca_fee_rate_bounded_step,
   orca_protocol_fee_rate_bounded_step,
   orca_config_pda_zero_eoa_override⟩

end Solution
