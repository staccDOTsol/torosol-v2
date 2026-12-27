//! `toro-core-v2`, Compact immutable Anchor v2 (Pinocchio) core program for ToroSOL v2.
//!
//! Stage 0 core + Stage 2-ready PR #694 vault wrapper:
//! - Native Token-2022 transfer-fee PDA authorities (`transferFeeConfigAuthority` +
//!   `withdrawWithheldAuthority` = immutable PDAs, `freezeAuthority = None`, hard ceiling).
//! - Zero discretionary EOA override (all `FeeLever`s run strictly in `AutoTwap` mode with
//!   `ZERO_CREATOR`, `creator_harvest_bps = 0`, zero `authority` admin field).
//! - Preserves deterministic real-time slot ratchet/decay (`TwapRingBuffer` lag-integrated
//!   TWAP + PR #1508 `SlotReferenceFee` dual quadratic repetition ratchet).
//! - `0%` default deposit/launch/wrap fee and `solWithdrawAuthority == None`.
//! - Atomic `burn / POL` conservation split with rounding dust always favoring `burn`.

#![cfg_attr(not(feature = "idl-build"), no_std)]

use anchor_lang::prelude::*;

pub mod cpi;
pub mod fee_levers;
pub mod launchpad;
pub mod orca_fees;
pub mod slot_ref_fee;
pub mod state;
#[cfg(feature = "vault-wrap")]
pub mod vault_wrap;

#[allow(ambiguous_glob_reexports)]
pub use launchpad::*;
#[allow(ambiguous_glob_reexports)]
pub use orca_fees::*;
#[cfg(feature = "vault-wrap")]
#[allow(ambiguous_glob_reexports)]
pub use vault_wrap::*;

// Single configurable placeholder build-input slot:
// base58(b"TOROSOL_V2_PLACEHOLDER_DO_NOT_TX"), no private key exists.
// Replace via scripts/set_program_id.py <PUBKEY> and config/build.json before deploy.
declare_id!("54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC");

#[program]
pub mod toro_core_v2 {
    use super::*;

    #[discrim = 0]
    pub fn init_config(
        ctx: &mut Context<InitConfig>,
        protocol_fee_bps: u16,
        crank_tip_bps: u16,
        burn_share_bps: u16,
        aggro_preset: u8,
    ) -> Result<()> {
        launchpad::handle_init_config(
            ctx,
            protocol_fee_bps,
            crank_tip_bps,
            burn_share_bps,
            aggro_preset,
        )
    }

    #[discrim = 1]
    pub fn register_lst(
        ctx: &mut Context<RegisterLst>,
        aggro_preset: u8,
        burn_share_bps: u16,
        min_harvest_threshold: u64,
        min_crank_cooldown_secs: u32,
    ) -> Result<()> {
        launchpad::handle_register_lst(
            ctx,
            aggro_preset,
            burn_share_bps,
            min_harvest_threshold,
            min_crank_cooldown_secs,
        )
    }

    #[discrim = 2]
    pub fn deposit_sol(
        ctx: &mut Context<DepositSol>,
        lamports: u64,
        min_lst_out: u64,
    ) -> Result<()> {
        launchpad::handle_deposit_sol(ctx, lamports, min_lst_out)
    }

    #[discrim = 3]
    pub fn withdraw_sol(
        ctx: &mut Context<WithdrawSol>,
        lst_amount: u64,
        min_sol_out: u64,
    ) -> Result<()> {
        launchpad::handle_withdraw_sol(ctx, lst_amount, min_sol_out)
    }

    #[discrim = 4]
    pub fn crank_harvest_and_burn(
        ctx: &mut Context<CrankHarvestAndBurn>,
        min_torosol_burned: u64,
    ) -> Result<()> {
        launchpad::handle_crank_harvest_and_burn(ctx, min_torosol_burned)
    }

    #[discrim = 5]
    pub fn crank_lst_fee_lever(ctx: &mut Context<CrankLstFeeLever>) -> Result<()> {
        launchpad::handle_crank_lst_fee_lever(ctx)
    }

    #[discrim = 6]
    pub fn crank_epoch_stake_pool(ctx: &mut Context<CrankEpochStakePool>) -> Result<()> {
        launchpad::handle_crank_epoch_stake_pool(ctx)
    }

    #[discrim = 7]
    pub fn init_actor_ref(ctx: &mut Context<InitActorRef>, scope: Address) -> Result<()> {
        launchpad::handle_init_actor_ref(ctx, scope)
    }

    #[discrim = 8]
    pub fn burn_to_torosol_sink(
        ctx: &mut Context<BurnToToroSolSink>,
        lamports: u64,
        min_torosol_burned: u64,
    ) -> Result<()> {
        launchpad::handle_burn_to_torosol_sink(ctx, lamports, min_torosol_burned)
    }

    #[discrim = 9]
    pub fn accept_stake_pool_manager(
        ctx: &mut Context<AcceptStakePoolManager>,
    ) -> Result<()> {
        launchpad::handle_accept_stake_pool_manager(ctx)
    }

    #[cfg(feature = "vault-wrap")]
    #[discrim = 10]
    pub fn create_wrap_vault(
        ctx: &mut Context<CreateWrapVault>,
        vault_id: u64,
        aggro_preset: u8,
        burn_share_bps: u16,
        crank_tip_bps: u16,
        min_initial_wrap: u64,
        min_harvest_threshold: u64,
    ) -> Result<()> {
        vault_wrap::handle_create_wrap_vault(
            ctx,
            vault_id,
            aggro_preset,
            burn_share_bps,
            crank_tip_bps,
            min_initial_wrap,
            min_harvest_threshold,
        )
    }

    #[cfg(feature = "vault-wrap")]
    #[discrim = 11]
    pub fn wrap(
        ctx: &mut Context<WrapTokens>,
        amount: u64,
        min_wrapped_out: u64,
    ) -> Result<()> {
        vault_wrap::handle_wrap(ctx, amount, min_wrapped_out)
    }

    #[cfg(feature = "vault-wrap")]
    #[discrim = 12]
    pub fn unwrap(
        ctx: &mut Context<UnwrapTokens>,
        amount: u64,
        min_unwrapped_out: u64,
    ) -> Result<()> {
        vault_wrap::handle_unwrap(ctx, amount, min_unwrapped_out)
    }

    #[cfg(feature = "vault-wrap")]
    #[discrim = 13]
    pub fn crank_wrap_harvest_and_burn(
        ctx: &mut Context<CrankWrapHarvestAndBurn>,
    ) -> Result<()> {
        vault_wrap::handle_crank_wrap_harvest_and_burn(ctx)
    }

    #[cfg(feature = "vault-wrap")]
    #[discrim = 14]
    pub fn crank_wrap_fee_lever(ctx: &mut Context<CrankWrapFeeLever>) -> Result<()> {
        vault_wrap::handle_crank_wrap_fee_lever(ctx)
    }

    #[discrim = 15]
    pub fn init_orca_pool_lever(
        ctx: &mut Context<InitOrcaPoolLever>,
        aggro_preset: u8,
    ) -> Result<()> {
        orca_fees::handle_init_orca_pool_lever(ctx, aggro_preset)
    }

    #[discrim = 16]
    pub fn crank_orca_fee_rates(ctx: &mut Context<CrankOrcaFeeRates>) -> Result<()> {
        orca_fees::handle_crank_orca_fee_rates(ctx)
    }

    #[discrim = 17]
    pub fn collect_orca_protocol_fees(
        ctx: &mut Context<CollectOrcaProtocolFees>,
    ) -> Result<()> {
        orca_fees::handle_collect_orca_protocol_fees(ctx)
    }
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;
    use crate::state::{
        ProtocolConfig, MAX_BURN_SHARE_BPS_V2, MIN_BURN_SHARE_BPS_V2,
    };
    use toro_common::{
        AggroPreset, FeeLever, FeeLeverMode, SlotReferenceFeeConfig, TwapRingBuffer,
        MAX_T22_TRANSFER_FEE_BPS, Q64, T22_SET_FEE_DEADBAND_BPS, TORO_PROTOCOL_PROGRAM_ID,
        ZERO_CREATOR,
    };

    #[test]
    fn program_id_matches_common_constant() {
        assert_eq!(crate::ID, TORO_PROTOCOL_PROGRAM_ID);
        assert_ne!(crate::ID, Address::default());
    }

    #[test]
    fn immutable_config_has_zero_eoa_authority_and_hard_bounds() {
        let mut cfg = unsafe { core::mem::zeroed::<ProtocolConfig>() };
        let dummy = Address::new_from_array([1u8; 32]);
        cfg.init_immutable(
            dummy,
            dummy,
            dummy,
            1_000,
            50,
            6_000,
            AggroPreset::MostAggro,
            255,
            254,
            1_000,
            100,
        )
        .unwrap();
        assert_eq!(cfg.burn_share_bps, 6_000);
        assert_eq!(cfg.add_liq_share_bps, 4_000);
        assert_eq!(cfg.protocol_fee_lever.mode, FeeLeverMode::AutoTwap as u8);
        assert!(cfg.protocol_fee_lever.is_renounced());
        assert_eq!(cfg.protocol_fee_lever.creator, ZERO_CREATOR);
        assert!(cfg
            .protocol_fee_lever
            .creator_set_bps(&[7u8; 32], 1_200)
            .is_err());

        // Reject out-of-range burn share or excessive crank tip.
        assert!(cfg
            .init_immutable(dummy, dummy, dummy, 1_000, 50, 4_999, AggroPreset::Balanced, 255, 254, 1_000, 100)
            .is_err());
        assert!(cfg
            .init_immutable(dummy, dummy, dummy, 1_000, 50, 9_001, AggroPreset::Balanced, 255, 254, 1_000, 100)
            .is_err());
        assert!(cfg
            .init_immutable(dummy, dummy, dummy, 1_000, 251, 6_000, AggroPreset::Balanced, 255, 254, 1_000, 100)
            .is_err());
        assert!(cfg
            .init_immutable(dummy, dummy, dummy, 5_001, 50, 6_000, AggroPreset::Balanced, 255, 254, 1_000, 100)
            .is_err());
    }

    #[test]
    fn atomic_conservation_split_preserves_every_atom_with_zero_creator_cut() {
        for total in [1u64, 7, 999, 1_003, 1_000_007, 999_999_999] {
            for burn_bps in [MIN_BURN_SHARE_BPS_V2, 6_000u16, 7_500, MAX_BURN_SHARE_BPS_V2] {
                let wf =
                    launchpad::compute_v2_conservation_split(total, 1_000, 50, burn_bps).unwrap();
                assert_eq!(wf.creator_share, 0);
                let sum = wf.protocol_fee + wf.crank_tip + wf.burn_amount + wf.add_liq_amount;
                assert_eq!(sum, total, "conservation violated for total={total}, burn_bps={burn_bps}");
                // Rounding dust always goes to burn.
                let rem = total - wf.protocol_fee - wf.crank_tip;
                let expected_pol =
                    ((u128::from(rem) * u128::from(10_000 - burn_bps)) / 10_000) as u64;
                assert_eq!(wf.add_liq_amount, expected_pol);
                assert_eq!(wf.burn_amount, rem - expected_pol);
            }
        }
    }

    #[test]
    fn autotwap_ratchet_decay_and_hard_ceiling_preserved() {
        for preset in [AggroPreset::Chill, AggroPreset::Balanced, AggroPreset::MostAggro] {
            let mut lever = FeeLever::from_preset_t22(preset, FeeLeverMode::AutoTwap, ZERO_CREATOR);
            assert!(lever.is_renounced());
            assert!(lever.max_bps <= MAX_T22_TRANSFER_FEE_BPS);
            let mut ring = TwapRingBuffer::default();
            ring.init_from_preset(preset, Q64, 1_000, 100).unwrap();

            // Same-slot flash manipulation is ignored.
            let s0 = ring.record_observation(Q64 * 2, Q64, 1_000, 1_030, 100).unwrap();
            assert!(!s0.observed);

            // First valid observation records lagged spot spike with zero immediate TWAP jump.
            let s1 = ring.record_observation(Q64 * 2, Q64, 1_000, 1_020, 120).unwrap();
            assert!(s1.observed);
            assert_eq!(s1.twap_vol_bps, 0);

            // Sustained volatility ratchets UP but never exceeds hard ceiling.
            let mut ts = 1_040i64;
            let mut slot = 160u64;
            for _ in 0..8 {
                let s = ring.record_observation(Q64 * 2, Q64, 1_000, ts, slot).unwrap();
                let out = lever
                    .apply_twap_snapshot_with_deadband(&s, T22_SET_FEE_DEADBAND_BPS)
                    .unwrap();
                assert!(out.new_bps >= lever.min_bps && out.new_bps <= lever.max_bps);
                ts += 20;
                slot += 40;
            }
            let peaked = lever.current_bps;
            assert!(peaked > lever.min_bps);

            // Returning to calm past the full TWAP window (max 900s on Chill) decays fee smoothly down.
            for _ in 0..60 {
                let s = ring.record_observation(Q64, Q64, 0, ts, slot).unwrap();
                let out = lever
                    .apply_twap_snapshot_with_deadband(&s, T22_SET_FEE_DEADBAND_BPS)
                    .unwrap();
                assert!(out.new_bps >= lever.min_bps && out.new_bps <= lever.max_bps);
                ts += 20;
                slot += 40;
            }
            assert!(
                lever.current_bps < peaked,
                "preset={preset:?}: expected decay below {peaked}, got {}",
                lever.current_bps
            );
        }
    }

    #[test]
    fn slot_reference_fee_protects_casual_users_and_ratchets_repeat_bots() {
        let mut cfg = SlotReferenceFeeConfig::from_preset(AggroPreset::MostAggro);
        let mut human = toro_common::ActorRefState::default();
        let q1 = slot_ref_fee::apply_single_actor_reference(&mut cfg, &mut human, 100_000, 500).unwrap();
        let q2 = slot_ref_fee::apply_single_actor_reference(&mut cfg, &mut human, 100_000, 500).unwrap();
        assert_eq!(q1.fee_amount, 0);
        assert_eq!(q2.fee_amount, 0);

        let q3 = slot_ref_fee::apply_single_actor_reference(&mut cfg, &mut human, 100_000, 500).unwrap();
        let q4 = slot_ref_fee::apply_single_actor_reference(&mut cfg, &mut human, 100_000, 500).unwrap();
        assert!(q3.fee_amount > 0);
        assert!(q4.fee_amount > q3.fee_amount);
        assert!(q4.effective_bps <= cfg.cap_basis_points);
    }

    #[cfg(feature = "vault-wrap")]
    #[test]
    fn pr694_floor_monotonicity_guard() {
        assert!(vault_wrap::assert_floor_monotonic(100_000, 100_000, 150_001, 100_000).is_ok());
        assert!(vault_wrap::assert_floor_monotonic(150_001, 100_000, 150_751, 100_499).is_ok());
        assert!(vault_wrap::assert_floor_monotonic(150_001, 100_000, 149_999, 100_000).is_err());
    }

    #[test]
    fn orca_protocol_fee_lever_and_config_parser() {
        for preset in [AggroPreset::Chill, AggroPreset::Balanced, AggroPreset::MostAggro] {
            let pf = orca_fees::orca_pool_fee_lever_from_preset(preset);
            assert!(pf.is_renounced());
            assert_eq!(pf.mode, FeeLeverMode::AutoTwap as u8);
            assert_eq!(pf.min_bps, 0);
            assert_eq!(pf.base_bps, 0);
            assert_eq!(pf.max_bps, state::MAX_ORCA_FEE_RATE);
            let l = orca_fees::orca_protocol_fee_lever_from_preset(preset);
            assert!(l.is_renounced());
            assert_eq!(l.mode, FeeLeverMode::AutoTwap as u8);
            assert_eq!(l.min_bps, 0);
            assert_eq!(l.base_bps, 0);
            assert_eq!(l.max_bps, orca_fees::ORCA_MAX_PROTOCOL_FEE_RATE);
        }
        let mut raw = [0u8; orca_fees::WHIRLPOOLS_CONFIG_LEN];
        raw[0..8].copy_from_slice(&toro_common::WHIRLPOOLS_CONFIG_DISC);
        raw[8..40].copy_from_slice(&[0xAA; 32]);
        raw[40..72].copy_from_slice(&[0xBB; 32]);
        let (fa, ca) = orca_fees::parse_whirlpools_config_authorities(&raw).unwrap();
        assert_eq!(fa.to_bytes(), [0xAA; 32]);
        assert_eq!(ca.to_bytes(), [0xBB; 32]);
        assert!(orca_fees::parse_whirlpools_config_authorities(&raw[..64]).is_err());
        assert_eq!(state::MAX_ORCA_FEE_RATE, 60_000);
        assert_eq!(state::MAX_ORCA_PROTOCOL_FEE_RATE, 2_500);
        assert_eq!(state::MINT_CAPACITY, u64::MAX);
    }

    #[test]
    fn extreme_and_sovereign_state_boundaries() {
        // 1-unit atomic split and u64::MAX overflow-safe conservation split.
        let wf1 = launchpad::compute_v2_conservation_split(1, 1_000, 50, 6_000).unwrap();
        assert_eq!(wf1.protocol_fee + wf1.crank_tip + wf1.burn_amount + wf1.add_liq_amount, 1);
        assert_eq!(wf1.burn_amount, 1);
        let wf_max =
            launchpad::compute_v2_conservation_split(u64::MAX, 1_000, 50, 6_000).unwrap();
        assert_eq!(
            u128::from(wf_max.protocol_fee)
                + u128::from(wf_max.crank_tip)
                + u128::from(wf_max.burn_amount)
                + u128::from(wf_max.add_liq_amount),
            u128::from(u64::MAX)
        );
        // Zero harvest split preserves exact zero.
        let wf0 = launchpad::compute_v2_conservation_split(0, 1_000, 50, 6_000).unwrap();
        assert_eq!(wf0.burn_amount + wf0.add_liq_amount + wf0.protocol_fee + wf0.crank_tip, 0);
        // Empty vault and max-capacity supply monotonicity checks.
        #[cfg(feature = "vault-wrap")]
        {
            assert!(vault_wrap::assert_floor_monotonic(0, 0, 0, 0).is_ok());
            assert!(vault_wrap::assert_floor_monotonic(1, 1, 1, 1).is_ok());
            assert!(vault_wrap::assert_floor_monotonic(u64::MAX, u64::MAX, u64::MAX, u64::MAX).is_ok());
        }
    }
}
