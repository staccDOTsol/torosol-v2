//! Minimal zero-copy raw Pinocchio CPI builders for `toro-core-v2`:
//! - System Program (`create_account`)
//! - SPL Token / Token-2022 (`transfer_checked`, `mint_to`, `burn`, `initialize_account3`,
//!   `initialize_mint2`, `initialize_transfer_fee_config`, `set_transfer_fee`,
//!   `harvest_withheld_tokens_to_mint`, `withdraw_withheld_tokens_from_mint`)
//! - SPL / Sanctum StakePool (`DepositSol`, `DepositSolWithSlippage`, `WithdrawSol`,
//!   `WithdrawSolWithSlippage`, `UpdateStakePoolBalance`, `SetManager`)
//! - Compact log + optional self-CPI event emitter (`EVENT_IX_TAG_LE`)
//!
//! - Orca Whirlpool Config PDA CPIs (`collect_protocol_fees_v2`, `set_fee_rate`, `set_protocol_fee_rate`)
//!
//! Drops Orca swap/LP position-management CPI code from Stage 0 core to keep the immutable ELF compact.

extern crate alloc;
use alloc::vec::Vec;

use anchor_lang::prelude::*;
use pinocchio::{
    cpi::{invoke_signed_with_bounds, Seed, Signer as PSigner},
    instruction::{InstructionAccount, InstructionView},
    AccountView,
};
use toro_common::{
    derive_stake_pool_withdraw_authority, encode_deposit_sol, encode_deposit_sol_with_slippage,
    encode_withdraw_sol, encode_withdraw_sol_with_slippage, is_pinned_stake_pool_program,
    is_supported_token_program, ParsedMint, ParsedStakePool, ParsedTokenAccount, IX_SET_MANAGER,
    IX_UPDATE_STAKE_POOL_BALANCE, ORCA_WHIRLPOOL_PROGRAM_ID, SYSTEM_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
};

use crate::state::{ToroError, EVENT_AUTHORITY_SEED};

#[inline(never)]
pub fn addr_eq(a: &Address, b: &Address) -> bool {
    a.as_ref() == b.as_ref()
}

#[inline]
fn make_signer_seeds<'a>(seeds: &'a [&'a [u8]]) -> Result<[Seed<'a>; 4]> {
    if seeds.is_empty() || seeds.len() > 4 {
        return Err(ToroError::InvalidAccountOwner.into());
    }
    let mut arr = [
        Seed::from(&[][..]),
        Seed::from(&[][..]),
        Seed::from(&[][..]),
        Seed::from(&[][..]),
    ];
    for (i, s) in seeds.iter().enumerate() {
        arr[i] = Seed::from(*s);
    }
    Ok(arr)
}

#[inline(never)]
fn invoke_slice(
    program_id: &Address,
    accounts: &[&AccountView],
    writable: &[bool],
    signers_mask: &[bool],
    data: &[u8],
    pda_seeds: &[&[u8]],
) -> Result<()> {
    let n = accounts.len();
    if n > 16 || writable.len() != n || signers_mask.len() != n {
        return Err(ToroError::InvalidAccountOwner.into());
    }
    let mut metas = [const { core::mem::MaybeUninit::<InstructionAccount>::uninit() }; 16];
    let mut i = 0usize;
    while i < n {
        metas[i].write(InstructionAccount::new(
            accounts[i].address(),
            writable[i],
            signers_mask[i],
        ));
        i += 1;
    }
    // SAFETY: `metas[0..n]` were initialized in the loop above.
    let metas_slice =
        unsafe { core::slice::from_raw_parts(metas.as_ptr() as *const InstructionAccount, n) };
    let ix = InstructionView {
        program_id,
        accounts: metas_slice,
        data,
    };
    if pda_seeds.is_empty() {
        invoke_signed_with_bounds::<16, _>(&ix, accounts, &[])?;
    } else {
        let seed_arr = make_signer_seeds(pda_seeds)?;
        let signer = PSigner::from(&seed_arr[..pda_seeds.len()]);
        invoke_signed_with_bounds::<16, _>(&ix, accounts, &[signer])?;
    }
    Ok(())
}

#[inline(always)]
fn invoke_fixed<const N: usize>(
    program_id: &Address,
    accounts: [&AccountView; N],
    writable: [bool; N],
    signers_mask: [bool; N],
    data: &[u8],
    pda_seeds: &[&[u8]],
) -> Result<()> {
    invoke_slice(
        program_id,
        &accounts,
        &writable,
        &signers_mask,
        data,
        pda_seeds,
    )
}

#[inline(never)]
fn invoke_dynamic(
    program_id: &Address,
    accounts: &[&AccountView],
    writable: &[bool],
    data: &[u8],
) -> Result<()> {
    let metas: Vec<InstructionAccount> = accounts
        .iter()
        .zip(writable.iter())
        .map(|(acc, &w)| InstructionAccount::new(acc.address(), w, false))
        .collect();
    let ix = InstructionView {
        program_id,
        accounts: &metas,
        data,
    };
    invoke_signed_with_bounds::<32, _>(&ix, accounts, &[])?;
    Ok(())
}

#[inline(never)]
pub fn emit_event<E: anchor_lang::Event>(
    event_authority: Option<(&AccountView, u8)>,
    event: &E,
) -> Result<()> {
    let mut buf = anchor_lang::FixedVec::<u8, 256>::new();
    buf.try_extend_from_slice(anchor_lang::event::EVENT_IX_TAG_LE)
        .map_err(|_| ToroError::MathOverflow)?;
    anchor_lang::Event::try_write_data(event, &mut buf)?;
    let full = buf.as_slice();
    if full.len() < 8 {
        return Err(ToroError::MathOverflow.into());
    }
    anchor_lang::event::sol_log_data(&[&full[8..]]);
    if let Some((ev_auth, ev_bump)) = event_authority {
        let bump = [ev_bump];
        let seeds: &[&[u8]] = &[EVENT_AUTHORITY_SEED, &bump];
        invoke_slice(&crate::ID, &[ev_auth], &[false], &[true], full, seeds)?;
    }
    Ok(())
}

#[inline]
pub fn read_token_balance(account: &AccountView) -> Result<u64> {
    let data = account.try_borrow()?;
    if data.len() < 72 {
        return Err(ToroError::InvalidTokenAccount.into());
    }
    Ok(u64::from_le_bytes(data[64..72].try_into().unwrap()))
}

#[inline]
pub fn read_mint_supply_and_decimals(mint: &AccountView) -> Result<(u64, u8)> {
    let data = mint.try_borrow()?;
    let parsed = ParsedMint::parse(&data).map_err(|_| ToroError::InvalidMint)?;
    Ok((parsed.supply, parsed.decimals))
}

/// Verifies a 0-custody PDA-owned token account (no delegate, no close_authority).
pub fn verify_pda_token_account(
    account: &AccountView,
    expected_mint: &Address,
    expected_owner: &Address,
    expected_token_program: &Address,
) -> Result<u64> {
    require!(
        is_supported_token_program(expected_token_program)
            && account.owned_by(expected_token_program),
        ToroError::InvalidTokenProgram
    );
    let data = account.try_borrow()?;
    let parsed = ParsedTokenAccount::parse(&data).map_err(|_| ToroError::InvalidTokenAccount)?;
    require!(
        addr_eq(&parsed.mint, expected_mint)
            && addr_eq(&parsed.owner, expected_owner)
            && !parsed.has_delegate
            && !parsed.has_close_authority,
        ToroError::InvalidTokenAccount
    );
    Ok(parsed.amount)
}

pub fn verify_token_account_of(
    account: &AccountView,
    expected_mint: &Address,
    expected_token_program: &Address,
) -> Result<ParsedTokenAccount> {
    require!(
        is_supported_token_program(expected_token_program)
            && account.owned_by(expected_token_program),
        ToroError::InvalidTokenProgram
    );
    let data = account.try_borrow()?;
    let parsed = ParsedTokenAccount::parse(&data).map_err(|_| ToroError::InvalidTokenAccount)?;
    require!(
        addr_eq(&parsed.mint, expected_mint),
        ToroError::InvalidTokenAccount
    );
    Ok(parsed)
}

pub fn parse_stake_pool(
    stake_pool: &AccountView,
    expected_program: Option<&Address>,
) -> Result<(ParsedStakePool, Address, Address)> {
    let owner = *stake_pool.owner();
    require!(
        is_pinned_stake_pool_program(&owner),
        ToroError::InvalidStakePoolProgram
    );
    if let Some(exp) = expected_program {
        require!(addr_eq(&owner, exp), ToroError::InvalidStakePoolProgram);
    }
    let data = stake_pool.try_borrow()?;
    let parsed = ParsedStakePool::parse(&data).map_err(|_| ToroError::InvalidStakePool)?;
    drop(data);
    let (withdraw_auth, _) = derive_stake_pool_withdraw_authority(stake_pool.address(), &owner);
    Ok((parsed, owner, withdraw_auth))
}

#[cfg(feature = "vault-wrap")]
#[allow(clippy::too_many_arguments)]
pub fn system_create_account(
    payer: &AccountView,
    new_account: &AccountView,
    lamports: u64,
    space: u64,
    owner: &Address,
    new_account_seeds: &[&[u8]],
) -> Result<()> {
    let mut data = [0u8; 52];
    data[0..4].copy_from_slice(&0u32.to_le_bytes()); // CreateAccount
    data[4..12].copy_from_slice(&lamports.to_le_bytes());
    data[12..20].copy_from_slice(&space.to_le_bytes());
    data[20..52].copy_from_slice(owner.as_ref());
    let n_acc = [payer, new_account];
    let metas = [
        InstructionAccount::new(payer.address(), true, true),
        InstructionAccount::new(new_account.address(), true, true),
    ];
    let ix = InstructionView {
        program_id: &SYSTEM_PROGRAM_ID,
        accounts: &metas,
        data: &data,
    };
    let seed_arr = make_signer_seeds(new_account_seeds)?;
    let signer = PSigner::from(&seed_arr[..new_account_seeds.len()]);
    invoke_signed_with_bounds::<2, _>(&ix, &n_acc, &[signer])?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn token_transfer_checked(
    token_program: &Address,
    source: &AccountView,
    mint: &AccountView,
    destination: &AccountView,
    authority: &AccountView,
    amount: u64,
    decimals: u8,
    pda_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_supported_token_program(token_program),
        ToroError::InvalidTokenProgram
    );
    let mut data = [0u8; 10];
    data[0] = 12; // TransferChecked
    data[1..9].copy_from_slice(&amount.to_le_bytes());
    data[9] = decimals;
    invoke_fixed(
        token_program,
        [source, mint, destination, authority],
        [true, false, true, false],
        [false, false, false, true],
        &data,
        pda_seeds,
    )
}

#[cfg(feature = "vault-wrap")]
pub fn token_mint_to(
    token_program: &Address,
    mint: &AccountView,
    destination: &AccountView,
    authority: &AccountView,
    amount: u64,
    pda_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_supported_token_program(token_program),
        ToroError::InvalidTokenProgram
    );
    let mut data = [0u8; 9];
    data[0] = 7; // MintTo
    data[1..9].copy_from_slice(&amount.to_le_bytes());
    invoke_fixed(
        token_program,
        [mint, destination, authority],
        [true, true, false],
        [false, false, true],
        &data,
        pda_seeds,
    )
}

pub fn token_burn(
    token_program: &Address,
    account: &AccountView,
    mint: &AccountView,
    authority: &AccountView,
    amount: u64,
    pda_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_supported_token_program(token_program),
        ToroError::InvalidTokenProgram
    );
    let mut data = [0u8; 9];
    data[0] = 8; // Burn
    data[1..9].copy_from_slice(&amount.to_le_bytes());
    invoke_fixed(
        token_program,
        [account, mint, authority],
        [true, true, false],
        [false, false, true],
        &data,
        pda_seeds,
    )
}

#[cfg(feature = "vault-wrap")]
pub fn token_initialize_account3(
    token_program: &Address,
    account: &AccountView,
    mint: &AccountView,
    owner: &Address,
) -> Result<()> {
    require!(
        is_supported_token_program(token_program),
        ToroError::InvalidTokenProgram
    );
    let mut data = [0u8; 33];
    data[0] = 18; // InitializeAccount3
    data[1..33].copy_from_slice(owner.as_ref());
    invoke_fixed(
        token_program,
        [account, mint],
        [true, false],
        [false, false],
        &data,
        &[],
    )
}

#[cfg(feature = "vault-wrap")]
pub fn token_initialize_mint2(
    token_program: &Address,
    mint: &AccountView,
    decimals: u8,
    mint_authority: &Address,
    freeze_authority: Option<&Address>,
) -> Result<()> {
    require!(
        is_supported_token_program(token_program),
        ToroError::InvalidTokenProgram
    );
    let mut data = [0u8; 67];
    data[0] = 20; // InitializeMint2
    data[1] = decimals;
    data[2..34].copy_from_slice(mint_authority.as_ref());
    let len = if let Some(freeze) = freeze_authority {
        data[34] = 1;
        data[35..67].copy_from_slice(freeze.as_ref());
        67
    } else {
        data[34] = 0;
        35
    };
    invoke_fixed(token_program, [mint], [true], [false], &data[..len], &[])
}

#[cfg(feature = "vault-wrap")]
pub fn initialize_transfer_fee_config(
    mint: &AccountView,
    config_authority: &Address,
    withdraw_withheld_authority: &Address,
    transfer_fee_basis_points: u16,
    maximum_fee: u64,
) -> Result<()> {
    let mut data = [0u8; 2 + 33 + 33 + 2 + 8];
    data[0] = 26;
    data[1] = 0;
    data[2] = 1;
    data[3..35].copy_from_slice(config_authority.as_ref());
    data[35] = 1;
    data[36..68].copy_from_slice(withdraw_withheld_authority.as_ref());
    data[68..70].copy_from_slice(&transfer_fee_basis_points.to_le_bytes());
    data[70..78].copy_from_slice(&maximum_fee.to_le_bytes());
    invoke_fixed(&TOKEN_2022_PROGRAM_ID, [mint], [true], [false], &data, &[])
}

pub fn harvest_withheld_tokens_to_mint(
    mint: &AccountView,
    sources: &[AccountView],
) -> Result<()> {
    if sources.is_empty() {
        return Ok(());
    }
    let mut accounts: Vec<&AccountView> = Vec::with_capacity(1 + sources.len());
    let mut writable: Vec<bool> = Vec::with_capacity(1 + sources.len());
    accounts.push(mint);
    writable.push(true);
    for src in sources {
        accounts.push(src);
        writable.push(true);
    }
    invoke_dynamic(&TOKEN_2022_PROGRAM_ID, &accounts, &writable, &[26, 4])
}

pub fn withdraw_withheld_tokens_from_mint(
    mint: &AccountView,
    destination: &AccountView,
    authority: &AccountView,
    pda_seeds: &[&[u8]],
) -> Result<()> {
    invoke_fixed(
        &TOKEN_2022_PROGRAM_ID,
        [mint, destination, authority],
        [true, true, false],
        [false, false, true],
        &[26, 2],
        pda_seeds,
    )
}

pub fn set_transfer_fee(
    mint: &AccountView,
    authority: &AccountView,
    fee_bps: u16,
    max_fee: u64,
    pda_seeds: &[&[u8]],
) -> Result<()> {
    let mut data = [0u8; 12];
    data[0] = 26;
    data[1] = 5;
    data[2..4].copy_from_slice(&fee_bps.to_le_bytes());
    data[4..12].copy_from_slice(&max_fee.to_le_bytes());
    invoke_fixed(
        &TOKEN_2022_PROGRAM_ID,
        [mint, authority],
        [true, false],
        [false, true],
        &data,
        pda_seeds,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn deposit_sol(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    withdraw_authority: &AccountView,
    reserve_stake: &AccountView,
    funding_account: &AccountView,
    dest_pool_ata: &AccountView,
    manager_fee_ata: &AccountView,
    referrer_ata: &AccountView,
    pool_mint: &AccountView,
    system_program: &AccountView,
    token_program: &AccountView,
    lamports: u64,
    funder_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    let data = encode_deposit_sol(lamports);
    invoke_fixed(
        stake_pool_program,
        [
            stake_pool,
            withdraw_authority,
            reserve_stake,
            funding_account,
            dest_pool_ata,
            manager_fee_ata,
            referrer_ata,
            pool_mint,
            system_program,
            token_program,
        ],
        [true, false, true, true, true, true, true, true, false, false],
        [
            false, false, false, true, false, false, false, false, false, false,
        ],
        &data,
        funder_seeds,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn deposit_sol_with_slippage(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    withdraw_authority: &AccountView,
    reserve_stake: &AccountView,
    funding_account: &AccountView,
    dest_pool_ata: &AccountView,
    manager_fee_ata: &AccountView,
    referrer_ata: &AccountView,
    pool_mint: &AccountView,
    system_program: &AccountView,
    token_program: &AccountView,
    lamports: u64,
    min_pool_tokens_out: u64,
    funder_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    let data = encode_deposit_sol_with_slippage(lamports, min_pool_tokens_out);
    invoke_fixed(
        stake_pool_program,
        [
            stake_pool,
            withdraw_authority,
            reserve_stake,
            funding_account,
            dest_pool_ata,
            manager_fee_ata,
            referrer_ata,
            pool_mint,
            system_program,
            token_program,
        ],
        [true, false, true, true, true, true, true, true, false, false],
        [
            false, false, false, true, false, false, false, false, false, false,
        ],
        &data,
        funder_seeds,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn withdraw_sol(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    withdraw_authority: &AccountView,
    user_transfer_authority: &AccountView,
    burn_from_ata: &AccountView,
    reserve_stake: &AccountView,
    dest_lamports: &AccountView,
    manager_fee_ata: &AccountView,
    pool_mint: &AccountView,
    clock: &AccountView,
    stake_history: &AccountView,
    stake_program: &AccountView,
    token_program: &AccountView,
    pool_tokens: u64,
    burner_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    let data = encode_withdraw_sol(pool_tokens);
    invoke_fixed(
        stake_pool_program,
        [
            stake_pool,
            withdraw_authority,
            user_transfer_authority,
            burn_from_ata,
            reserve_stake,
            dest_lamports,
            manager_fee_ata,
            pool_mint,
            clock,
            stake_history,
            stake_program,
            token_program,
        ],
        [
            true, false, false, true, true, true, true, true, false, false, false, false,
        ],
        [
            false, false, true, false, false, false, false, false, false, false, false, false,
        ],
        &data,
        burner_seeds,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn withdraw_sol_with_slippage(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    withdraw_authority: &AccountView,
    user_transfer_authority: &AccountView,
    burn_from_ata: &AccountView,
    reserve_stake: &AccountView,
    dest_lamports: &AccountView,
    manager_fee_ata: &AccountView,
    pool_mint: &AccountView,
    clock: &AccountView,
    stake_history: &AccountView,
    stake_program: &AccountView,
    token_program: &AccountView,
    pool_tokens: u64,
    min_lamports_out: u64,
    burner_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    let data = encode_withdraw_sol_with_slippage(pool_tokens, min_lamports_out);
    invoke_fixed(
        stake_pool_program,
        [
            stake_pool,
            withdraw_authority,
            user_transfer_authority,
            burn_from_ata,
            reserve_stake,
            dest_lamports,
            manager_fee_ata,
            pool_mint,
            clock,
            stake_history,
            stake_program,
            token_program,
        ],
        [
            true, false, false, true, true, true, true, true, false, false, false, false,
        ],
        [
            false, false, true, false, false, false, false, false, false, false, false, false,
        ],
        &data,
        burner_seeds,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn update_stake_pool_balance(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    withdraw_authority: &AccountView,
    validator_list: &AccountView,
    reserve_stake: &AccountView,
    manager_fee_ata: &AccountView,
    pool_mint: &AccountView,
    token_program: &AccountView,
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    invoke_fixed(
        stake_pool_program,
        [
            stake_pool,
            withdraw_authority,
            validator_list,
            reserve_stake,
            manager_fee_ata,
            pool_mint,
            token_program,
        ],
        [true, false, true, false, true, true, false],
        [false, false, false, false, false, false, false],
        &[IX_UPDATE_STAKE_POOL_BALANCE],
        &[],
    )
}

pub fn set_stake_pool_manager(
    stake_pool_program: &Address,
    stake_pool: &AccountView,
    current_manager: &AccountView,
    new_manager: &AccountView,
    new_manager_fee_ata: &AccountView,
    new_manager_seeds: &[&[u8]],
) -> Result<()> {
    require!(
        is_pinned_stake_pool_program(stake_pool_program),
        ToroError::InvalidStakePoolProgram
    );
    invoke_fixed(
        stake_pool_program,
        [stake_pool, current_manager, new_manager, new_manager_fee_ata],
        [true, false, false, false],
        [false, true, true, false],
        &[IX_SET_MANAGER],
        new_manager_seeds,
    )
}

// =============================================================================
// Orca Whirlpool Config PDA CPIs (CollectProtocolFeesV2, SetFeeRate, SetProtocolFeeRate)
// =============================================================================

pub const IX_COLLECT_PROTOCOL_FEES_V2: [u8; 8] = [103, 128, 222, 134, 114, 200, 22, 200];
pub const IX_SET_FEE_RATE: [u8; 8] = [53, 243, 137, 65, 8, 140, 158, 6];
pub const IX_SET_PROTOCOL_FEE_RATE: [u8; 8] = [95, 7, 4, 50, 154, 79, 156, 131];

pub fn orca_collect_protocol_fees_v2(
    accounts: [&AccountView; 12],
    auth_seeds: &[&[u8]],
) -> Result<()> {
    // [config, whirlpool(w), collect_auth(s), mint_a, mint_b, vault_a(w), vault_b(w),
    //  dest_a(w), dest_b(w), tp_a, tp_b, memo]
    let mut data = [0u8; 9];
    data[0..8].copy_from_slice(&IX_COLLECT_PROTOCOL_FEES_V2);
    data[8] = 0; // remaining_accounts_info = None
    invoke_fixed(
        &ORCA_WHIRLPOOL_PROGRAM_ID,
        accounts,
        [
            false, true, false, false, false, true, true, true, true, false, false, false,
        ],
        [
            false, false, true, false, false, false, false, false, false, false, false, false,
        ],
        &data,
        auth_seeds,
    )
}

pub fn orca_set_fee_rate(
    config: &AccountView,
    whirlpool: &AccountView,
    fee_authority: &AccountView,
    fee_rate: u16,
    auth_seeds: &[&[u8]],
) -> Result<()> {
    let mut data = [0u8; 10];
    data[0..8].copy_from_slice(&IX_SET_FEE_RATE);
    data[8..10].copy_from_slice(&fee_rate.to_le_bytes());
    invoke_fixed(
        &ORCA_WHIRLPOOL_PROGRAM_ID,
        [config, whirlpool, fee_authority],
        [false, true, false],
        [false, false, true],
        &data,
        auth_seeds,
    )
}

pub fn orca_set_protocol_fee_rate(
    config: &AccountView,
    whirlpool: &AccountView,
    fee_authority: &AccountView,
    protocol_fee_rate: u16,
    auth_seeds: &[&[u8]],
) -> Result<()> {
    let mut data = [0u8; 10];
    data[0..8].copy_from_slice(&IX_SET_PROTOCOL_FEE_RATE);
    data[8..10].copy_from_slice(&protocol_fee_rate.to_le_bytes());
    invoke_fixed(
        &ORCA_WHIRLPOOL_PROGRAM_ID,
        [config, whirlpool, fee_authority],
        [false, true, false],
        [false, false, true],
        &data,
        auth_seeds,
    )
}
