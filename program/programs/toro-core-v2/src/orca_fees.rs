//! Orca `WhirlpoolsConfig` immutable PDA authority module (`toro-core-v2`).
//!
//! Enables assigning an existing Orca `WhirlpoolsConfig`'s `fee_authority` and
//! `collect_protocol_fees_authority` to ToroSOL v2's immutable PDA
//! (`[ORCA_CONFIG_AUTH_SEED]`), so:
//! 1. `init_orca_pool_lever` binds a Whirlpool with deterministic `AutoTwap` levers
//!    for both `fee_rate` (`0..=60_000 = MAX_ORCA_FEE_RATE`, `6%`) and
//!    `protocol_fee_rate` (`<= 2_500 = MAX_PROTOCOL_FEE_RATE`, 25% of swap fee).
//! 2. `crank_orca_fee_rates` permissionlessly ratchets/decays both rates in real time
//!    from the pool's on-chain `sqrt_price` lag-integrated TWAP (zero EOA override).
//! 3. `collect_orca_protocol_fees` permissionlessly calls Orca `collect_protocol_fees_v2`
//!    (native Token-2022 + Memo + net-of-transfer-fee delta accounting) and routes
//!    `toroSOL` fees through the immutable `burn / POL` conservation split (dust -> burn),
//!    retaining non-`toroSOL` quote fees strictly inside 0-custody PDA vaults.

use anchor_lang::prelude::*;
use toro_common::{
    is_supported_token_program, AggroPreset, FeeLever, FeeLeverConfig, FeeLeverMode,
    ParsedWhirlpool, TwapRingBuffer, MAX_WHIRLPOOL_FEE_RATE, MEMO_PROGRAM_ID,
    ORCA_WHIRLPOOL_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, WHIRLPOOLS_CONFIG_DISC, ZERO_CREATOR,
};

use crate::{
    cpi::{self, addr_eq},
    fee_levers::{map_lever_err, parse_preset, record_twap_observation},
    launchpad::compute_v2_conservation_split,
    state::{
        OrcaFeeRatesCranked, OrcaPoolLever, OrcaProtocolFeesCollected, ProtocolConfig, ToroError,
        ORCA_CONFIG_AUTH_SEED, ORCA_POOL_LEVER_SEED, POL_VAULT_SEED, PROTOCOL_CONFIG_SEED,
    },
};

pub const WHIRLPOOLS_CONFIG_LEN: usize = 108;
pub use crate::state::{MAX_ORCA_FEE_RATE, MAX_ORCA_PROTOCOL_FEE_RATE as ORCA_MAX_PROTOCOL_FEE_RATE};

/// Verified `WhirlpoolsConfig` authority header (`8` disc + `32` fee_auth + `32` collect_auth).
pub fn parse_whirlpools_config_authorities(data: &[u8]) -> Result<(Address, Address)> {
    require!(
        data.len() == WHIRLPOOLS_CONFIG_LEN && data[0..8] == WHIRLPOOLS_CONFIG_DISC,
        ToroError::InvalidPool
    );
    let mut fee_auth = [0u8; 32];
    let mut collect_auth = [0u8; 32];
    fee_auth.copy_from_slice(&data[8..40]);
    collect_auth.copy_from_slice(&data[40..72]);
    Ok((
        Address::new_from_array(fee_auth),
        Address::new_from_array(collect_auth),
    ))
}

/// Pure helper computing bounded `AutoTwap` Orca `pool_fee_rate` with full legal range
/// `min = 0` to Orca hard cap `MAX_ORCA_FEE_RATE = 60_000` (`600 bps` = `6%`).
pub fn orca_pool_fee_lever_from_preset(preset: AggroPreset) -> FeeLever {
    let (initial_bps, max_step_bps, target_vol_bps, flash_detonate_bps) = match preset {
        AggroPreset::Chill => (2_500, 1_500, 300, 800),
        AggroPreset::Balanced => (5_000, 3_500, 250, 600),
        AggroPreset::MostAggro => (10_000, 7_500, 200, 400),
    };
    FeeLever::new_checked(
        FeeLeverConfig {
            mode: FeeLeverMode::AutoTwap,
            preset,
            creator: ZERO_CREATOR,
            initial_bps,
            min_bps: 0,
            max_bps: MAX_ORCA_FEE_RATE,
            base_bps: 0,
            max_step_bps,
            target_vol_bps,
            flash_detonate_bps,
        },
        MAX_ORCA_FEE_RATE,
    )
    .expect("orca pool fee lever preset valid")
}

/// Pure helper computing bounded `AutoTwap` Orca `protocol_fee_rate` with full legal range
/// `min = 0` to Orca hard cap `MAX_ORCA_PROTOCOL_FEE_RATE = 2_500` (`25%` of swap fee).
pub fn orca_protocol_fee_lever_from_preset(preset: AggroPreset) -> FeeLever {
    let (initial_bps, max_step_bps, target_vol_bps, flash_detonate_bps) = match preset {
        AggroPreset::Chill => (1_000, 100, 300, 800),
        AggroPreset::Balanced => (1_250, 200, 250, 600),
        AggroPreset::MostAggro => (2_500, 250, 200, 400),
    };
    FeeLever::new_checked(
        FeeLeverConfig {
            mode: FeeLeverMode::AutoTwap,
            preset,
            creator: ZERO_CREATOR,
            initial_bps,
            min_bps: 0,
            max_bps: ORCA_MAX_PROTOCOL_FEE_RATE,
            base_bps: 0,
            max_step_bps,
            target_vol_bps,
            flash_detonate_bps,
        },
        ORCA_MAX_PROTOCOL_FEE_RATE,
    )
    .expect("orca protocol fee lever preset valid")
}

// =============================================================================
// Instruction 15: `init_orca_pool_lever`
// =============================================================================

#[derive(Accounts)]
pub struct InitOrcaPoolLever {
    #[account(mut)]
    pub payer: Signer,
    #[account(
        init,
        payer = payer,
        seeds = [ORCA_POOL_LEVER_SEED, whirlpool.address().as_ref()],
        bump,
    )]
    pub pool_lever: Account<OrcaPoolLever>,
    /// CHECK: Verified Orca `WhirlpoolsConfig` owned by `ORCA_WHIRLPOOL_PROGRAM_ID` with PDA authorities.
    pub whirlpools_config: UncheckedAccount,
    /// CHECK: Verified Orca `Whirlpool` owned by `ORCA_WHIRLPOOL_PROGRAM_ID` under `whirlpools_config`.
    pub whirlpool: UncheckedAccount,
    pub system_program: Program<System>,
}

pub fn handle_init_orca_pool_lever(
    ctx: &mut Context<InitOrcaPoolLever>,
    aggro_preset: u8,
) -> Result<()> {
    let preset = parse_preset(aggro_preset)?;
    require!(
        ctx.accounts
            .whirlpools_config
            .account()
            .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID)
            && ctx
                .accounts
                .whirlpool
                .account()
                .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID),
        ToroError::InvalidPool
    );

    let (orca_auth_pda, auth_bump) =
        Address::find_program_address(&[ORCA_CONFIG_AUTH_SEED], &crate::ID);
    {
        let cfg_data = ctx.accounts.whirlpools_config.account().try_borrow()?;
        let (fee_auth, collect_auth) = parse_whirlpools_config_authorities(&cfg_data)?;
        require!(
            addr_eq(&fee_auth, &orca_auth_pda) && addr_eq(&collect_auth, &orca_auth_pda),
            ToroError::Unauthorized
        );
    }

    let wp = {
        let wp_data = ctx.accounts.whirlpool.account().try_borrow()?;
        ParsedWhirlpool::parse(&wp_data).map_err(|_| ToroError::InvalidPool)?
    };
    require!(
        addr_eq(
            &wp.whirlpools_config,
            ctx.accounts.whirlpools_config.address()
        ),
        ToroError::InvalidPool
    );

    let mut pool_fee_lever = orca_pool_fee_lever_from_preset(preset);
    pool_fee_lever.current_bps = wp
        .fee_rate
        .clamp(pool_fee_lever.min_bps, pool_fee_lever.max_bps);
    let mut protocol_fee_lever = orca_protocol_fee_lever_from_preset(preset);
    protocol_fee_lever.current_bps = wp
        .protocol_fee_rate
        .clamp(protocol_fee_lever.min_bps, protocol_fee_lever.max_bps);

    let clock = Clock::get()?;
    let init_price = wp.spot_price_b_per_a_x64().max(1);
    let mut twap_ring = TwapRingBuffer::default();
    twap_ring
        .init_from_preset(preset, init_price, clock.unix_timestamp, clock.slot)
        .map_err(|_| ToroError::InvalidFeeLeverMode)?;

    let pl = &mut ctx.accounts.pool_lever;
    pl.whirlpools_config = *ctx.accounts.whirlpools_config.address();
    pl.whirlpool = *ctx.accounts.whirlpool.address();
    pl.hard_fee_rate_ceiling = pool_fee_lever.max_bps.min(MAX_WHIRLPOOL_FEE_RATE);
    pl.hard_protocol_fee_rate_ceiling = protocol_fee_lever
        .max_bps
        .min(ORCA_MAX_PROTOCOL_FEE_RATE);
    pl.aggro_preset = preset as u8;
    pl.bump = ctx.bumps.pool_lever;
    pl.auth_bump = auth_bump;
    pl._pad = [0u8; 1];
    pl.pool_fee_lever = pool_fee_lever;
    pl.protocol_fee_lever = protocol_fee_lever;
    pl.twap_ring = twap_ring;
    Ok(())
}

// =============================================================================
// Instruction 16: `crank_orca_fee_rates` (Bounded AutoTwap pool + protocol fee ratchet/decay)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CrankOrcaFeeRates {
    pub cranker: Signer,
    #[account(
        mut,
        seeds = [ORCA_POOL_LEVER_SEED, pool_lever.whirlpool.as_ref()],
        bump = pool_lever.bump,
    )]
    pub pool_lever: Account<OrcaPoolLever>,
    /// CHECK: Verified Orca `WhirlpoolsConfig`.
    pub whirlpools_config: UncheckedAccount,
    /// CHECK: Verified Orca `Whirlpool` (writable for `set_fee_rate` / `set_protocol_fee_rate`).
    #[account(mut)]
    pub whirlpool: UncheckedAccount,
    /// CHECK: Immutable PDA `[ORCA_CONFIG_AUTH_SEED]`.
    #[account(seeds = [ORCA_CONFIG_AUTH_SEED], bump = pool_lever.auth_bump)]
    pub orca_config_auth: UncheckedAccount,
    /// CHECK: Verified `ORCA_WHIRLPOOL_PROGRAM_ID`.
    pub orca_program: UncheckedAccount,
}

pub fn handle_crank_orca_fee_rates(ctx: &mut Context<CrankOrcaFeeRates>) -> Result<()> {
    let wp_key = ctx.accounts.pool_lever.whirlpool;
    let cfg_key = ctx.accounts.pool_lever.whirlpools_config;
    let hard_pool_cap = ctx.accounts.pool_lever.hard_fee_rate_ceiling;
    let hard_proto_cap = ctx.accounts.pool_lever.hard_protocol_fee_rate_ceiling;
    let auth_bump = ctx.accounts.pool_lever.auth_bump;
    require!(
        addr_eq(ctx.accounts.whirlpool.address(), &wp_key)
            && addr_eq(ctx.accounts.whirlpools_config.address(), &cfg_key)
            && addr_eq(ctx.accounts.orca_program.address(), &ORCA_WHIRLPOOL_PROGRAM_ID)
            && ctx
                .accounts
                .whirlpool
                .account()
                .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID)
            && ctx
                .accounts
                .whirlpools_config
                .account()
                .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID),
        ToroError::InvalidPool
    );

    let wp = {
        let wp_data = ctx.accounts.whirlpool.account().try_borrow()?;
        ParsedWhirlpool::parse(&wp_data).map_err(|_| ToroError::InvalidPool)?
    };
    require!(
        addr_eq(&wp.whirlpools_config, &cfg_key),
        ToroError::InvalidPool
    );

    let clock = Clock::get()?;
    let spot = wp.spot_price_b_per_a_x64().max(1);
    let old_fee_rate = wp.fee_rate;
    let old_proto_rate = wp.protocol_fee_rate;

    let snap = record_twap_observation(
        &mut ctx.accounts.pool_lever.twap_ring,
        spot,
        spot,
        0,
        clock.unix_timestamp,
        clock.slot,
    )?;
    let pool_out = ctx
        .accounts
        .pool_lever
        .pool_fee_lever
        .apply_twap_snapshot(&snap)
        .map_err(map_lever_err)?;
    let proto_out = ctx
        .accounts
        .pool_lever
        .protocol_fee_lever
        .apply_twap_snapshot(&snap)
        .map_err(map_lever_err)?;

    require!(
        pool_out.new_bps <= hard_pool_cap && proto_out.new_bps <= hard_proto_cap,
        ToroError::InvalidBps
    );

    let bump = [auth_bump];
    let auth_seeds: &[&[u8]] = &[ORCA_CONFIG_AUTH_SEED, &bump];
    if pool_out.fee_changed && pool_out.new_bps != old_fee_rate {
        cpi::orca_set_fee_rate(
            ctx.accounts.whirlpools_config.account(),
            ctx.accounts.whirlpool.account(),
            ctx.accounts.orca_config_auth.account(),
            pool_out.new_bps,
            auth_seeds,
        )?;
    }
    if proto_out.fee_changed && proto_out.new_bps != old_proto_rate {
        cpi::orca_set_protocol_fee_rate(
            ctx.accounts.whirlpools_config.account(),
            ctx.accounts.whirlpool.account(),
            ctx.accounts.orca_config_auth.account(),
            proto_out.new_bps,
            auth_seeds,
        )?;
    }

    let ev = OrcaFeeRatesCranked {
        whirlpool: wp_key,
        old_fee_rate,
        new_fee_rate: pool_out.new_bps,
        old_protocol_fee_rate: old_proto_rate,
        new_protocol_fee_rate: proto_out.new_bps,
        twap_vol_bps: snap.twap_vol_bps,
        observed: snap.observed as u8,
        slot: clock.slot,
    };
    cpi::emit_event(
        Some((
            ctx.accounts.event_authority.account(),
            ctx.bumps.event_authority,
        )),
        &ev,
    )?;
    Ok(())
}

// =============================================================================
// Instruction 17: `collect_orca_protocol_fees` (CollectProtocolFeesV2 -> burn/POL split)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CollectOrcaProtocolFees {
    pub cranker: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    /// CHECK: Verified Orca `WhirlpoolsConfig`.
    pub whirlpools_config: UncheckedAccount,
    /// CHECK: Verified Orca `Whirlpool` (writable).
    #[account(mut)]
    pub whirlpool: UncheckedAccount,
    /// CHECK: Immutable PDA `[ORCA_CONFIG_AUTH_SEED]`.
    #[account(seeds = [ORCA_CONFIG_AUTH_SEED], bump)]
    pub orca_config_auth: UncheckedAccount,
    /// CHECK: Verified against `whirlpool.token_mint_a`.
    #[account(mut)]
    pub token_mint_a: UncheckedAccount,
    /// CHECK: Verified against `whirlpool.token_mint_b`.
    #[account(mut)]
    pub token_mint_b: UncheckedAccount,
    /// CHECK: Verified against `whirlpool.token_vault_a`.
    #[account(mut)]
    pub token_vault_a: UncheckedAccount,
    /// CHECK: Verified against `whirlpool.token_vault_b`.
    #[account(mut)]
    pub token_vault_b: UncheckedAccount,
    /// CHECK: 0-custody PDA token account owned by `orca_config_auth` for mint A.
    #[account(mut)]
    pub dest_a: UncheckedAccount,
    /// CHECK: 0-custody PDA token account owned by `orca_config_auth` for mint B.
    #[account(mut)]
    pub dest_b: UncheckedAccount,
    /// CHECK: 0-custody POL vault PDA token account for mint A (`[POL_VAULT_SEED, mint_a]`).
    #[account(mut)]
    pub pol_vault_a: UncheckedAccount,
    /// CHECK: 0-custody POL vault PDA token account for mint B (`[POL_VAULT_SEED, mint_b]`).
    #[account(mut)]
    pub pol_vault_b: UncheckedAccount,
    /// CHECK: Verified owner of `token_mint_a`.
    pub token_program_a: UncheckedAccount,
    /// CHECK: Verified owner of `token_mint_b`.
    pub token_program_b: UncheckedAccount,
    /// CHECK: Verified `MEMO_PROGRAM_ID`.
    pub memo_program: UncheckedAccount,
    /// CHECK: Verified `ORCA_WHIRLPOOL_PROGRAM_ID`.
    pub orca_program: UncheckedAccount,
}

pub fn handle_collect_orca_protocol_fees(
    ctx: &mut Context<CollectOrcaProtocolFees>,
) -> Result<()> {
    require!(
        addr_eq(ctx.accounts.orca_program.address(), &ORCA_WHIRLPOOL_PROGRAM_ID)
            && addr_eq(ctx.accounts.memo_program.address(), &MEMO_PROGRAM_ID)
            && ctx
                .accounts
                .whirlpools_config
                .account()
                .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID)
            && ctx
                .accounts
                .whirlpool
                .account()
                .owned_by(&ORCA_WHIRLPOOL_PROGRAM_ID),
        ToroError::InvalidPool
    );

    let orca_auth_key = *ctx.accounts.orca_config_auth.address();
    {
        let cfg_data = ctx.accounts.whirlpools_config.account().try_borrow()?;
        let (_, collect_auth) = parse_whirlpools_config_authorities(&cfg_data)?;
        require!(addr_eq(&collect_auth, &orca_auth_key), ToroError::Unauthorized);
    }

    let wp = {
        let wp_data = ctx.accounts.whirlpool.account().try_borrow()?;
        ParsedWhirlpool::parse(&wp_data).map_err(|_| ToroError::InvalidPool)?
    };
    require!(
        addr_eq(
            &wp.whirlpools_config,
            ctx.accounts.whirlpools_config.address()
        ) && addr_eq(ctx.accounts.token_mint_a.address(), &wp.token_mint_a)
            && addr_eq(ctx.accounts.token_mint_b.address(), &wp.token_mint_b)
            && addr_eq(ctx.accounts.token_vault_a.address(), &wp.token_vault_a)
            && addr_eq(ctx.accounts.token_vault_b.address(), &wp.token_vault_b),
        ToroError::InvalidPool
    );

    let tp_a = *ctx.accounts.token_program_a.address();
    let tp_b = *ctx.accounts.token_program_b.address();
    require!(
        is_supported_token_program(&tp_a)
            && is_supported_token_program(&tp_b)
            && ctx.accounts.token_mint_a.account().owned_by(&tp_a)
            && ctx.accounts.token_mint_b.account().owned_by(&tp_b),
        ToroError::InvalidTokenProgram
    );
    require!(
        !addr_eq(
            ctx.accounts.dest_a.address(),
            ctx.accounts.token_vault_a.address()
        ) && !addr_eq(
            ctx.accounts.dest_b.address(),
            ctx.accounts.token_vault_b.address()
        ),
        ToroError::DuplicateAccount
    );

    let a_before = cpi::verify_pda_token_account(
        ctx.accounts.dest_a.account(),
        &wp.token_mint_a,
        &orca_auth_key,
        &tp_a,
    )?;
    let b_before = cpi::verify_pda_token_account(
        ctx.accounts.dest_b.account(),
        &wp.token_mint_b,
        &orca_auth_key,
        &tp_b,
    )?;

    let (pol_owner_a, _) =
        Address::find_program_address(&[POL_VAULT_SEED, wp.token_mint_a.as_ref()], &crate::ID);
    let (pol_owner_b, _) =
        Address::find_program_address(&[POL_VAULT_SEED, wp.token_mint_b.as_ref()], &crate::ID);
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.pol_vault_a.account(),
        &wp.token_mint_a,
        &pol_owner_a,
        &tp_a,
    )?;
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.pol_vault_b.account(),
        &wp.token_mint_b,
        &pol_owner_b,
        &tp_b,
    )?;

    let auth_bump = [ctx.bumps.orca_config_auth];
    let auth_seeds: &[&[u8]] = &[ORCA_CONFIG_AUTH_SEED, &auth_bump];
    cpi::orca_collect_protocol_fees_v2(
        [
            ctx.accounts.whirlpools_config.account(),
            ctx.accounts.whirlpool.account(),
            ctx.accounts.orca_config_auth.account(),
            ctx.accounts.token_mint_a.account(),
            ctx.accounts.token_mint_b.account(),
            ctx.accounts.token_vault_a.account(),
            ctx.accounts.token_vault_b.account(),
            ctx.accounts.dest_a.account(),
            ctx.accounts.dest_b.account(),
            ctx.accounts.token_program_a.account(),
            ctx.accounts.token_program_b.account(),
            ctx.accounts.memo_program.account(),
        ],
        auth_seeds,
    )?;

    let received_a = cpi::read_token_balance(ctx.accounts.dest_a.account())?
        .checked_sub(a_before)
        .ok_or(ToroError::MathOverflow)?;
    let received_b = cpi::read_token_balance(ctx.accounts.dest_b.account())?
        .checked_sub(b_before)
        .ok_or(ToroError::MathOverflow)?;

    let burn_share_bps = ctx.accounts.config.burn_share_bps;
    let torosol_mint = ctx.accounts.config.torosol_mint;

    // Exact conservation: burn toroSOL side via immutable burn/POL split (dust -> burn);
    // retain non-toroSOL quote tokens strictly in 0-custody PDA vault (zero EOA drain).
    let (burned_a, pol_a, retained_a) = if received_a > 0 && addr_eq(&wp.token_mint_a, &torosol_mint)
    {
        let wf = compute_v2_conservation_split(received_a, 0, 0, burn_share_bps)?;
        let (_, decimals) =
            cpi::read_mint_supply_and_decimals(ctx.accounts.token_mint_a.account())?;
        if wf.burn_amount > 0 {
            cpi::token_burn(
                &TOKEN_2022_PROGRAM_ID,
                ctx.accounts.dest_a.account(),
                ctx.accounts.token_mint_a.account(),
                ctx.accounts.orca_config_auth.account(),
                wf.burn_amount,
                auth_seeds,
            )?;
            ctx.accounts.config.total_torosol_burned = ctx
                .accounts
                .config
                .total_torosol_burned
                .checked_add(wf.burn_amount)
                .ok_or(ToroError::MathOverflow)?;
        }
        if wf.add_liq_amount > 0 {
            cpi::token_transfer_checked(
                &tp_a,
                ctx.accounts.dest_a.account(),
                ctx.accounts.token_mint_a.account(),
                ctx.accounts.pol_vault_a.account(),
                ctx.accounts.orca_config_auth.account(),
                wf.add_liq_amount,
                decimals,
                auth_seeds,
            )?;
        }
        (wf.burn_amount, wf.add_liq_amount, 0)
    } else {
        (0, 0, received_a)
    };

    let (burned_b, pol_b, retained_b) = if received_b > 0 && addr_eq(&wp.token_mint_b, &torosol_mint)
    {
        let wf = compute_v2_conservation_split(received_b, 0, 0, burn_share_bps)?;
        let (_, decimals) =
            cpi::read_mint_supply_and_decimals(ctx.accounts.token_mint_b.account())?;
        if wf.burn_amount > 0 {
            cpi::token_burn(
                &TOKEN_2022_PROGRAM_ID,
                ctx.accounts.dest_b.account(),
                ctx.accounts.token_mint_b.account(),
                ctx.accounts.orca_config_auth.account(),
                wf.burn_amount,
                auth_seeds,
            )?;
            ctx.accounts.config.total_torosol_burned = ctx
                .accounts
                .config
                .total_torosol_burned
                .checked_add(wf.burn_amount)
                .ok_or(ToroError::MathOverflow)?;
        }
        if wf.add_liq_amount > 0 {
            cpi::token_transfer_checked(
                &tp_b,
                ctx.accounts.dest_b.account(),
                ctx.accounts.token_mint_b.account(),
                ctx.accounts.pol_vault_b.account(),
                ctx.accounts.orca_config_auth.account(),
                wf.add_liq_amount,
                decimals,
                auth_seeds,
            )?;
        }
        (wf.burn_amount, wf.add_liq_amount, 0)
    } else {
        (0, 0, received_b)
    };

    let ev = OrcaProtocolFeesCollected {
        whirlpool: *ctx.accounts.whirlpool.address(),
        whirlpools_config: *ctx.accounts.whirlpools_config.address(),
        received_a,
        received_b,
        burned_a,
        burned_b,
        pol_a,
        pol_b,
        retained_a,
        retained_b,
    };
    cpi::emit_event(
        Some((
            ctx.accounts.event_authority.account(),
            ctx.bumps.event_authority,
        )),
        &ev,
    )?;
    Ok(())
}
