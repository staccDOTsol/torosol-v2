//! Native PR #1508 `SlotReferenceFee` dual quadratic repetition ratchet wrapper.
//! Casual users on their 1st/2nd reference in a slot pay `0 bps`; repeat same-slot
//! and rapid-window bots pay `floor * n^2` bps routed to the burn sink.

use anchor_lang::prelude::*;
pub use toro_common::slot_reference_fee::{
    evaluate_single_actor, ActorRefState, SlotRefFeeQuote, SlotReferenceFeeConfig,
};

use crate::state::ToroError;

#[inline]
pub fn apply_single_actor_reference(
    config: &mut SlotReferenceFeeConfig,
    actor: &mut ActorRefState,
    pre_fee_amount: u64,
    current_slot: u64,
) -> Result<SlotRefFeeQuote> {
    evaluate_single_actor(config, actor, pre_fee_amount, current_slot)
        .map_err(|_| ToroError::InvalidSlotRefConfig.into())
}
