//! Minimal PR #694 appreciating-floor vault wrapper (`vault-wrap` feature, Stage 2 ready).
//!
//! Enforces fail-closed:
//! - Accepts classic-SPL OR native Token-2022 underlying mints (rejecting dangerous extensions).
//! - Creates a **native Token-2022** wrapped mint with `TransferFeeConfig` only
//!   (Orca CLMM + Lean AMM v2 DEX-safe), `freeze_authority == None`, and
//!   `mint_authority == transfer_fee_config_authority == withdraw_withheld_authority == WrapVault PDA`.
//! - `0%` default wrap/deposit fee.
//! - Zero discretionary EOA override (`FeeLeverMode::AutoTwap`, `ZERO_CREATOR`, `creator_harvest_bps == 0`).
//! - Exact PR #694 floor-safe rounding with post-CPI monotonicity assertion:
//!   `escrow_after * supply_before >= escrow_before * supply_after`.
//! - Native PR #1508 `SlotReferenceFee` repetition ratchet on `unwrap` (0 bps for casual users).
//! - Atomic `burn / POL` conservation split on harvested withheld fees (rounding dust -> burn).

use anchor_lang::prelude::*;
use toro_common::{
    calc_nav_x64, compute_fee_waterfall, convert_floor_nonzero, inspect_t22_mint_extensions,
    is_supported_token_program, FeeCrankOutcome, FeeLever, FeeLeverMode, ParsedMint, PodU128,
    SlotReferenceFeeConfig, TwapRingBuffer, MAX_CRANK_TIP_BPS, Q64, T22_SET_FEE_DEADBAND_BPS,
    TOKEN_2022_PROGRAM_ID,
};

use crate::{
    cpi::{self, addr_eq},
    fee_levers::{map_lever_err, parse_preset, record_twap_observation},
    slot_ref_fee::apply_single_actor_reference,
    state::{
        ActorRefCounter, FeeLeverCranked, ProtocolConfig, SlotRefFeeAssessed, ToroError,
        WrapCrankHarvested, WrapVault, WrapVaultCreated, ACTOR_REF_SEED,
        DEFAULT_MIN_INITIAL_WRAP, MAX_BURN_SHARE_BPS_V2, MIN_BURN_SHARE_BPS_V2, POL_VAULT_SEED,
        PROTOCOL_CONFIG_SEED, T22_ACCOUNT_TRANSFER_FEE_LEN, T22_MINT_TRANSFER_FEE_LEN,
        WRAP_ESCROW_SEED, WRAP_FEE_VAULT_SEED, WRAP_MINT_SEED, WRAP_VAULT_SEED,
    },
};

/// Exact PR #694 floor monotonicity check: `escrow_after * supply_before >= escrow_before * supply_after`.
#[inline]
pub fn assert_floor_monotonic(
    escrow_before: u64,
    supply_before: u64,
    escrow_after: u64,
    supply_after: u64,
) -> Result<()> {
    if supply_before == 0 || supply_after == 0 {
        return Ok(());
    }
    let lhs = u128::from(escrow_after)
        .checked_mul(u128::from(supply_before))
        .ok_or(ToroError::MathOverflow)?;
    let rhs = u128::from(escrow_before)
        .checked_mul(u128::from(supply_after))
        .ok_or(ToroError::MathOverflow)?;
    require!(lhs >= rhs, ToroError::FloorViolation);
    Ok(())
}

// =============================================================================
// Instruction 10: `create_wrap_vault`
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
#[instruction(vault_id: u64)]
pub struct CreateWrapVault {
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
        seeds = [WRAP_VAULT_SEED, unwrapped_mint.address().as_ref(), &vault_id.to_le_bytes()],
        bump,
    )]
    pub wrap_vault: Account<WrapVault>,
    /// CHECK: Underlying classic-SPL or native Token-2022 mint.
    pub unwrapped_mint: UncheckedAccount,
    /// CHECK: Verified `Tokenkeg` or `TokenzQd`.
    pub unwrapped_token_program: UncheckedAccount,
    /// CHECK: Newly created native Token-2022 wrapped mint PDA (`[WRAP_MINT_SEED, wrap_vault]`).
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount,
    /// CHECK: Escrow PDA holding underlying tokens (`[WRAP_ESCROW_SEED, wrap_vault]`).
    #[account(mut)]
    pub escrow: UncheckedAccount,
    /// CHECK: Fee vault PDA holding harvested wrapped T22 fees (`[WRAP_FEE_VAULT_SEED, wrap_vault]`).
    #[account(mut)]
    pub fee_vault: UncheckedAccount,
    pub system_program: Program<System>,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

#[allow(clippy::too_many_arguments)]
pub fn handle_create_wrap_vault(
    ctx: &mut Context<CreateWrapVault>,
    vault_id: u64,
    aggro_preset: u8,
    burn_share_bps: u16,
    crank_tip_bps: u16,
    min_initial_wrap: u64,
    min_harvest_threshold: u64,
) -> Result<()> {
    let preset = parse_preset(aggro_preset)?;
    require!(
        (MIN_BURN_SHARE_BPS_V2..=MAX_BURN_SHARE_BPS_V2).contains(&burn_share_bps)
            && crank_tip_bps <= MAX_CRANK_TIP_BPS,
        ToroError::InvalidBps
    );
    let add_liq_share_bps = 10_000u16 - burn_share_bps;
    let unwrapped_tp = *ctx.accounts.unwrapped_token_program.address();
    require!(
        is_supported_token_program(&unwrapped_tp)
            && ctx.accounts.unwrapped_mint.account().owned_by(&unwrapped_tp)
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidTokenProgram
    );

    let unwrapped_decimals = {
        let data = ctx.accounts.unwrapped_mint.account().try_borrow()?;
        let parsed = ParsedMint::parse(&data).map_err(|_| ToroError::InvalidMint)?;
        if addr_eq(&unwrapped_tp, &TOKEN_2022_PROGRAM_ID) {
            let (flags, _) =
                inspect_t22_mint_extensions(&data).map_err(|_| ToroError::InvalidExtension)?;
            require!(
                !flags.has_permanent_delegate
                    && !flags.has_mint_close_authority
                    && !flags.has_non_transferable
                    && !flags.has_pausable
                    && !flags.has_unknown_or_disallowed,
                ToroError::InvalidExtension
            );
        }
        parsed.decimals
    };

    let vault_key = *ctx.accounts.wrap_vault.account().address();
    let (expected_wm, wm_bump) =
        Address::find_program_address(&[WRAP_MINT_SEED, vault_key.as_ref()], &crate::ID);
    let (expected_escrow, escrow_bump) =
        Address::find_program_address(&[WRAP_ESCROW_SEED, vault_key.as_ref()], &crate::ID);
    let (expected_fv, fv_bump) =
        Address::find_program_address(&[WRAP_FEE_VAULT_SEED, vault_key.as_ref()], &crate::ID);
    let (pol_vault_pda, pol_vault_bump) =
        Address::find_program_address(&[POL_VAULT_SEED, expected_wm.as_ref()], &crate::ID);
    require!(
        addr_eq(ctx.accounts.wrapped_mint.address(), &expected_wm)
            && addr_eq(ctx.accounts.escrow.address(), &expected_escrow)
            && addr_eq(ctx.accounts.fee_vault.address(), &expected_fv),
        ToroError::Unauthorized
    );

    // Strictly AutoTwap with ZERO_CREATOR (hard ceiling, zero discretionary EOA override).
    let transfer_fee_lever =
        FeeLever::from_preset_t22(preset, FeeLeverMode::AutoTwap, toro_common::ZERO_CREATOR);
    let hard_fee_ceiling_bps = transfer_fee_lever.max_bps;
    let init_bps = transfer_fee_lever.current_bps;

    let rent = Rent::get()?;
    let wm_bump_arr = [wm_bump];
    let wm_seeds: &[&[u8]] = &[WRAP_MINT_SEED, vault_key.as_ref(), &wm_bump_arr];
    cpi::system_create_account(
        ctx.accounts.payer.account(),
        ctx.accounts.wrapped_mint.account(),
        rent.try_minimum_balance(T22_MINT_TRANSFER_FEE_LEN)
            .map_err(|_| ToroError::MathOverflow)?,
        T22_MINT_TRANSFER_FEE_LEN as u64,
        &TOKEN_2022_PROGRAM_ID,
        wm_seeds,
    )?;
    // TransferFeeConfig authorities permanently pinned to immutable WrapVault PDA.
    cpi::initialize_transfer_fee_config(
        ctx.accounts.wrapped_mint.account(),
        &vault_key,
        &vault_key,
        init_bps,
        u64::MAX,
    )?;
    // freeze_authority = None, mint_authority = WrapVault PDA.
    cpi::token_initialize_mint2(
        &TOKEN_2022_PROGRAM_ID,
        ctx.accounts.wrapped_mint.account(),
        unwrapped_decimals,
        &vault_key,
        None,
    )?;

    let escrow_space = if addr_eq(&unwrapped_tp, &TOKEN_2022_PROGRAM_ID) {
        T22_ACCOUNT_TRANSFER_FEE_LEN
    } else {
        165
    };
    let esc_bump_arr = [escrow_bump];
    let esc_seeds: &[&[u8]] = &[WRAP_ESCROW_SEED, vault_key.as_ref(), &esc_bump_arr];
    cpi::system_create_account(
        ctx.accounts.payer.account(),
        ctx.accounts.escrow.account(),
        rent.try_minimum_balance(escrow_space)
            .map_err(|_| ToroError::MathOverflow)?,
        escrow_space as u64,
        &unwrapped_tp,
        esc_seeds,
    )?;
    cpi::token_initialize_account3(
        &unwrapped_tp,
        ctx.accounts.escrow.account(),
        ctx.accounts.unwrapped_mint.account(),
        &vault_key,
    )?;

    let fv_bump_arr = [fv_bump];
    let fv_seeds: &[&[u8]] = &[WRAP_FEE_VAULT_SEED, vault_key.as_ref(), &fv_bump_arr];
    cpi::system_create_account(
        ctx.accounts.payer.account(),
        ctx.accounts.fee_vault.account(),
        rent.try_minimum_balance(T22_ACCOUNT_TRANSFER_FEE_LEN)
            .map_err(|_| ToroError::MathOverflow)?,
        T22_ACCOUNT_TRANSFER_FEE_LEN as u64,
        &TOKEN_2022_PROGRAM_ID,
        fv_seeds,
    )?;
    cpi::token_initialize_account3(
        &TOKEN_2022_PROGRAM_ID,
        ctx.accounts.fee_vault.account(),
        ctx.accounts.wrapped_mint.account(),
        &vault_key,
    )?;

    let clock = Clock::get()?;
    let mut twap_ring = TwapRingBuffer::default();
    twap_ring
        .init_from_preset(preset, Q64, clock.unix_timestamp, clock.slot)
        .map_err(|_| ToroError::InvalidFeeLeverMode)?;

    let vault = &mut ctx.accounts.wrap_vault;
    vault.unwrapped_mint = *ctx.accounts.unwrapped_mint.address();
    vault.unwrapped_token_program = unwrapped_tp;
    vault.wrapped_mint = expected_wm;
    vault.escrow = expected_escrow;
    vault.fee_vault = expected_fv;
    vault.pol_vault_pda = pol_vault_pda;
    vault.vault_id = vault_id;
    vault.min_initial_wrap = min_initial_wrap.max(DEFAULT_MIN_INITIAL_WRAP);
    vault.min_harvest_threshold = min_harvest_threshold;
    vault.total_wrapped_burned = 0;
    vault.total_liq_routed = 0;
    vault.total_crank_tips = 0;
    vault.total_slot_ref_fees = 0;
    vault.hard_fee_ceiling_bps = hard_fee_ceiling_bps;
    vault.burn_share_bps = burn_share_bps;
    vault.add_liq_share_bps = add_liq_share_bps;
    vault.crank_tip_bps = crank_tip_bps;
    vault.aggro_preset = preset as u8;
    vault.unwrapped_decimals = unwrapped_decimals;
    vault.bump = ctx.bumps.wrap_vault;
    vault.wrapped_mint_bump = wm_bump;
    vault.escrow_bump = escrow_bump;
    vault.fee_vault_bump = fv_bump;
    vault.pol_vault_bump = pol_vault_bump;
    vault._pad = 0;
    vault.transfer_fee_lever = transfer_fee_lever;
    vault.slot_ref_config = SlotReferenceFeeConfig::from_preset(preset);
    vault.twap_ring = twap_ring;

    ctx.accounts.config.total_wraps = ctx
        .accounts
        .config
        .total_wraps
        .checked_add(1)
        .ok_or(ToroError::MathOverflow)?;

    let ev = WrapVaultCreated {
        unwrapped_mint: vault.unwrapped_mint,
        wrapped_mint: vault.wrapped_mint,
        vault_id,
        hard_fee_ceiling_bps,
        burn_share_bps,
        add_liq_share_bps,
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
// Instruction 11: `wrap` (0% default wrap fee, PR #694 exact received delta + monotonicity)
// =============================================================================

#[derive(Accounts)]
pub struct WrapTokens {
    pub user: Signer,
    #[account(
        seeds = [WRAP_VAULT_SEED, wrap_vault.unwrapped_mint.as_ref(), &wrap_vault.vault_id.to_le_bytes()],
        bump = wrap_vault.bump,
    )]
    pub wrap_vault: Account<WrapVault>,
    /// CHECK: Verified against `wrap_vault.unwrapped_mint`.
    pub unwrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.unwrapped_token_program`.
    pub unwrapped_token_program: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.wrapped_mint`.
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.escrow`.
    #[account(mut)]
    pub escrow: UncheckedAccount,
    /// CHECK: User underlying ATA.
    #[account(mut)]
    pub user_unwrapped_ata: UncheckedAccount,
    /// CHECK: User wrapped T22 ATA.
    #[account(mut)]
    pub user_wrapped_ata: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_wrap(
    ctx: &mut Context<WrapTokens>,
    amount: u64,
    min_wrapped_out: u64,
) -> Result<()> {
    require!(amount > 0, ToroError::ZeroAmount);
    let vault = &ctx.accounts.wrap_vault;
    require!(
        addr_eq(ctx.accounts.unwrapped_mint.address(), &vault.unwrapped_mint)
            && addr_eq(
                ctx.accounts.unwrapped_token_program.address(),
                &vault.unwrapped_token_program
            )
            && addr_eq(ctx.accounts.wrapped_mint.address(), &vault.wrapped_mint)
            && addr_eq(ctx.accounts.escrow.address(), &vault.escrow)
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidMint
    );

    let escrow_before = cpi::verify_pda_token_account(
        ctx.accounts.escrow.account(),
        &vault.unwrapped_mint,
        ctx.accounts.wrap_vault.account().address(),
        &vault.unwrapped_token_program,
    )?;
    let (supply_before, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    let user_w_before = cpi::verify_token_account_of(
        ctx.accounts.user_wrapped_ata.account(),
        &vault.wrapped_mint,
        &TOKEN_2022_PROGRAM_ID,
    )?
    .amount;

    cpi::token_transfer_checked(
        &vault.unwrapped_token_program,
        ctx.accounts.user_unwrapped_ata.account(),
        ctx.accounts.unwrapped_mint.account(),
        ctx.accounts.escrow.account(),
        ctx.accounts.user.account(),
        amount,
        vault.unwrapped_decimals,
        &[],
    )?;

    let escrow_after = cpi::read_token_balance(ctx.accounts.escrow.account())?;
    let actual_in = escrow_after
        .checked_sub(escrow_before)
        .ok_or(ToroError::MathOverflow)?;
    require!(actual_in > 0, ToroError::ZeroOutput);

    let wrapped_out = if supply_before == 0 {
        require!(actual_in >= vault.min_initial_wrap, ToroError::InitialWrapTooSmall);
        actual_in
    } else {
        convert_floor_nonzero(actual_in, u128::from(supply_before), u128::from(escrow_before))
            .map_err(|_| ToroError::ZeroOutput)?
    };
    require!(
        supply_before
            .checked_add(wrapped_out)
            .is_some_and(|next_supply| next_supply <= crate::state::MINT_CAPACITY),
        ToroError::MathOverflow
    );
    require!(wrapped_out >= min_wrapped_out, ToroError::SlippageExceeded);

    let id_bytes = vault.vault_id.to_le_bytes();
    let bump = [vault.bump];
    let seeds: &[&[u8]] = &[
        WRAP_VAULT_SEED,
        vault.unwrapped_mint.as_ref(),
        &id_bytes,
        &bump,
    ];
    cpi::token_mint_to(
        &TOKEN_2022_PROGRAM_ID,
        ctx.accounts.wrapped_mint.account(),
        ctx.accounts.user_wrapped_ata.account(),
        ctx.accounts.wrap_vault.account(),
        wrapped_out,
        seeds,
    )?;

    let (supply_after, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    assert_floor_monotonic(escrow_before, supply_before, escrow_after, supply_after)?;
    let user_w_after = cpi::read_token_balance(ctx.accounts.user_wrapped_ata.account())?;
    require!(
        user_w_after.saturating_sub(user_w_before) >= min_wrapped_out,
        ToroError::SlippageExceeded
    );
    Ok(())
}

// =============================================================================
// Instruction 12: `unwrap` (PR #694 floor-safe redeem + PR #1508 SlotReferenceFee ratchet)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct UnwrapTokens {
    pub user: Signer,
    #[account(
        mut,
        seeds = [WRAP_VAULT_SEED, wrap_vault.unwrapped_mint.as_ref(), &wrap_vault.vault_id.to_le_bytes()],
        bump = wrap_vault.bump,
    )]
    pub wrap_vault: Account<WrapVault>,
    #[account(
        mut,
        seeds = [ACTOR_REF_SEED, wrap_vault.wrapped_mint.as_ref(), user.address().as_ref()],
        bump = actor_ref.bump,
    )]
    pub actor_ref: Account<ActorRefCounter>,
    /// CHECK: Verified against `wrap_vault.unwrapped_mint`.
    pub unwrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.unwrapped_token_program`.
    pub unwrapped_token_program: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.wrapped_mint`.
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.escrow`.
    #[account(mut)]
    pub escrow: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.fee_vault` (receives PR #1508 ratchet fee if any).
    #[account(mut)]
    pub fee_vault: UncheckedAccount,
    /// CHECK: User wrapped T22 ATA.
    #[account(mut)]
    pub user_wrapped_ata: UncheckedAccount,
    /// CHECK: User unwrapped ATA.
    #[account(mut)]
    pub user_unwrapped_ata: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_unwrap(
    ctx: &mut Context<UnwrapTokens>,
    amount: u64,
    min_unwrapped_out: u64,
) -> Result<()> {
    require!(amount > 0, ToroError::ZeroAmount);
    let unwrapped_mint_key = ctx.accounts.wrap_vault.unwrapped_mint;
    let unwrapped_tp = ctx.accounts.wrap_vault.unwrapped_token_program;
    let wrapped_mint_key = ctx.accounts.wrap_vault.wrapped_mint;
    let decimals = ctx.accounts.wrap_vault.unwrapped_decimals;
    let vault_id = ctx.accounts.wrap_vault.vault_id;
    let vault_bump = ctx.accounts.wrap_vault.bump;
    require!(
        addr_eq(ctx.accounts.unwrapped_mint.address(), &unwrapped_mint_key)
            && addr_eq(ctx.accounts.unwrapped_token_program.address(), &unwrapped_tp)
            && addr_eq(ctx.accounts.wrapped_mint.address(), &wrapped_mint_key)
            && addr_eq(ctx.accounts.escrow.address(), &ctx.accounts.wrap_vault.escrow)
            && addr_eq(ctx.accounts.fee_vault.address(), &ctx.accounts.wrap_vault.fee_vault)
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidMint
    );

    let escrow_before = cpi::verify_pda_token_account(
        ctx.accounts.escrow.account(),
        &unwrapped_mint_key,
        ctx.accounts.wrap_vault.account().address(),
        &unwrapped_tp,
    )?;
    let (supply_before, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    let user_u_before = cpi::verify_token_account_of(
        ctx.accounts.user_unwrapped_ata.account(),
        &unwrapped_mint_key,
        &unwrapped_tp,
    )?
    .amount;

    // PR #1508 ratchet: casual users (1st/2nd ref in slot) pay 0 bps; repeat bots burn/retain into floor.
    let clock = Clock::get()?;
    let quote = apply_single_actor_reference(
        &mut ctx.accounts.wrap_vault.slot_ref_config,
        &mut ctx.accounts.actor_ref.state,
        amount,
        clock.slot,
    )?;
    let burn_amount = amount
        .checked_sub(quote.fee_amount)
        .ok_or(ToroError::MathOverflow)?;
    require!(burn_amount > 0, ToroError::ZeroOutput);

    if quote.fee_amount > 0 {
        // Burn ratchet slice directly from user wrapped balance -> immediately raises escrow/supply floor!
        cpi::token_burn(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.user_wrapped_ata.account(),
            ctx.accounts.wrapped_mint.account(),
            ctx.accounts.user.account(),
            quote.fee_amount,
            &[],
        )?;
        ctx.accounts.wrap_vault.total_slot_ref_fees = ctx
            .accounts
            .wrap_vault
            .total_slot_ref_fees
            .checked_add(quote.fee_amount)
            .ok_or(ToroError::MathOverflow)?;
        let srf_ev = SlotRefFeeAssessed {
            scope: wrapped_mint_key,
            actor: *ctx.accounts.user.address(),
            pre_fee_amount: amount,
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

    let unwrapped_out =
        convert_floor_nonzero(burn_amount, u128::from(escrow_before), u128::from(supply_before))
            .map_err(|_| ToroError::ZeroOutput)?;

    cpi::token_burn(
        &TOKEN_2022_PROGRAM_ID,
        ctx.accounts.user_wrapped_ata.account(),
        ctx.accounts.wrapped_mint.account(),
        ctx.accounts.user.account(),
        burn_amount,
        &[],
    )?;

    let id_bytes = vault_id.to_le_bytes();
    let bump = [vault_bump];
    let seeds: &[&[u8]] = &[WRAP_VAULT_SEED, unwrapped_mint_key.as_ref(), &id_bytes, &bump];
    cpi::token_transfer_checked(
        &unwrapped_tp,
        ctx.accounts.escrow.account(),
        ctx.accounts.unwrapped_mint.account(),
        ctx.accounts.user_unwrapped_ata.account(),
        ctx.accounts.wrap_vault.account(),
        unwrapped_out,
        decimals,
        seeds,
    )?;

    let escrow_after = cpi::read_token_balance(ctx.accounts.escrow.account())?;
    let (supply_after, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    assert_floor_monotonic(escrow_before, supply_before, escrow_after, supply_after)?;

    let user_u_after = cpi::read_token_balance(ctx.accounts.user_unwrapped_ata.account())?;
    let received = user_u_after
        .checked_sub(user_u_before)
        .ok_or(ToroError::MathOverflow)?;
    require!(received >= min_unwrapped_out, ToroError::SlippageExceeded);
    Ok(())
}

// =============================================================================
// Instruction 13: `crank_wrap_harvest_and_burn` (Atomic burn/POL split, 0 creator skim)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CrankWrapHarvestAndBurn {
    pub cranker: Signer,
    #[account(
        mut,
        seeds = [WRAP_VAULT_SEED, wrap_vault.unwrapped_mint.as_ref(), &wrap_vault.vault_id.to_le_bytes()],
        bump = wrap_vault.bump,
    )]
    pub wrap_vault: Account<WrapVault>,
    /// CHECK: Verified against `wrap_vault.wrapped_mint`.
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.escrow`.
    pub escrow: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.fee_vault`.
    #[account(mut)]
    pub fee_vault: UncheckedAccount,
    /// CHECK: Verified 0-custody PDA token account owned by `wrap_vault.pol_vault_pda`.
    #[account(mut)]
    pub pol_vault_wrapped_ata: UncheckedAccount,
    /// CHECK: Cranker's wrapped T22 ATA for bounded tip.
    #[account(mut)]
    pub cranker_wrapped_ata: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_crank_wrap_harvest_and_burn(
    ctx: &mut Context<CrankWrapHarvestAndBurn>,
) -> Result<()> {
    let unwrapped_mint_key = ctx.accounts.wrap_vault.unwrapped_mint;
    let wrapped_mint_key = ctx.accounts.wrap_vault.wrapped_mint;
    let pol_vault_key = ctx.accounts.wrap_vault.pol_vault_pda;
    let decimals = ctx.accounts.wrap_vault.unwrapped_decimals;
    let vault_id = ctx.accounts.wrap_vault.vault_id;
    let vault_bump = ctx.accounts.wrap_vault.bump;
    let min_harvest = ctx.accounts.wrap_vault.min_harvest_threshold;
    let burn_share_bps = ctx.accounts.wrap_vault.burn_share_bps;
    let add_liq_share_bps = ctx.accounts.wrap_vault.add_liq_share_bps;
    let crank_tip_bps = ctx.accounts.wrap_vault.crank_tip_bps;

    require!(
        addr_eq(ctx.accounts.wrapped_mint.address(), &wrapped_mint_key)
            && addr_eq(ctx.accounts.escrow.address(), &ctx.accounts.wrap_vault.escrow)
            && addr_eq(ctx.accounts.fee_vault.address(), &ctx.accounts.wrap_vault.fee_vault)
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidMint
    );

    let fv_key = *ctx.accounts.fee_vault.address();
    let pol_key = *ctx.accounts.pol_vault_wrapped_ata.address();
    let cranker_key = *ctx.accounts.cranker_wrapped_ata.address();
    require!(
        !addr_eq(&fv_key, &pol_key) && !addr_eq(&fv_key, &cranker_key) && !addr_eq(&pol_key, &cranker_key),
        ToroError::DuplicateAccount
    );
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.fee_vault.account(),
        &wrapped_mint_key,
        ctx.accounts.wrap_vault.account().address(),
        &TOKEN_2022_PROGRAM_ID,
    )?;
    let _ = cpi::verify_pda_token_account(
        ctx.accounts.pol_vault_wrapped_ata.account(),
        &wrapped_mint_key,
        &pol_vault_key,
        &TOKEN_2022_PROGRAM_ID,
    )?;

    let harvest_sources = ctx.remaining_accounts();
    if !harvest_sources.is_empty() {
        cpi::harvest_withheld_tokens_to_mint(ctx.accounts.wrapped_mint.account(), harvest_sources)?;
    }

    let id_bytes = vault_id.to_le_bytes();
    let bump = [vault_bump];
    let seeds: &[&[u8]] = &[WRAP_VAULT_SEED, unwrapped_mint_key.as_ref(), &id_bytes, &bump];
    cpi::withdraw_withheld_tokens_from_mint(
        ctx.accounts.wrapped_mint.account(),
        ctx.accounts.fee_vault.account(),
        ctx.accounts.wrap_vault.account(),
        seeds,
    )?;

    let total_harvested = cpi::read_token_balance(ctx.accounts.fee_vault.account())?;
    require!(total_harvested > 0, ToroError::ZeroAmount);

    let effective_tip = if total_harvested >= min_harvest {
        crank_tip_bps
    } else {
        0
    };
    let wf = compute_fee_waterfall(
        total_harvested,
        0, // no discretionary treasury cut in compact v2 vault
        effective_tip,
        0, // zero creator cut
        burn_share_bps,
        add_liq_share_bps,
    )
    .map_err(|_| ToroError::InvalidBps)?;

    if wf.crank_tip > 0 {
        let _ = cpi::verify_token_account_of(
            ctx.accounts.cranker_wrapped_ata.account(),
            &wrapped_mint_key,
            &TOKEN_2022_PROGRAM_ID,
        )?;
        cpi::token_transfer_checked(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.fee_vault.account(),
            ctx.accounts.wrapped_mint.account(),
            ctx.accounts.cranker_wrapped_ata.account(),
            ctx.accounts.wrap_vault.account(),
            wf.crank_tip,
            decimals,
            seeds,
        )?;
    }
    if wf.add_liq_amount > 0 {
        cpi::token_transfer_checked(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.fee_vault.account(),
            ctx.accounts.wrapped_mint.account(),
            ctx.accounts.pol_vault_wrapped_ata.account(),
            ctx.accounts.wrap_vault.account(),
            wf.add_liq_amount,
            decimals,
            seeds,
        )?;
    }
    if wf.burn_amount > 0 {
        cpi::token_burn(
            &TOKEN_2022_PROGRAM_ID,
            ctx.accounts.fee_vault.account(),
            ctx.accounts.wrapped_mint.account(),
            ctx.accounts.wrap_vault.account(),
            wf.burn_amount,
            seeds,
        )?;
    }

    let escrow_bal = cpi::read_token_balance(ctx.accounts.escrow.account())?;
    let (supply_after, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    let nav_pod = PodU128::from_u128(calc_nav_x64(escrow_bal, supply_after).unwrap_or(Q64));

    let v = &mut ctx.accounts.wrap_vault;
    v.total_wrapped_burned = v
        .total_wrapped_burned
        .checked_add(wf.burn_amount)
        .ok_or(ToroError::MathOverflow)?;
    v.total_liq_routed = v
        .total_liq_routed
        .checked_add(wf.add_liq_amount)
        .ok_or(ToroError::MathOverflow)?;
    v.total_crank_tips = v
        .total_crank_tips
        .checked_add(wf.crank_tip)
        .ok_or(ToroError::MathOverflow)?;

    let ev = WrapCrankHarvested {
        wrapped_mint: wrapped_mint_key,
        cranker: *ctx.accounts.cranker.address(),
        harvested: total_harvested,
        burned: wf.burn_amount,
        add_liq: wf.add_liq_amount,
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
// Instruction 14: `crank_wrap_fee_lever` (Real-time AutoTwap ratchet/decay)
// =============================================================================

#[event_cpi]
#[derive(Accounts)]
pub struct CrankWrapFeeLever {
    pub cranker: Signer,
    #[account(
        mut,
        seeds = [WRAP_VAULT_SEED, wrap_vault.unwrapped_mint.as_ref(), &wrap_vault.vault_id.to_le_bytes()],
        bump = wrap_vault.bump,
    )]
    pub wrap_vault: Account<WrapVault>,
    /// CHECK: Verified against `wrap_vault.wrapped_mint`.
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount,
    /// CHECK: Verified against `wrap_vault.escrow`.
    pub escrow: UncheckedAccount,
    /// CHECK: Verified `TOKEN_2022_PROGRAM_ID`.
    pub token_2022_program: UncheckedAccount,
}

pub fn handle_crank_wrap_fee_lever(ctx: &mut Context<CrankWrapFeeLever>) -> Result<()> {
    let unwrapped_mint_key = ctx.accounts.wrap_vault.unwrapped_mint;
    let wrapped_mint_key = ctx.accounts.wrap_vault.wrapped_mint;
    let vault_id = ctx.accounts.wrap_vault.vault_id;
    let vault_bump = ctx.accounts.wrap_vault.bump;
    let hard_ceiling = ctx.accounts.wrap_vault.hard_fee_ceiling_bps;
    require!(
        addr_eq(ctx.accounts.wrapped_mint.address(), &wrapped_mint_key)
            && addr_eq(ctx.accounts.escrow.address(), &ctx.accounts.wrap_vault.escrow)
            && addr_eq(
                ctx.accounts.token_2022_program.address(),
                &TOKEN_2022_PROGRAM_ID
            ),
        ToroError::InvalidMint
    );

    let escrow_bal = cpi::read_token_balance(ctx.accounts.escrow.account())?;
    let (supply, _) = cpi::read_mint_supply_and_decimals(ctx.accounts.wrapped_mint.account())?;
    let floor_price_x64 = calc_nav_x64(escrow_bal, supply).unwrap_or(Q64);

    let clock = Clock::get()?;
    let (withheld_vol, pending) = {
        let d = ctx.accounts.wrapped_mint.account().try_borrow()?;
        let (_, fc) =
            inspect_t22_mint_extensions(&d).map_err(|_| ToroError::InvalidExtension)?;
        let w = fc.map(|c| c.withheld_amount).unwrap_or(0);
        let p = fc.map(|c| clock.epoch < c.newer_epoch).unwrap_or(false);
        (w, p)
    };

    let old_bps = ctx.accounts.wrap_vault.transfer_fee_lever.current_bps;
    let snap = record_twap_observation(
        &mut ctx.accounts.wrap_vault.twap_ring,
        floor_price_x64,
        floor_price_x64,
        withheld_vol,
        clock.unix_timestamp,
        clock.slot,
    )?;

    let outcome = if pending {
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
            .wrap_vault
            .transfer_fee_lever
            .apply_twap_snapshot_with_deadband(&snap, T22_SET_FEE_DEADBAND_BPS)
            .map_err(map_lever_err)?
    };
    require!(outcome.new_bps <= hard_ceiling, ToroError::InvalidBps);

    if outcome.fee_changed {
        let id_bytes = vault_id.to_le_bytes();
        let bump = [vault_bump];
        let seeds: &[&[u8]] = &[WRAP_VAULT_SEED, unwrapped_mint_key.as_ref(), &id_bytes, &bump];
        cpi::set_transfer_fee(
            ctx.accounts.wrapped_mint.account(),
            ctx.accounts.wrap_vault.account(),
            outcome.new_bps,
            u64::MAX,
            seeds,
        )?;
    }

    let ev = FeeLeverCranked {
        scope: wrapped_mint_key,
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
