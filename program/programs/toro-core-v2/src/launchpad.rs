//! Compact immutable Sanctum / SPL StakePool Token-2022 LST core (`toro-core-v2`).
//!
//! Enforces fail-closed:
//! - `transfer_fee_config_authority == LaunchedLst PDA` (or `None` if permanently renounced)
//! - `withdraw_withheld_authority == LaunchedLst PDA`
//! - `freeze_authority == None`
//! - `sol_withdraw_authority == None` and `sol_deposit_authority == None`
//! - `0%` default StakePool deposit fee (`sol_deposit_fee.numerator == 0`)
//! - Zero discretionary EOA override (`FeeLeverMode::AutoTwap`, `ZERO_CREATOR`, `creator_harvest_bps == 0`)
//! - Real-time lag-integrated TWAP ratchet/decay (`TwapRingBuffer` + T22 deadband + Zeno lockout)
//! - Native PR #1508 `SlotReferenceFee` dual quadratic repetition ratchet on deposit/withdraw
//! - Atomic `burn / POL` conservation split with rounding dust always favoring `burn`

use anchor_lang::prelude::*;
use pinocchio::AccountView;
use toro_common::{
    bps_mul_floor, calc_nav_x64, calc_relative_price_x64, compute_fee_waterfall,
    inspect_t22_mint_extensions, is_pinned_stake_pool_program, validate_dex_safe_t22_mint,
    FeeCrankOutcome, FeeLever, FeeLeverMode, FeeWaterfall, Q64, T22_SET_FEE_DEADBAND_BPS,
    TOKEN_2022_PROGRAM_ID,
};

use crate::{
    cpi::{self, addr_eq},
    fee_levers::{map_lever_err, parse_preset, record_twap_observation},
    slot_ref_fee::apply_single_actor_reference,
    state::{
        ActorRefCounter, ConfigInitialized, FeeLeverCranked, LaunchedLst, LstCrankHarvested,
        LstRegistered, ProtocolConfig, SlotRefFeeAssessed, ToroError, ToroSolBurnedToSink,
        ACTOR_REF_SEED, LAUNCHED_LST_SEED, MAX_BURN_SHARE_BPS_V2, MIN_BURN_SHARE_BPS_V2,
        POL_VAULT_SEED, POOL_FEE_FLAG_INITIALIZED, POOL_FEE_FLAG_PDA_MANAGER,
        PROTOCOL_CONFIG_SEED, SINK_SOURCE_DIRECT, SINK_SOURCE_LST_CRANK, SINK_SOURCE_SLOT_REF_FEE,
        TOROSOL_SINK_VAULT_SEED,
    },
};

/// Pure helper enforcing atomic v2 conservation split (`creator_harvest_bps == 0`).
pub fn compute_v2_conservation_split(
    total_harvested: u64,
    protocol_fee_bps: u16,
    crank_tip_bps: u16,
    burn_share_bps: u16,
) -> Result<FeeWaterfall> {
    require!(
        (MIN_BURN_SHARE_BPS_V2..=MAX_BURN_SHARE_BPS_V2).contains(&burn_share_bps),
        ToroError::InvalidBps
    );
    let add_liq_share_bps = 10_000u16 - burn_share_bps;
    compute_fee_waterfall(
        total_harvested,
        protocol_fee_bps,
        crank_tip_bps,
        0, // creator_harvest_bps permanently 0 in immutable core
        burn_share_bps,
        add_liq_share_bps,
    )
    .map_err(|_| ToroError::InvalidBps.into())
}

/// Core `burnt-toroSOL` sink: SOL -> `DepositSol(toroSOL)` -> `Token2022::Burn(toroSOL)`.
#[allow(clippy::too_many_arguments)]
pub fn burn_sol_to_torosol_sink_inner(
    config: &mut ProtocolConfig,
    funder: &AccountView,
    funder_seeds: &[&[u8]],
    sink_pda: &AccountView,
    sink_torosol_ata: &AccountView,
    torosol_stake_pool_program: &AccountView,
    torosol_stake_pool: &AccountView,
    torosol_withdraw_authority: &AccountView,
    torosol_reserve_stake: &AccountView,
    torosol_manager_fee_ata: &AccountView,
    torosol_referrer_ata: &AccountView,
    torosol_mint: &AccountView,
    system_program: &AccountView,
    token_2022_program: &AccountView,
    lamports: u64,
    min_torosol_burned: u64,
    source_tag: u8,
    event_authority: Option<(&AccountView, u8)>,
) -> Result<u64> {
    require!(lamports > 0, ToroError::ZeroAmount);
    require!(
        addr_eq(torosol_mint.address(), &config.torosol_mint),
        ToroError::InvalidMint
    );
    require!(
        addr_eq(
            torosol_stake_pool_program.address(),
            &config.torosol_stake_pool_program
        ) && torosol_stake_pool_program.executable(),
        ToroError::InvalidStakePoolProgram
    );
    require!(
        addr_eq(torosol_stake_pool.address(), &config.torosol_stake_pool),
        ToroError::InvalidStakePool
    );
    require!(
        addr_eq(token_2022_program.address(), &TOKEN_2022_PROGRAM_ID),
        ToroError::InvalidTokenProgram
    );

    let (expected_sink, expected_sink_bump) =
        Address::find_program_address(&[TOROSOL_SINK_VAULT_SEED], &crate::ID);
    require!(
        addr_eq(sink_pda.address(), &expected_sink) && expected_sink_bump == config.sink_bump,
        ToroError::Unauthorized
    );

    let (parsed_pool, sp_prog, expected_withdraw_auth) =
        cpi::parse_stake_pool(torosol_stake_pool, Some(&config.torosol_stake_pool_program))?;
    require!(
        addr_eq(&parsed_pool.pool_mint, &config.torosol_mint)
            && addr_eq(torosol_withdraw_authority.address(), &expected_withdraw_auth)
            && addr_eq(torosol_reserve_stake.address(), &parsed_pool.reserve_stake)
            && addr_eq(
                torosol_manager_fee_ata.address(),
                &parsed_pool.manager_fee_account
            ),
        ToroError::InvalidStakePool
    );
    require!(
        !parsed_pool.sol_deposit_gated && !parsed_pool.sol_withdraw_gated,
        ToroError::StakePoolGated
    );

    let toro_before = cpi::verify_pda_token_account(
        sink_torosol_ata,
        &config.torosol_mint,
        sink_pda.address(),
        &TOKEN_2022_PROGRAM_ID,
    )?;

    cpi::deposit_sol(
        &sp_prog,
        torosol_stake_pool,
        torosol_withdraw_authority,
        torosol_reserve_stake,
        funder,
        sink_torosol_ata,
        torosol_manager_fee_ata,
        torosol_referrer_ata,
        torosol_mint,
        system_program,
        token_2022_program,
        lamports,
        funder_seeds,
    )?;

    let toro_after = cpi::read_token_balance(sink_torosol_ata)?;
    let minted = toro_after
        .checked_sub(toro_before)
        .ok_or(ToroError::MathOverflow)?;
    require!(minted > 0, ToroError::ZeroOutput);
    require!(minted >= min_torosol_burned, ToroError::SlippageExceeded);

    let sink_bump = [config.sink_bump];
    let sink_seeds: &[&[u8]] = &[TOROSOL_SINK_VAULT_SEED, &sink_bump];
    cpi::token_burn(
        &TOKEN_2022_PROGRAM_ID,
        sink_torosol_ata,
        torosol_mint,
        sink_pda,
        minted,
        sink_seeds,
    )?;

    config.total_torosol_burned = config
        .total_torosol_burned
        .checked_add(minted)
        .ok_or(ToroError::MathOverflow)?;
    config.total_sol_burned_to_sink = config
        .total_sol_burned_to_sink
        .checked_add(lamports)
        .ok_or(ToroError::MathOverflow)?;

    let ev = ToroSolBurnedToSink {
        funder: *funder.address(),
        sol_lamports: lamports,
        torosol_burned: minted,
        total_torosol_burned: config.total_torosol_burned,
        source_tag,
    };
    cpi::emit_event(event_authority, &ev)?;
    Ok(minted)
}

// =============================================================================
// Instruction 0: `init_config` (Zero EOA authority, 0% default deposit/launch fee)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct InitConfig {
    #[account(mut)]
    pub payer: Signer,
    #[account(
        init,
        payer = payer,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump,
    )]
    pub config: Account<ProtocolConfig>,
    /// CHECK: Verified pinned SPL/Sanctum StakePool program for canonical sink LST.
    pub torosol_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified StakePool account matching `torosol_mint`.
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Canonical sink LST Token-2022 mint (unfreezable).
    pub torosol_mint: UncheckedAccount,
    pub system_program: Program<System>,
}

pub fn handle_init_config(
    ctx: &mut Context<InitConfig>,
    protocol_fee_bps: u16,
    crank_tip_bps: u16,
    burn_share_bps: u16,
    aggro_preset: u8,
) -> Result<()> {
    let preset = parse_preset(aggro_preset)?;
    let sp_prog_key = *ctx.accounts.torosol_stake_pool_program.address();
    require!(
        is_pinned_stake_pool_program(&sp_prog_key)
            && ctx.accounts.torosol_stake_pool_program.account().executable(),
        ToroError::InvalidStakePoolProgram
    );
    let (parsed_sp, _, _) =
        cpi::parse_stake_pool(ctx.accounts.torosol_stake_pool.account(), Some(&sp_prog_key))?;
    require!(
        addr_eq(&parsed_sp.pool_mint, ctx.accounts.torosol_mint.address())
            && addr_eq(&parsed_sp.token_program_id, &TOKEN_2022_PROGRAM_ID),
        ToroError::InvalidStakePool
    );
    require!(
        !parsed_sp.sol_deposit_gated && !parsed_sp.sol_withdraw_gated,
        ToroError::StakePoolGated
    );

    let (_, sink_bump) = Address::find_program_address(&[TOROSOL_SINK_VAULT_SEED], &crate::ID);
    let clock = Clock::get()?;
    ctx.accounts.config.init_immutable(
        *ctx.accounts.torosol_mint.address(),
        *ctx.accounts.torosol_stake_pool.address(),
        sp_prog_key,
        protocol_fee_bps,
        crank_tip_bps,
        burn_share_bps,
        preset,
        ctx.bumps.config,
        sink_bump,
        clock.unix_timestamp,
        clock.slot,
    )?;

    let ev = ConfigInitialized {
        torosol_mint: ctx.accounts.config.torosol_mint,
        protocol_fee_bps,
        crank_tip_bps,
        burn_share_bps,
        add_liq_share_bps: ctx.accounts.config.add_liq_share_bps,
        aggro_preset,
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
// Instruction 1: `register_lst` (Strict PDA authorities, 0% deposit fee, solWithdrawAuthority=None)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct RegisterLst {
    #[account(mut)]
    pub payer: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        init,
        payer = payer,
        seeds = [LAUNCHED_LST_SEED, lst_mint.address().as_ref()],
        bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    /// CHECK: Verified pinned SPL-family StakePool program.
    pub stake_pool_program: UncheckedAccount,
    /// CHECK: Verified owned by `stake_pool_program`, `sol_withdraw_authority == None`, `0%` deposit fee.
    pub stake_pool: UncheckedAccount,
    /// CHECK: Verified re-derived `[stake_pool, b"withdraw"]` PDA.
    pub withdraw_authority: UncheckedAccount,
    /// CHECK: Native Token-2022 mint with `TransferFeeConfig`, PDA authorities, `freeze_authority == None`.
    pub lst_mint: UncheckedAccount,
    /// CHECK: Verified canonical `config.torosol_stake_pool` for relative NAV floor seeding.
    pub torosol_stake_pool: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_register_lst(
    ctx: &mut Context<RegisterLst>,
    aggro_preset: u8,
    burn_share_bps: u16,
    min_harvest_threshold: u64,
    min_crank_cooldown_secs: u32,
) -> Result<()> {
    let preset = parse_preset(aggro_preset)?;
    require!(
        (MIN_BURN_SHARE_BPS_V2..=MAX_BURN_SHARE_BPS_V2).contains(&burn_share_bps),
        ToroError::InvalidBps
    );
    let add_liq_share_bps = 10_000u16 - burn_share_bps;
    require!(
        addr_eq(
            ctx.accounts.token_2022_program.address(),
            &TOKEN_2022_PROGRAM_ID
        ),
        ToroError::InvalidTokenProgram
    );

    let sp_prog_key = *ctx.accounts.stake_pool_program.address();
    require!(
        is_pinned_stake_pool_program(&sp_prog_key)
            && ctx.accounts.stake_pool_program.account().executable(),
        ToroError::InvalidStakePoolProgram
    );

    let (parsed_sp, _, expected_withdraw_auth) =
        cpi::parse_stake_pool(ctx.accounts.stake_pool.account(), Some(&sp_prog_key))?;
    require!(
        addr_eq(
            ctx.accounts.withdraw_authority.address(),
            &expected_withdraw_auth
        ),
        ToroError::InvalidWithdrawAuthority
    );
    require!(
        addr_eq(&parsed_sp.pool_mint, ctx.accounts.lst_mint.address())
            && addr_eq(&parsed_sp.token_program_id, &TOKEN_2022_PROGRAM_ID),
        ToroError::InvalidStakePool
    );
    // Strict fail-closed: solWithdrawAuthority == None and solDepositAuthority == None.
    require!(
        !parsed_sp.sol_deposit_gated && !parsed_sp.sol_withdraw_gated,
        ToroError::StakePoolGated
    );
    // Strict 0% default deposit fee on registration.
    require!(
        parsed_sp.sol_deposit_fee.numerator == 0 && parsed_sp.stake_deposit_fee.numerator == 0,
        ToroError::NonZeroDepositFee
    );

    // Native Token-2022 DEX-safe validation (Orca CLMM + Lean AMM v2 compatible):
    // freeze_authority == None, mint_authority == withdraw_authority PDA,
    // withdraw_withheld_authority == launched_lst PDA, transfer_fee_config_authority == launched_lst PDA (or None).
    require!(
        ctx.accounts.lst_mint.account().owned_by(&TOKEN_2022_PROGRAM_ID),
        ToroError::InvalidMint
    );
    let launched_lst_key = *ctx.accounts.launched_lst.account().address();
    let (parsed_mint, fee_cfg) = {
        let mint_data = ctx.accounts.lst_mint.account().try_borrow()?;
        validate_dex_safe_t22_mint(
            &mint_data,
            Some(&expected_withdraw_auth),
            Some(&launched_lst_key),
        )
        .map_err(|_| ToroError::InvalidExtension)?
    };
    match fee_cfg.transfer_fee_config_authority {
        None => {}
        Some(ref auth) if addr_eq(auth, &launched_lst_key) => {}
        _ => return Err(ToroError::InvalidTransferFeeAuthority.into()),
    }

    let clock = Clock::get()?;
    let (active_t22_bps, _) = fee_cfg.active_fee(clock.epoch);
    require!(
        active_t22_bps <= toro_common::MAX_T22_TRANSFER_FEE_BPS
            && fee_cfg.newer_bps <= toro_common::MAX_T22_TRANSFER_FEE_BPS,
        ToroError::InvalidBps
    );

    require!(
        addr_eq(
            ctx.accounts.torosol_stake_pool.address(),
            &ctx.accounts.config.torosol_stake_pool
        ),
        ToroError::InvalidStakePool
    );
    let (torosol_sp, _, _) = cpi::parse_stake_pool(
        ctx.accounts.torosol_stake_pool.account(),
        Some(&ctx.accounts.config.torosol_stake_pool_program),
    )?;
    let initial_rel_price_x64 = calc_relative_price_x64(
        parsed_sp.total_lamports,
        parsed_sp.pool_token_supply,
        torosol_sp.total_lamports,
        torosol_sp.pool_token_supply,
    )
    .unwrap_or(Q64);

    // Strictly AutoTwap with ZERO_CREATOR (no discretionary EOA override).
    let mut transfer_fee_lever =
        FeeLever::from_preset_t22(preset, FeeLeverMode::AutoTwap, toro_common::ZERO_CREATOR);
    transfer_fee_lever.current_bps =
        active_t22_bps.clamp(transfer_fee_lever.min_bps, transfer_fee_lever.max_bps);
    let hard_fee_ceiling_bps = transfer_fee_lever.max_bps;

    let mut twap_ring = toro_common::TwapRingBuffer::default();
    twap_ring
        .init_from_preset(preset, initial_rel_price_x64, clock.unix_timestamp, clock.slot)
        .map_err(|_| ToroError::InvalidFeeLeverMode)?;

    let (pol_vault_pda, pol_vault_bump) =
        Address::find_program_address(&[POL_VAULT_SEED, ctx.accounts.lst_mint.address().as_ref()], &crate::ID);

    let lst = &mut ctx.accounts.launched_lst;
    lst.mint = *ctx.accounts.lst_mint.address();
    lst.stake_pool = *ctx.accounts.stake_pool.address();
    lst.stake_pool_program = sp_prog_key;
    lst.withdraw_authority = expected_withdraw_auth;
    lst.reserve_stake = parsed_sp.reserve_stake;
    lst.validator_list = parsed_sp.validator_list;
    lst.manager_fee_account = parsed_sp.manager_fee_account;
    lst.pol_vault_pda = pol_vault_pda;
    lst.total_harvested = 0;
    lst.total_burned = 0;
    lst.total_liq_routed = 0;
    lst.total_torosol_burned = 0;
    lst.total_crank_tips = 0;
    lst.launch_slot = clock.slot;
    lst.min_harvest_threshold = min_harvest_threshold;
    lst.last_harvest_ts = 0;
    lst.last_epoch_cranked = clock.epoch;
    lst.min_crank_cooldown_secs = min_crank_cooldown_secs;
    lst.transfer_fee_bps = active_t22_bps;
    lst.hard_fee_ceiling_bps = hard_fee_ceiling_bps;
    lst.burn_share_bps = burn_share_bps;
    lst.add_liq_share_bps = add_liq_share_bps;
    lst.sol_deposit_fee_bps = 0;
    lst.sol_withdrawal_fee_bps = parsed_sp.sol_withdrawal_fee.approx_bps() as u16;
    lst.aggro_preset = preset as u8;
    lst.decimals = parsed_mint.decimals;
    lst.bump = ctx.bumps.launched_lst;
    lst.pol_vault_bump = pol_vault_bump;
    lst.pool_fee_flags = POOL_FEE_FLAG_INITIALIZED
        | if addr_eq(&parsed_sp.manager, &launched_lst_key) {
            POOL_FEE_FLAG_PDA_MANAGER
        } else {
            0
        };
    lst._pad = [0u8; 3];
    lst.transfer_fee_lever = transfer_fee_lever;
    lst.slot_ref_config = toro_common::SlotReferenceFeeConfig::from_preset(preset);
    lst.twap_ring = twap_ring;

    ctx.accounts.config.total_launches = ctx
        .accounts
        .config
        .total_launches
        .checked_add(1)
        .ok_or(ToroError::MathOverflow)?;

    let ev = LstRegistered {
        mint: lst.mint,
        stake_pool: lst.stake_pool,
        stake_pool_program: lst.stake_pool_program,
        pol_vault_pda,
        active_fee_bps: active_t22_bps,
        hard_fee_ceiling_bps,
        burn_share_bps,
        add_liq_share_bps,
        aggro_preset,
        launch_slot: clock.slot,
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
// Instruction 2: `deposit_sol` (Direct Sanctum mint, 0% default deposit fee + PR #1508 ratchet)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct DepositSol {
    #[account(mut)]
    pub depositor: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    #[account(
        mut,
        seeds = [ACTOR_REF_SEED, launched_lst.mint.as_ref(), depositor.address().as_ref()],
        bump = actor_ref.bump,
    )]
    pub actor_ref: Account<ActorRefCounter>,
    /// CHECK: Verified against `launched_lst.stake_pool_program`.
    pub lst_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    #[account(mut)]
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.withdraw_authority`.
    pub lst_withdraw_authority: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.reserve_stake`.
    #[account(mut)]
    pub lst_reserve_stake: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.manager_fee_account`.
    #[account(mut)]
    pub lst_manager_fee_ata: UncheckedAccount,
    /// CHECK: Depositor's LST ATA.
    #[account(mut)]
    pub depositor_lst_ata: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.mint`.
    #[account(mut)]
    pub lst_mint: UncheckedAccount,
    /// CHECK: Sink PDA `[TOROSOL_SINK_VAULT_SEED]` (used only when PR #1508 repetition fee > 0).
    #[account(mut, seeds = [TOROSOL_SINK_VAULT_SEED], bump = config.sink_bump)]
    pub sink_pda: UncheckedAccount,
    /// CHECK: Sink PDA `toroSOL` ATA.
    #[account(mut)]
    pub sink_torosol_ata: UncheckedAccount,
    /// CHECK: Canonical sink StakePool program.
    pub torosol_stake_pool_program: UncheckedAccount,
    /// CHECK: Canonical sink StakePool.
    #[account(mut)]
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Canonical sink withdraw authority PDA.
    pub torosol_withdraw_authority: UncheckedAccount,
    /// CHECK: Canonical sink reserve stake.
    #[account(mut)]
    pub torosol_reserve_stake: UncheckedAccount,
    /// CHECK: Canonical sink manager fee ATA.
    #[account(mut)]
    pub torosol_manager_fee_ata: UncheckedAccount,
    /// CHECK: Canonical sink mint.
    #[account(mut)]
    pub torosol_mint: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_deposit_sol(
    ctx: &mut Context<DepositSol>,
    lamports: u64,
    min_lst_out: u64,
) -> Result<()> {
    require!(lamports > 0, ToroError::ZeroAmount);
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    require!(
        addr_eq(ctx.accounts.lst_mint.address(), &lst_mint_key)
            && addr_eq(
                ctx.accounts.lst_stake_pool_program.address(),
                &lst_sp_prog_key
            )
            && addr_eq(
                ctx.accounts.lst_stake_pool.address(),
                &ctx.accounts.launched_lst.stake_pool
            )
            && addr_eq(
                ctx.accounts.lst_withdraw_authority.address(),
                &ctx.accounts.launched_lst.withdraw_authority
            )
            && addr_eq(
                ctx.accounts.lst_reserve_stake.address(),
                &ctx.accounts.launched_lst.reserve_stake
            )
            && addr_eq(
                ctx.accounts.lst_manager_fee_ata.address(),
                &ctx.accounts.launched_lst.manager_fee_account
            )
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidStakePool
    );

    let (parsed_sp, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    require!(
        !parsed_sp.sol_deposit_gated && !parsed_sp.sol_withdraw_gated,
        ToroError::StakePoolGated
    );

    let clock = Clock::get()?;
    let quote = apply_single_actor_reference(
        &mut ctx.accounts.launched_lst.slot_ref_config,
        &mut ctx.accounts.actor_ref.state,
        lamports,
        clock.slot,
    )?;
    let deposit_lamports = lamports
        .checked_sub(quote.fee_amount)
        .ok_or(ToroError::MathOverflow)?;
    require!(deposit_lamports > 0, ToroError::ZeroOutput);

    if quote.fee_amount > 0 {
        let _ = burn_sol_to_torosol_sink_inner(
            &mut ctx.accounts.config,
            ctx.accounts.depositor.account(),
            &[],
            ctx.accounts.sink_pda.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_stake_pool_program.account(),
            ctx.accounts.torosol_stake_pool.account(),
            ctx.accounts.torosol_withdraw_authority.account(),
            ctx.accounts.torosol_reserve_stake.account(),
            ctx.accounts.torosol_manager_fee_ata.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_mint.account(),
            ctx.accounts.system_program.account(),
            ctx.accounts.token_2022_program.account(),
            quote.fee_amount,
            0,
            SINK_SOURCE_SLOT_REF_FEE,
            Some((
                ctx.accounts.event_authority.account(),
                ctx.bumps.event_authority,
            )),
        )?;
        let srf_ev = SlotRefFeeAssessed {
            scope: lst_mint_key,
            actor: *ctx.accounts.depositor.address(),
            pre_fee_amount: lamports,
            effective_bps: quote.effective_bps,
            fee_amount: quote.fee_amount,
            own_slot_ordinal: quote.own_slot_ordinal,
            window_m: quote.window_m,
            slot: clock.slot,
        };
        cpi::emit_event(
            Some((
                ctx.accounts.event_authority.account(),
                ctx.bumps.event_authority,
            )),
            &srf_ev,
        )?;
    }

    let dest_before = cpi::verify_token_account_of(
        ctx.accounts.depositor_lst_ata.account(),
        &lst_mint_key,
        &TOKEN_2022_PROGRAM_ID,
    )?
    .amount;

    cpi::deposit_sol_with_slippage(
        &lst_sp_prog_key,
        ctx.accounts.lst_stake_pool.account(),
        ctx.accounts.lst_withdraw_authority.account(),
        ctx.accounts.lst_reserve_stake.account(),
        ctx.accounts.depositor.account(),
        ctx.accounts.depositor_lst_ata.account(),
        ctx.accounts.lst_manager_fee_ata.account(),
        ctx.accounts.depositor_lst_ata.account(),
        ctx.accounts.lst_mint.account(),
        ctx.accounts.system_program.account(),
        ctx.accounts.token_2022_program.account(),
        deposit_lamports,
        min_lst_out,
        &[],
    )?;

    let dest_after = cpi::read_token_balance(ctx.accounts.depositor_lst_ata.account())?;
    let received = dest_after
        .checked_sub(dest_before)
        .ok_or(ToroError::MathOverflow)?;
    require!(received > 0, ToroError::ZeroOutput);
    require!(received >= min_lst_out, ToroError::SlippageExceeded);
    Ok(())
}

// =============================================================================
// Instruction 3: `withdraw_sol` (Direct Sanctum redeem, solWithdrawAuthority=None + PR #1508)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct WithdrawSol {
    #[account(mut)]
    pub withdrawer: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    #[account(
        mut,
        seeds = [ACTOR_REF_SEED, launched_lst.mint.as_ref(), withdrawer.address().as_ref()],
        bump = actor_ref.bump,
    )]
    pub actor_ref: Account<ActorRefCounter>,
    /// CHECK: Withdrawer LST ATA.
    #[account(mut)]
    pub withdrawer_lst_ata: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool_program`.
    pub lst_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    #[account(mut)]
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.withdraw_authority`.
    pub lst_withdraw_authority: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.reserve_stake`.
    #[account(mut)]
    pub lst_reserve_stake: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.manager_fee_account`.
    #[account(mut)]
    pub lst_manager_fee_ata: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.mint`.
    #[account(mut)]
    pub lst_mint: UncheckedAccount,
    /// CHECK: Sink PDA `[TOROSOL_SINK_VAULT_SEED]`.
    #[account(mut, seeds = [TOROSOL_SINK_VAULT_SEED], bump = config.sink_bump)]
    pub sink_pda: UncheckedAccount,
    /// CHECK: Sink PDA `toroSOL` ATA.
    #[account(mut)]
    pub sink_torosol_ata: UncheckedAccount,
    /// CHECK: Canonical sink StakePool program.
    pub torosol_stake_pool_program: UncheckedAccount,
    /// CHECK: Canonical sink StakePool.
    #[account(mut)]
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Canonical sink withdraw authority PDA.
    pub torosol_withdraw_authority: UncheckedAccount,
    /// CHECK: Canonical sink reserve stake.
    #[account(mut)]
    pub torosol_reserve_stake: UncheckedAccount,
    /// CHECK: Canonical sink manager fee ATA.
    #[account(mut)]
    pub torosol_manager_fee_ata: UncheckedAccount,
    /// CHECK: Canonical sink mint.
    #[account(mut)]
    pub torosol_mint: UncheckedAccount,
    /// CHECK: Clock sysvar.
    pub clock: UncheckedAccount,
    /// CHECK: StakeHistory sysvar.
    pub stake_history: UncheckedAccount,
    /// CHECK: Stake program.
    pub stake_program: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_withdraw_sol(
    ctx: &mut Context<WithdrawSol>,
    lst_amount: u64,
    min_sol_out: u64,
) -> Result<()> {
    require!(lst_amount > 0, ToroError::ZeroAmount);
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    require!(
        addr_eq(ctx.accounts.lst_mint.address(), &lst_mint_key)
            && addr_eq(
                ctx.accounts.lst_stake_pool_program.address(),
                &lst_sp_prog_key
            )
            && ctx.accounts.lst_stake_pool_program.account().executable()
            && addr_eq(
                ctx.accounts.lst_stake_pool.address(),
                &ctx.accounts.launched_lst.stake_pool
            )
            && addr_eq(
                ctx.accounts.lst_withdraw_authority.address(),
                &ctx.accounts.launched_lst.withdraw_authority
            )
            && addr_eq(
                ctx.accounts.lst_reserve_stake.address(),
                &ctx.accounts.launched_lst.reserve_stake
            )
            && addr_eq(
                ctx.accounts.lst_manager_fee_ata.address(),
                &ctx.accounts.launched_lst.manager_fee_account
            )
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidStakePool
    );
    require!(
        !addr_eq(
            ctx.accounts.withdrawer_lst_ata.address(),
            ctx.accounts.lst_manager_fee_ata.address()
        ),
        ToroError::DuplicateAccount
    );
    let src_tok = cpi::verify_token_account_of(
        ctx.accounts.withdrawer_lst_ata.account(),
        &lst_mint_key,
        &TOKEN_2022_PROGRAM_ID,
    )?;
    require!(
        addr_eq(&src_tok.owner, ctx.accounts.withdrawer.address()),
        ToroError::Unauthorized
    );

    let (parsed_sp, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    require!(!parsed_sp.sol_withdraw_gated, ToroError::StakePoolGated);

    let clock = Clock::get()?;
    let quote = apply_single_actor_reference(
        &mut ctx.accounts.launched_lst.slot_ref_config,
        &mut ctx.accounts.actor_ref.state,
        lst_amount,
        clock.slot,
    )?;
    let net_lst = lst_amount
        .checked_sub(quote.fee_amount)
        .ok_or(ToroError::MathOverflow)?;
    require!(net_lst > 0, ToroError::ZeroOutput);

    if quote.fee_amount > 0 {
        let sink_sol_before = ctx.accounts.sink_pda.account().lamports();
        cpi::withdraw_sol(
            &lst_sp_prog_key,
            ctx.accounts.lst_stake_pool.account(),
            ctx.accounts.lst_withdraw_authority.account(),
            ctx.accounts.withdrawer.account(),
            ctx.accounts.withdrawer_lst_ata.account(),
            ctx.accounts.lst_reserve_stake.account(),
            ctx.accounts.sink_pda.account(),
            ctx.accounts.lst_manager_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.clock.account(),
            ctx.accounts.stake_history.account(),
            ctx.accounts.stake_program.account(),
            ctx.accounts.token_2022_program.account(),
            quote.fee_amount,
            &[],
        )?;
        let sol_received = ctx
            .accounts
            .sink_pda
            .account()
            .lamports()
            .checked_sub(sink_sol_before)
            .ok_or(ToroError::MathOverflow)?;
        require!(sol_received > 0, ToroError::ZeroOutput);

        let sink_bump = [ctx.accounts.config.sink_bump];
        let sink_seeds: &[&[u8]] = &[TOROSOL_SINK_VAULT_SEED, &sink_bump];
        let burned = burn_sol_to_torosol_sink_inner(
            &mut ctx.accounts.config,
            ctx.accounts.sink_pda.account(),
            sink_seeds,
            ctx.accounts.sink_pda.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_stake_pool_program.account(),
            ctx.accounts.torosol_stake_pool.account(),
            ctx.accounts.torosol_withdraw_authority.account(),
            ctx.accounts.torosol_reserve_stake.account(),
            ctx.accounts.torosol_manager_fee_ata.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_mint.account(),
            ctx.accounts.system_program.account(),
            ctx.accounts.token_2022_program.account(),
            sol_received,
            0,
            SINK_SOURCE_SLOT_REF_FEE,
            Some((
                ctx.accounts.event_authority.account(),
                ctx.bumps.event_authority,
            )),
        )?;
        ctx.accounts.launched_lst.total_torosol_burned = ctx
            .accounts
            .launched_lst
            .total_torosol_burned
            .checked_add(burned)
            .ok_or(ToroError::MathOverflow)?;
        let srf_ev = SlotRefFeeAssessed {
            scope: lst_mint_key,
            actor: *ctx.accounts.withdrawer.address(),
            pre_fee_amount: lst_amount,
            effective_bps: quote.effective_bps,
            fee_amount: quote.fee_amount,
            own_slot_ordinal: quote.own_slot_ordinal,
            window_m: quote.window_m,
            slot: clock.slot,
        };
        cpi::emit_event(
            Some((
                ctx.accounts.event_authority.account(),
                ctx.bumps.event_authority,
            )),
            &srf_ev,
        )?;
    }

    let sol_before = ctx.accounts.withdrawer.account().lamports();
    cpi::withdraw_sol_with_slippage(
        &lst_sp_prog_key,
        ctx.accounts.lst_stake_pool.account(),
        ctx.accounts.lst_withdraw_authority.account(),
        ctx.accounts.withdrawer.account(),
        ctx.accounts.withdrawer_lst_ata.account(),
        ctx.accounts.lst_reserve_stake.account(),
        ctx.accounts.withdrawer.account(),
        ctx.accounts.lst_manager_fee_ata.account(),
        ctx.accounts.lst_mint.account(),
        ctx.accounts.clock.account(),
        ctx.accounts.stake_history.account(),
        ctx.accounts.stake_program.account(),
        ctx.accounts.token_2022_program.account(),
        net_lst,
        min_sol_out,
        &[],
    )?;
    let received_sol = ctx
        .accounts
        .withdrawer
        .account()
        .lamports()
        .checked_sub(sol_before)
        .ok_or(ToroError::MathOverflow)?;
    require!(received_sol > 0, ToroError::ZeroOutput);
    require!(received_sol >= min_sol_out, ToroError::SlippageExceeded);
    Ok(())
}

// =============================================================================
// Instruction 4: `crank_harvest_and_burn` (Atomic conservation split, zero creator cut)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CrankHarvestAndBurn {
    pub cranker: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    /// CHECK: Verified against `launched_lst.mint`.
    #[account(mut)]
    pub lst_mint: UncheckedAccount,
    /// CHECK: Verified 0-custody PDA token account owned by `launched_lst`.
    #[account(mut)]
    pub lst_fee_ata: UncheckedAccount,
    /// CHECK: Verified 0-custody PDA token account owned by `launched_lst.pol_vault_pda`.
    #[account(mut)]
    pub pol_vault_lst_ata: UncheckedAccount,
    /// CHECK: Cranker's LST ATA for optional bounded tip.
    #[account(mut)]
    pub cranker_lst_ata: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool_program`.
    pub lst_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    #[account(mut)]
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.withdraw_authority`.
    pub lst_withdraw_authority: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.reserve_stake`.
    #[account(mut)]
    pub lst_reserve_stake: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.validator_list`.
    #[account(mut)]
    pub lst_validator_list: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.manager_fee_account`.
    #[account(mut)]
    pub lst_manager_fee_ata: UncheckedAccount,
    /// CHECK: Sink PDA `[TOROSOL_SINK_VAULT_SEED]`.
    #[account(mut, seeds = [TOROSOL_SINK_VAULT_SEED], bump = config.sink_bump)]
    pub sink_pda: UncheckedAccount,
    /// CHECK: Sink PDA `toroSOL` ATA.
    #[account(mut)]
    pub sink_torosol_ata: UncheckedAccount,
    /// CHECK: Canonical sink StakePool program.
    pub torosol_stake_pool_program: UncheckedAccount,
    /// CHECK: Canonical sink StakePool.
    #[account(mut)]
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Canonical sink withdraw authority PDA.
    pub torosol_withdraw_authority: UncheckedAccount,
    /// CHECK: Canonical sink reserve stake.
    #[account(mut)]
    pub torosol_reserve_stake: UncheckedAccount,
    /// CHECK: Canonical sink manager fee ATA.
    #[account(mut)]
    pub torosol_manager_fee_ata: UncheckedAccount,
    /// CHECK: Canonical sink mint.
    #[account(mut)]
    pub torosol_mint: UncheckedAccount,
    /// CHECK: Clock sysvar.
    pub clock: UncheckedAccount,
    /// CHECK: StakeHistory sysvar.
    pub stake_history: UncheckedAccount,
    /// CHECK: Stake program.
    pub stake_program: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_crank_harvest_and_burn(
    ctx: &mut Context<CrankHarvestAndBurn>,
    min_torosol_burned: u64,
) -> Result<()> {
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    let pol_vault_key = ctx.accounts.launched_lst.pol_vault_pda;
    let lst_decimals = ctx.accounts.launched_lst.decimals;
    let lst_bump = ctx.accounts.launched_lst.bump;
    let min_harvest = ctx.accounts.launched_lst.min_harvest_threshold;
    let last_harvest_ts = ctx.accounts.launched_lst.last_harvest_ts;
    let cooldown = ctx.accounts.launched_lst.min_crank_cooldown_secs;
    let burn_share_bps = ctx.accounts.launched_lst.burn_share_bps;

    let clock = Clock::get()?;
    if last_harvest_ts > 0 && cooldown > 0 {
        require!(
            clock.unix_timestamp >= last_harvest_ts.saturating_add(i64::from(cooldown)),
            ToroError::CooldownActive
        );
    }

    require!(
        addr_eq(ctx.accounts.lst_mint.address(), &lst_mint_key)
            && addr_eq(
                ctx.accounts.lst_stake_pool_program.address(),
                &lst_sp_prog_key
            )
            && ctx.accounts.lst_stake_pool_program.account().executable()
            && addr_eq(
                ctx.accounts.lst_stake_pool.address(),
                &ctx.accounts.launched_lst.stake_pool
            )
            && addr_eq(
                ctx.accounts.lst_withdraw_authority.address(),
                &ctx.accounts.launched_lst.withdraw_authority
            )
            && addr_eq(
                ctx.accounts.lst_reserve_stake.address(),
                &ctx.accounts.launched_lst.reserve_stake
            )
            && addr_eq(
                ctx.accounts.lst_validator_list.address(),
                &ctx.accounts.launched_lst.validator_list
            )
            && addr_eq(
                ctx.accounts.lst_manager_fee_ata.address(),
                &ctx.accounts.launched_lst.manager_fee_account
            )
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidStakePool
    );

    let fee_ata_key = *ctx.accounts.lst_fee_ata.address();
    let pol_ata_key = *ctx.accounts.pol_vault_lst_ata.address();
    let cranker_ata_key = *ctx.accounts.cranker_lst_ata.address();
    require!(
        !addr_eq(&fee_ata_key, &pol_ata_key)
            && !addr_eq(&fee_ata_key, &cranker_ata_key)
            && !addr_eq(&pol_ata_key, &cranker_ata_key),
        ToroError::DuplicateAccount
    );

    let launched_lst_key = *ctx.accounts.launched_lst.account().address();
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.lst_fee_ata.account(),
        &lst_mint_key,
        &launched_lst_key,
        &TOKEN_2022_PROGRAM_ID,
    )?;
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.pol_vault_lst_ata.account(),
        &lst_mint_key,
        &pol_vault_key,
        &TOKEN_2022_PROGRAM_ID,
    )?;

    let harvest_sources = ctx.remaining_accounts();
    if !harvest_sources.is_empty() {
        cpi::harvest_withheld_tokens_to_mint(ctx.accounts.lst_mint.account(), harvest_sources)?;
    }

    let bump_slice = [lst_bump];
    let lst_seeds: &[&[u8]] = &[LAUNCHED_LST_SEED, lst_mint_key.as_ref(), &bump_slice];
    cpi::withdraw_withheld_tokens_from_mint(
        ctx.accounts.lst_mint.account(),
        ctx.accounts.lst_fee_ata.account(),
        ctx.accounts.launched_lst.account(),
        lst_seeds,
    )?;

    let total_harvested = cpi::read_token_balance(ctx.accounts.lst_fee_ata.account())?;
    require!(total_harvested > 0, ToroError::ZeroAmount);

    let effective_tip_bps = if total_harvested >= min_harvest {
        ctx.accounts.config.crank_tip_bps
    } else {
        0
    };
    let wf = compute_v2_conservation_split(
        total_harvested,
        ctx.accounts.config.protocol_fee_bps,
        effective_tip_bps,
        burn_share_bps,
    )?;

    let mut torosol_burned = 0u64;
    if wf.protocol_fee > 0 {
        let sink_sol_before = ctx.accounts.sink_pda.account().lamports();
        cpi::withdraw_sol(
            &lst_sp_prog_key,
            ctx.accounts.lst_stake_pool.account(),
            ctx.accounts.lst_withdraw_authority.account(),
            ctx.accounts.launched_lst.account(),
            ctx.accounts.lst_fee_ata.account(),
            ctx.accounts.lst_reserve_stake.account(),
            ctx.accounts.sink_pda.account(),
            ctx.accounts.lst_manager_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.clock.account(),
            ctx.accounts.stake_history.account(),
            ctx.accounts.stake_program.account(),
            ctx.accounts.token_2022_program.account(),
            wf.protocol_fee,
            lst_seeds,
        )?;
        let sol_received = ctx
            .accounts
            .sink_pda
            .account()
            .lamports()
            .checked_sub(sink_sol_before)
            .ok_or(ToroError::MathOverflow)?;
        require!(sol_received > 0, ToroError::ZeroOutput);

        let sink_bump = [ctx.accounts.config.sink_bump];
        let sink_seeds: &[&[u8]] = &[TOROSOL_SINK_VAULT_SEED, &sink_bump];
        torosol_burned = burn_sol_to_torosol_sink_inner(
            &mut ctx.accounts.config,
            ctx.accounts.sink_pda.account(),
            sink_seeds,
            ctx.accounts.sink_pda.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_stake_pool_program.account(),
            ctx.accounts.torosol_stake_pool.account(),
            ctx.accounts.torosol_withdraw_authority.account(),
            ctx.accounts.torosol_reserve_stake.account(),
            ctx.accounts.torosol_manager_fee_ata.account(),
            ctx.accounts.sink_torosol_ata.account(),
            ctx.accounts.torosol_mint.account(),
            ctx.accounts.system_program.account(),
            ctx.accounts.token_2022_program.account(),
            sol_received,
            min_torosol_burned,
            SINK_SOURCE_LST_CRANK,
            Some((
                ctx.accounts.event_authority.account(),
                ctx.bumps.event_authority,
            )),
        )?;
    } else {
        require!(min_torosol_burned == 0, ToroError::SlippageExceeded);
    }

    if wf.crank_tip > 0 {
        let _ = cpi::verify_token_account_of(
            ctx.accounts.cranker_lst_ata.account(),
            &lst_mint_key,
            &TOKEN_2022_PROGRAM_ID,
        )?;
        cpi::token_transfer_checked(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.lst_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.cranker_lst_ata.account(),
            ctx.accounts.launched_lst.account(),
            wf.crank_tip,
            lst_decimals,
            lst_seeds,
        )?;
    }

    if wf.add_liq_amount > 0 {
        cpi::token_transfer_checked(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.lst_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.pol_vault_lst_ata.account(),
            ctx.accounts.launched_lst.account(),
            wf.add_liq_amount,
            lst_decimals,
            lst_seeds,
        )?;
    }

    if wf.burn_amount > 0 {
        cpi::token_burn(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.lst_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.launched_lst.account(),
            wf.burn_amount,
            lst_seeds,
        )?;
    }

    let (parsed_sp_now, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    if parsed_sp_now.last_update_epoch == clock.epoch {
        cpi::update_stake_pool_balance(
            &lst_sp_prog_key,
            ctx.accounts.lst_stake_pool.account(),
            ctx.accounts.lst_withdraw_authority.account(),
            ctx.accounts.lst_validator_list.account(),
            ctx.accounts.lst_reserve_stake.account(),
            ctx.accounts.lst_manager_fee_ata.account(),
            ctx.accounts.lst_mint.account(),
            ctx.accounts.token_2022_program.account(),
        )?;
    }

    let (sp_after, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    let (mint_supply_after, _) =
        cpi::read_mint_supply_and_decimals(ctx.accounts.lst_mint.account())?;
    let nav_pod =
        toro_common::PodU128::from_u128(calc_nav_x64(sp_after.total_lamports, mint_supply_after).unwrap_or(Q64));

    let lst = &mut ctx.accounts.launched_lst;
    lst.total_harvested = lst
        .total_harvested
        .checked_add(total_harvested)
        .ok_or(ToroError::MathOverflow)?;
    lst.total_burned = lst
        .total_burned
        .checked_add(wf.burn_amount)
        .ok_or(ToroError::MathOverflow)?;
    lst.total_liq_routed = lst
        .total_liq_routed
        .checked_add(wf.add_liq_amount)
        .ok_or(ToroError::MathOverflow)?;
    lst.total_torosol_burned = lst
        .total_torosol_burned
        .checked_add(torosol_burned)
        .ok_or(ToroError::MathOverflow)?;
    lst.total_crank_tips = lst
        .total_crank_tips
        .checked_add(wf.crank_tip)
        .ok_or(ToroError::MathOverflow)?;
    lst.last_harvest_ts = clock.unix_timestamp;

    let ev = LstCrankHarvested {
        mint: lst_mint_key,
        cranker: *ctx.accounts.cranker.address(),
        harvested: total_harvested,
        burned_lst: wf.burn_amount,
        add_liq_lst: wf.add_liq_amount,
        protocol_fee_lst: wf.protocol_fee,
        torosol_burned,
        crank_tip: wf.crank_tip,
        nav_after_x64_lo: nav_pod.lo,
        nav_after_x64_hi: nav_pod.hi,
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
// Instruction 5: `crank_lst_fee_lever` (Real-time AutoTwap slot ratchet/decay, zero EOA override)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CrankLstFeeLever {
    pub cranker: Signer,
    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    /// CHECK: Verified against `launched_lst.mint`.
    #[account(mut)]
    pub lst_mint: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified against `config.torosol_stake_pool`.
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_crank_lst_fee_lever(ctx: &mut Context<CrankLstFeeLever>) -> Result<()> {
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    let lst_bump = ctx.accounts.launched_lst.bump;
    let hard_ceiling = ctx.accounts.launched_lst.hard_fee_ceiling_bps;
    require!(
        addr_eq(ctx.accounts.lst_mint.address(), &lst_mint_key)
            && addr_eq(
                ctx.accounts.lst_stake_pool.address(),
                &ctx.accounts.launched_lst.stake_pool
            )
            && addr_eq(
                ctx.accounts.torosol_stake_pool.address(),
                &ctx.accounts.config.torosol_stake_pool
            )
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidStakePool
    );

    let (lst_sp, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    let (toro_sp, _, _) = cpi::parse_stake_pool(
        ctx.accounts.torosol_stake_pool.account(),
        Some(&ctx.accounts.config.torosol_stake_pool_program),
    )?;
    let floor_price_x64 = calc_relative_price_x64(
        lst_sp.total_lamports,
        lst_sp.pool_token_supply,
        toro_sp.total_lamports,
        toro_sp.pool_token_supply,
    )
    .unwrap_or(Q64);

    let clock = Clock::get()?;
    let (onchain_withheld_vol, has_fee_auth, t22_activation_pending) = {
        let d = ctx.accounts.lst_mint.account().try_borrow()?;
        let (_, fc) =
            inspect_t22_mint_extensions(&d).map_err(|_| ToroError::InvalidExtension)?;
        let withheld = fc.map(|c| c.withheld_amount).unwrap_or(0);
        let auth_ok = matches!(
            fc.and_then(|c| c.transfer_fee_config_authority),
            Some(ref a) if addr_eq(a, ctx.accounts.launched_lst.account().address())
        );
        let pending = fc.map(|c| clock.epoch < c.newer_epoch).unwrap_or(false);
        (withheld, auth_ok, pending)
    };

    let old_bps = ctx.accounts.launched_lst.transfer_fee_lever.current_bps;
    let snap = record_twap_observation(
        &mut ctx.accounts.launched_lst.twap_ring,
        floor_price_x64,
        floor_price_x64,
        onchain_withheld_vol,
        clock.unix_timestamp,
        clock.slot,
    )?;

    // Zeno lockout prevents overwriting a pending 2-epoch Token-2022 fee activation.
    let outcome = if t22_activation_pending {
        FeeCrankOutcome {
            observed: snap.observed,
            fee_changed: false,
            new_bps: old_bps,
            twap_price_x64: snap.twap_price_x64,
            twap_vol_bps: snap.twap_vol_bps,
            window_fee_volume: snap.window_fee_volume,
        }
    } else {
        ctx.accounts
            .launched_lst
            .transfer_fee_lever
            .apply_twap_snapshot_with_deadband(&snap, T22_SET_FEE_DEADBAND_BPS)
            .map_err(map_lever_err)?
    };

    require!(outcome.new_bps <= hard_ceiling, ToroError::InvalidBps);

    if outcome.fee_changed {
        ctx.accounts.launched_lst.transfer_fee_bps = outcome.new_bps;
        if has_fee_auth {
            let bump_arr = [lst_bump];
            let lst_seeds: &[&[u8]] = &[LAUNCHED_LST_SEED, lst_mint_key.as_ref(), &bump_arr];
            cpi::set_transfer_fee(
                ctx.accounts.lst_mint.account(),
                ctx.accounts.launched_lst.account(),
                outcome.new_bps,
                u64::MAX,
                lst_seeds,
            )?;
        }
    }

    let ev = FeeLeverCranked {
        scope: lst_mint_key,
        old_bps,
        new_bps: outcome.new_bps,
        twap_vol_bps: outcome.twap_vol_bps,
        observed: outcome.observed as u8,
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
// Instruction 6: `crank_epoch_stake_pool` (Once-per-epoch UpdateStakePoolBalance)
// =============================================================================

#[derive(Accounts)]
pub struct CrankEpochStakePool {
    pub cranker: Signer,
    #[account(
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    /// CHECK: Verified against `launched_lst.stake_pool_program`.
    pub lst_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    #[account(mut)]
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.withdraw_authority`.
    pub lst_withdraw_authority: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.validator_list`.
    #[account(mut)]
    pub lst_validator_list: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.reserve_stake`.
    #[account(mut)]
    pub lst_reserve_stake: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.manager_fee_account`.
    #[account(mut)]
    pub lst_manager_fee_ata: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.mint`.
    #[account(mut)]
    pub lst_mint: UncheckedAccount,
    /// CHECK: Verified 0-custody PDA fee ATA owned by `launched_lst`.
    #[account(mut)]
    pub lst_fee_ata: UncheckedAccount,
    /// CHECK: Cranker's LST ATA for micro-bounty paid only from fee surplus.
    #[account(mut)]
    pub cranker_lst_ata: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_crank_epoch_stake_pool(ctx: &mut Context<CrankEpochStakePool>) -> Result<()> {
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    let lst_bump = ctx.accounts.launched_lst.bump;
    let lst_decimals = ctx.accounts.launched_lst.decimals;
    require!(
        addr_eq(ctx.accounts.lst_mint.address(), &lst_mint_key)
            && addr_eq(
                ctx.accounts.lst_stake_pool_program.address(),
                &lst_sp_prog_key
            )
            && addr_eq(
                ctx.accounts.lst_stake_pool.address(),
                &ctx.accounts.launched_lst.stake_pool
            )
            && addr_eq(
                ctx.accounts.lst_withdraw_authority.address(),
                &ctx.accounts.launched_lst.withdraw_authority
            )
            && addr_eq(
                ctx.accounts.lst_validator_list.address(),
                &ctx.accounts.launched_lst.validator_list
            )
            && addr_eq(
                ctx.accounts.lst_reserve_stake.address(),
                &ctx.accounts.launched_lst.reserve_stake
            )
            && addr_eq(
                ctx.accounts.lst_manager_fee_ata.address(),
                &ctx.accounts.launched_lst.manager_fee_account
            )
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidStakePool
    );
    require!(
        !addr_eq(
            ctx.accounts.lst_fee_ata.address(),
            ctx.accounts.cranker_lst_ata.address()
        ),
        ToroError::DuplicateAccount
    );

    let clock = Clock::get()?;
    let (sp_before, _, _) =
        cpi::parse_stake_pool(ctx.accounts.lst_stake_pool.account(), Some(&lst_sp_prog_key))?;
    let (mint_supply, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.lst_mint.account())?;

    let needs_epoch_crank = sp_before.last_update_epoch < clock.epoch;
    let needs_supply_sync = sp_before.pool_token_supply > mint_supply;
    require!(
        needs_epoch_crank || needs_supply_sync,
        ToroError::EpochAlreadyUpdated
    );

    cpi::update_stake_pool_balance(
        &lst_sp_prog_key,
        ctx.accounts.lst_stake_pool.account(),
        ctx.accounts.lst_withdraw_authority.account(),
        ctx.accounts.lst_validator_list.account(),
        ctx.accounts.lst_reserve_stake.account(),
        ctx.accounts.lst_manager_fee_ata.account(),
        ctx.accounts.lst_mint.account(),
        ctx.accounts.token_2022_program.account(),
    )?;

    if needs_epoch_crank && ctx.accounts.launched_lst.last_epoch_cranked < clock.epoch {
        let fee_bal = cpi::verify_pda_token_account(
            ctx.accounts.lst_fee_ata.account(),
            &lst_mint_key,
            ctx.accounts.launched_lst.account().address(),
            &TOKEN_2022_PROGRAM_ID,
        )?;
        let tip = bps_mul_floor(fee_bal, ctx.accounts.config.crank_tip_bps)
            .map_err(|_| ToroError::MathOverflow)?;
        if tip > 0 && fee_bal >= ctx.accounts.launched_lst.min_harvest_threshold {
            let _ = cpi::verify_token_account_of(
                ctx.accounts.cranker_lst_ata.account(),
                &lst_mint_key,
                &TOKEN_2022_PROGRAM_ID,
            )?;
            let bump = [lst_bump];
            let seeds: &[&[u8]] = &[LAUNCHED_LST_SEED, lst_mint_key.as_ref(), &bump];
            cpi::token_transfer_checked(
                &TOKEN_2022_PROGRAM_ID,
                ctx.accounts.lst_fee_ata.account(),
                ctx.accounts.lst_mint.account(),
                ctx.accounts.cranker_lst_ata.account(),
                ctx.accounts.launched_lst.account(),
                tip,
                lst_decimals,
                seeds,
            )?;
            ctx.accounts.launched_lst.total_crank_tips = ctx
                .accounts
                .launched_lst
                .total_crank_tips
                .checked_add(tip)
                .ok_or(ToroError::MathOverflow)?;
        }
        ctx.accounts.launched_lst.last_epoch_cranked = clock.epoch;
    }
    Ok(())
}

// =============================================================================
// Instruction 7: `init_actor_ref`
// =============================================================================

#[derive(Accounts)]
#[instruction(scope: Address)]
pub struct InitActorRef {
    #[account(mut)]
    pub payer: Signer,
    /// CHECK: Target actor pubkey tracked by PR #1508 ratchet.
    pub actor: UncheckedAccount,
    #[account(
        init,
        payer = payer,
        seeds = [ACTOR_REF_SEED, scope.as_ref(), actor.address().as_ref()],
        bump,
    )]
    pub actor_ref: Account<ActorRefCounter>,
    pub system_program: Program<System>,
}

pub fn handle_init_actor_ref(ctx: &mut Context<InitActorRef>, scope: Address) -> Result<()> {
    ctx.accounts.actor_ref.scope = scope;
    ctx.accounts.actor_ref.actor = *ctx.accounts.actor.address();
    ctx.accounts.actor_ref.state = toro_common::ActorRefState::default();
    ctx.accounts.actor_ref.bump = ctx.bumps.actor_ref;
    ctx.accounts.actor_ref._pad = [0u8; 7];
    Ok(())
}

// =============================================================================
// Instruction 8: `burn_to_torosol_sink`
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct BurnToToroSolSink {
    #[account(mut)]
    pub funder: Signer,
    #[account(
        mut,
        seeds = [PROTOCOL_CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<ProtocolConfig>,
    /// CHECK: Sink PDA `[TOROSOL_SINK_VAULT_SEED]`.
    #[account(mut, seeds = [TOROSOL_SINK_VAULT_SEED], bump = config.sink_bump)]
    pub sink_pda: UncheckedAccount,
    /// CHECK: Sink PDA `toroSOL` ATA.
    #[account(mut)]
    pub sink_torosol_ata: UncheckedAccount,
    /// CHECK: Canonical sink StakePool program.
    pub torosol_stake_pool_program: UncheckedAccount,
    /// CHECK: Canonical sink StakePool.
    #[account(mut)]
    pub torosol_stake_pool: UncheckedAccount,
    /// CHECK: Canonical sink withdraw authority PDA.
    pub torosol_withdraw_authority: UncheckedAccount,
    /// CHECK: Canonical sink reserve stake.
    #[account(mut)]
    pub torosol_reserve_stake: UncheckedAccount,
    /// CHECK: Canonical sink manager fee ATA.
    #[account(mut)]
    pub torosol_manager_fee_ata: UncheckedAccount,
    /// CHECK: Canonical sink mint.
    #[account(mut)]
    pub torosol_mint: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_burn_to_torosol_sink(
    ctx: &mut Context<BurnToToroSolSink>,
    lamports: u64,
    min_torosol_burned: u64,
) -> Result<()> {
    let _ = burn_sol_to_torosol_sink_inner(
        &mut ctx.accounts.config,
        ctx.accounts.funder.account(),
        &[],
        ctx.accounts.sink_pda.account(),
        ctx.accounts.sink_torosol_ata.account(),
        ctx.accounts.torosol_stake_pool_program.account(),
        ctx.accounts.torosol_stake_pool.account(),
        ctx.accounts.torosol_withdraw_authority.account(),
        ctx.accounts.torosol_reserve_stake.account(),
        ctx.accounts.torosol_manager_fee_ata.account(),
        ctx.accounts.sink_torosol_ata.account(),
        ctx.accounts.torosol_mint.account(),
        ctx.accounts.system_program.account(),
        ctx.accounts.token_2022_program.account(),
        lamports,
        min_torosol_burned,
        SINK_SOURCE_DIRECT,
        Some((
            ctx.accounts.event_authority.account(),
            ctx.bumps.event_authority,
        )),
    )?;
    Ok(())
}

// =============================================================================
// Instruction 9: `accept_stake_pool_manager` (Moves StakePool manager to immutable PDA)
// =============================================================================

#[derive(Accounts)]
pub struct AcceptStakePoolManager {
    pub current_manager: Signer,
    #[account(
        mut,
        seeds = [LAUNCHED_LST_SEED, launched_lst.mint.as_ref()],
        bump = launched_lst.bump,
    )]
    pub launched_lst: Account<LaunchedLst>,
    /// CHECK: Verified against `launched_lst.stake_pool_program`.
    pub lst_stake_pool_program: UncheckedAccount,
    /// CHECK: Verified against `launched_lst.stake_pool`.
    #[account(mut)]
    pub lst_stake_pool: UncheckedAccount,
    /// CHECK: Verified 0-custody PDA token account owned by `launched_lst`.
    pub new_manager_fee_ata: UncheckedAccount,
}

pub fn handle_accept_stake_pool_manager(ctx: &mut Context<AcceptStakePoolManager>) -> Result<()> {
    let lst_mint_key = ctx.accounts.launched_lst.mint;
    let lst_sp_prog_key = ctx.accounts.launched_lst.stake_pool_program;
    let lst_bump = ctx.accounts.launched_lst.bump;
    let launched_lst_key = *ctx.accounts.launched_lst.account().address();
    require!(
        addr_eq(
            ctx.accounts.lst_stake_pool_program.address(),
            &lst_sp_prog_key
        ) && addr_eq(
            ctx.accounts.lst_stake_pool.address(),
            &ctx.accounts.launched_lst.stake_pool
        ),
        ToroError::InvalidStakePool
    );
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.new_manager_fee_ata.account(),
        &lst_mint_key,
        &launched_lst_key,
        &TOKEN_2022_PROGRAM_ID,
    )?;

    let bump = [lst_bump];
    let lst_seeds: &[&[u8]] = &[LAUNCHED_LST_SEED, lst_mint_key.as_ref(), &bump];
    cpi::set_stake_pool_manager(
        &lst_sp_prog_key,
        ctx.accounts.lst_stake_pool.account(),
        ctx.accounts.current_manager.account(),
        ctx.accounts.launched_lst.account(),
        ctx.accounts.new_manager_fee_ata.account(),
        lst_seeds,
    )?;
    ctx.accounts.launched_lst.manager_fee_account = *ctx.accounts.new_manager_fee_ata.address();
    ctx.accounts.launched_lst.pool_fee_flags |= POOL_FEE_FLAG_PDA_MANAGER;
    Ok(())
}
