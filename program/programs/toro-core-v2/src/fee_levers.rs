//! Unified zero-copy `#![no_std]` `FeeLever` + `TwapRingBuffer` + 3-tier
//! `AggroPreset` (`Chill`, `Balanced`, `MostAggro`) wrapper for `toro-core-v2`.
//!
//! Strictly enforces `FeeLeverMode::AutoTwap` with `ZERO_CREATOR` so fees ratchet
//! up with volatility/use and decay down in calm deterministically with zero EOA override.

use anchor_lang::prelude::*;
pub use toro_common::fee_lever::{
    AggroPreset, FeeCrankOutcome, FeeLever, FeeLeverMode, PodU128, TwapRingBuffer, TwapSnapshot,
    T22_SET_FEE_DEADBAND_BPS, TWAP_RING_LEN, ZERO_CREATOR,
};

use crate::state::ToroError;

#[inline]
pub fn map_lever_err(e: ProgramError) -> Error {
    match e {
        ProgramError::ArithmeticOverflow => ToroError::MathOverflow.into(),
        _ => ToroError::InvalidBps.into(),
    }
}

#[inline]
pub fn parse_preset(preset: u8) -> Result<AggroPreset> {
    AggroPreset::try_from_u8(preset).map_err(|_| ToroError::InvalidAggroPreset.into())
}

#[inline]
pub fn record_twap_observation(
    ring: &mut TwapRingBuffer,
    spot_price_x64: u128,
    floor_price_x64: u128,
    fee_volume_delta: u64,
    now_ts: i64,
    now_slot: u64,
) -> Result<TwapSnapshot> {
    if ring.obs_count > 0 {
        let head = (ring.head_idx as usize) % TWAP_RING_LEN;
        if now_ts < ring.observations[head].timestamp {
            return Err(ToroError::NonMonotonicTimestamp.into());
        }
    }
    ring.record_observation(
        spot_price_x64,
        floor_price_x64,
        fee_volume_delta,
        now_ts,
        now_slot,
    )
    .map_err(map_lever_err)
}
