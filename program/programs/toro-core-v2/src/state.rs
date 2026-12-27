//! Zero-copy `#![no_std]` Pod account state, PDA seeds, events, and errors
//! for the compact immutable `toro-core-v2` program.
//!
//! Hard invariants enforced at the type and handler layer:
//! - Zero discretionary EOA override key on `ProtocolConfig`, `LaunchedLst`, or `WrapVault`.
//! - `creator_harvest_bps` is permanently `0` (zero discretionary creator skim).
//! - All `FeeLever`s run strictly in `FeeLeverMode::AutoTwap` with `creator = [0u8; 32]`.
//! - Real-time lag-integrated TWAP ratchet/decay (`TwapRingBuffer`) and PR #1508
//!   `SlotReferenceFee` quadratic repetition ratchet remain live and permissionless.

use anchor_lang::prelude::*;
use toro_common::{
    ActorRefState, AggroPreset, FeeLever, FeeLeverMode, SlotReferenceFeeConfig, TwapRingBuffer,
    DEFAULT_ADD_LIQ_SHARE_BPS, DEFAULT_BURN_SHARE_BPS, MAX_CRANK_TIP_BPS, MAX_PROTOCOL_FEE_BPS,
    Q64, ZERO_CREATOR,
};

// =============================================================================
// PDA Seeds (Distinct v2 Namespace)
// =============================================================================

pub const PROTOCOL_CONFIG_SEED: &[u8] = b"v2-config";
pub const TOROSOL_SINK_VAULT_SEED: &[u8] = b"v2-sink";
pub const LAUNCHED_LST_SEED: &[u8] = b"v2-lst";
pub const POL_VAULT_SEED: &[u8] = b"v2-pol";
pub const ACTOR_REF_SEED: &[u8] = b"v2-actor-ref";
pub const WRAP_VAULT_SEED: &[u8] = b"v2-wrap-vault";
pub const WRAP_MINT_SEED: &[u8] = b"v2-wrap-mint";
pub const WRAP_ESCROW_SEED: &[u8] = b"v2-wrap-escrow";
pub const WRAP_FEE_VAULT_SEED: &[u8] = b"v2-wrap-fee";
pub const ORCA_CONFIG_AUTH_SEED: &[u8] = b"v2-orca-auth";
pub const ORCA_POOL_LEVER_SEED: &[u8] = b"v2-orca-pool";
pub const EVENT_AUTHORITY_SEED: &[u8] = b"__event_authority";

/// Immutable hard bounds (referenced by Lean 4.36 extreme/boundary proofs).
pub const MIN_BURN_SHARE_BPS_V2: u16 = 5_000;
pub const MAX_BURN_SHARE_BPS_V2: u16 = 9_000;
pub const DEFAULT_MIN_INITIAL_WRAP: u64 = 1_000;
pub const MAX_ORCA_FEE_RATE: u16 = 60_000;
pub const MAX_ORCA_PROTOCOL_FEE_RATE: u16 = 2_500;
pub const MINT_CAPACITY: u64 = u64::MAX;

/// Token-2022 exact account sizes for `Mint + TransferFeeConfig` and `Account + TransferFeeAmount`.
pub const T22_MINT_TRANSFER_FEE_LEN: usize = 278;
pub const T22_ACCOUNT_TRANSFER_FEE_LEN: usize = 178;

/// Source tags for `ToroSolBurnedToSink` indexing.
pub const SINK_SOURCE_DIRECT: u8 = 0;
pub const SINK_SOURCE_LST_CRANK: u8 = 1;
pub const SINK_SOURCE_WRAP_CRANK: u8 = 2;
pub const SINK_SOURCE_SLOT_REF_FEE: u8 = 3;

/// Bit flags for `LaunchedLst::pool_fee_flags`.
pub const POOL_FEE_FLAG_PDA_MANAGER: u8 = 0x01;
pub const POOL_FEE_FLAG_INITIALIZED: u8 = 0x02;

// =============================================================================
// Zero-Copy Pod Accounts
// =============================================================================

/// Singleton immutable protocol configuration PDA (`[PROTOCOL_CONFIG_SEED]`).
/// Holds zero admin/EOA authority field and defaults to `0%` deposit/launch fee.
#[account]
pub struct ProtocolConfig {
    pub torosol_mint: Address,
    pub torosol_stake_pool: Address,
    pub torosol_stake_pool_program: Address,
    pub total_torosol_burned: u64,
    pub total_sol_burned_to_sink: u64,
    pub total_launches: u64,
    pub total_wraps: u64,
    pub protocol_fee_bps: u16,
    pub crank_tip_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub aggro_preset: u8,
    pub bump: u8,
    pub sink_bump: u8,
    pub _pad: [u8; 5],
    pub protocol_fee_lever: FeeLever,
    pub slot_ref_config: SlotReferenceFeeConfig,
    pub twap_ring: TwapRingBuffer,
}

impl ProtocolConfig {
    #[allow(clippy::too_many_arguments)]
    pub fn init_immutable(
        &mut self,
        torosol_mint: Address,
        torosol_stake_pool: Address,
        torosol_stake_pool_program: Address,
        protocol_fee_bps: u16,
        crank_tip_bps: u16,
        burn_share_bps: u16,
        preset: AggroPreset,
        bump: u8,
        sink_bump: u8,
        now_ts: i64,
        now_slot: u64,
    ) -> Result<()> {
        require!(
            protocol_fee_bps <= MAX_PROTOCOL_FEE_BPS
                && crank_tip_bps <= MAX_CRANK_TIP_BPS
                && (MIN_BURN_SHARE_BPS_V2..=MAX_BURN_SHARE_BPS_V2).contains(&burn_share_bps),
            ToroError::InvalidBps
        );
        let add_liq_share_bps = 10_000u16 - burn_share_bps;
        let protocol_fee_lever = FeeLever::from_preset_protocol(
            preset,
            FeeLeverMode::AutoTwap,
            ZERO_CREATOR,
            Some(protocol_fee_bps),
        )
        .map_err(|_| ToroError::InvalidBps)?;

        let mut twap_ring = TwapRingBuffer::default();
        twap_ring
            .init_from_preset(preset, Q64, now_ts, now_slot)
            .map_err(|_| ToroError::InvalidFeeLeverMode)?;

        self.torosol_mint = torosol_mint;
        self.torosol_stake_pool = torosol_stake_pool;
        self.torosol_stake_pool_program = torosol_stake_pool_program;
        self.total_torosol_burned = 0;
        self.total_sol_burned_to_sink = 0;
        self.total_launches = 0;
        self.total_wraps = 0;
        self.protocol_fee_bps = protocol_fee_bps;
        self.crank_tip_bps = crank_tip_bps;
        self.burn_share_bps = burn_share_bps;
        self.add_liq_share_bps = add_liq_share_bps;
        self.aggro_preset = preset as u8;
        self.bump = bump;
        self.sink_bump = sink_bump;
        self._pad = [0u8; 5];
        self.protocol_fee_lever = protocol_fee_lever;
        self.slot_ref_config = SlotReferenceFeeConfig::from_preset(preset);
        self.twap_ring = twap_ring;
        Ok(())
    }
}

/// Per-LST immutable registry PDA (`[LAUNCHED_LST_SEED, mint]`).
/// Holds Token-2022 `transfer_fee_config_authority` and `withdraw_withheld_authority`
/// with zero EOA override and zero creator harvest cut.
#[account]
pub struct LaunchedLst {
    pub mint: Address,
    pub stake_pool: Address,
    pub stake_pool_program: Address,
    pub withdraw_authority: Address,
    pub reserve_stake: Address,
    pub validator_list: Address,
    pub manager_fee_account: Address,
    pub pol_vault_pda: Address,
    pub total_harvested: u64,
    pub total_burned: u64,
    pub total_liq_routed: u64,
    pub total_torosol_burned: u64,
    pub total_crank_tips: u64,
    pub launch_slot: u64,
    pub min_harvest_threshold: u64,
    pub last_harvest_ts: i64,
    pub last_epoch_cranked: u64,
    pub min_crank_cooldown_secs: u32,
    pub transfer_fee_bps: u16,
    pub hard_fee_ceiling_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub sol_deposit_fee_bps: u16,
    pub sol_withdrawal_fee_bps: u16,
    pub aggro_preset: u8,
    pub decimals: u8,
    pub bump: u8,
    pub pol_vault_bump: u8,
    pub pool_fee_flags: u8,
    pub _pad: [u8; 3],
    pub transfer_fee_lever: FeeLever,
    pub slot_ref_config: SlotReferenceFeeConfig,
    pub twap_ring: TwapRingBuffer,
}

/// Minimal PR #694 appreciating-floor wrapper vault PDA (`[WRAP_VAULT_SEED, unwrapped_mint, vault_id_le]`).
/// Supports classic-SPL or native Token-2022 underlying mints; emits a native Token-2022
/// `TransferFeeConfig` wrapped mint with zero EOA override and `0%` default wrap fee.
#[account]
pub struct WrapVault {
    pub unwrapped_mint: Address,
    pub unwrapped_token_program: Address,
    pub wrapped_mint: Address,
    pub escrow: Address,
    pub fee_vault: Address,
    pub pol_vault_pda: Address,
    pub vault_id: u64,
    pub min_initial_wrap: u64,
    pub min_harvest_threshold: u64,
    pub total_wrapped_burned: u64,
    pub total_liq_routed: u64,
    pub total_crank_tips: u64,
    pub total_slot_ref_fees: u64,
    pub hard_fee_ceiling_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub crank_tip_bps: u16,
    pub aggro_preset: u8,
    pub unwrapped_decimals: u8,
    pub bump: u8,
    pub wrapped_mint_bump: u8,
    pub escrow_bump: u8,
    pub fee_vault_bump: u8,
    pub pol_vault_bump: u8,
    pub _pad: u8,
    pub transfer_fee_lever: FeeLever,
    pub slot_ref_config: SlotReferenceFeeConfig,
    pub twap_ring: TwapRingBuffer,
}

/// Per-actor PR #1508 `SlotReferenceFee` tracking PDA (`[ACTOR_REF_SEED, scope, actor]`).
#[account]
pub struct ActorRefCounter {
    pub scope: Address,
    pub actor: Address,
    pub state: ActorRefState,
    pub bump: u8,
    pub _pad: [u8; 7],
}

/// Per-Whirlpool deterministic AutoTwap fee-rate and protocol-fee-rate lever PDA
/// (`[ORCA_POOL_LEVER_SEED, whirlpool]`). Zero discretionary EOA override.
#[account]
pub struct OrcaPoolLever {
    pub whirlpools_config: Address,
    pub whirlpool: Address,
    pub hard_fee_rate_ceiling: u16,
    pub hard_protocol_fee_rate_ceiling: u16,
    pub aggro_preset: u8,
    pub bump: u8,
    pub auth_bump: u8,
    pub _pad: [u8; 1],
    pub pool_fee_lever: FeeLever,
    pub protocol_fee_lever: FeeLever,
    pub twap_ring: TwapRingBuffer,
}

// Compile-time default sanity checks.
const _: () = assert!(DEFAULT_BURN_SHARE_BPS == 6_000);
const _: () = assert!(DEFAULT_ADD_LIQ_SHARE_BPS == 4_000);
const _: () = assert!(DEFAULT_BURN_SHARE_BPS + DEFAULT_ADD_LIQ_SHARE_BPS == 10_000);

// =============================================================================
// Events (Logged + Optional Self-CPI)
// =============================================================================

#[event]
pub struct ConfigInitialized {
    pub torosol_mint: Address,
    pub protocol_fee_bps: u16,
    pub crank_tip_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub aggro_preset: u8,
}

#[event]
pub struct LstRegistered {
    pub mint: Address,
    pub stake_pool: Address,
    pub stake_pool_program: Address,
    pub pol_vault_pda: Address,
    pub active_fee_bps: u16,
    pub hard_fee_ceiling_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub aggro_preset: u8,
    pub launch_slot: u64,
}

#[event]
pub struct LstCrankHarvested {
    pub mint: Address,
    pub cranker: Address,
    pub harvested: u64,
    pub burned_lst: u64,
    pub add_liq_lst: u64,
    pub protocol_fee_lst: u64,
    pub torosol_burned: u64,
    pub crank_tip: u64,
    pub nav_after_x64_lo: u64,
    pub nav_after_x64_hi: u64,
}

#[event]
pub struct ToroSolBurnedToSink {
    pub funder: Address,
    pub sol_lamports: u64,
    pub torosol_burned: u64,
    pub total_torosol_burned: u64,
    pub source_tag: u8,
}

#[event]
pub struct FeeLeverCranked {
    pub scope: Address,
    pub old_bps: u16,
    pub new_bps: u16,
    pub twap_vol_bps: u16,
    pub observed: u8,
    pub slot: u64,
}

#[event]
pub struct SlotRefFeeAssessed {
    pub scope: Address,
    pub actor: Address,
    pub pre_fee_amount: u64,
    pub effective_bps: u16,
    pub fee_amount: u64,
    pub own_slot_ordinal: u64,
    pub window_m: u64,
    pub slot: u64,
}

#[event]
pub struct WrapVaultCreated {
    pub unwrapped_mint: Address,
    pub wrapped_mint: Address,
    pub vault_id: u64,
    pub hard_fee_ceiling_bps: u16,
    pub burn_share_bps: u16,
    pub add_liq_share_bps: u16,
    pub aggro_preset: u8,
}

#[event]
pub struct WrapCrankHarvested {
    pub wrapped_mint: Address,
    pub cranker: Address,
    pub harvested: u64,
    pub burned: u64,
    pub add_liq: u64,
    pub crank_tip: u64,
    pub nav_after_x64_lo: u64,
    pub nav_after_x64_hi: u64,
}

#[event]
pub struct OrcaProtocolFeesCollected {
    pub whirlpool: Address,
    pub whirlpools_config: Address,
    pub received_a: u64,
    pub received_b: u64,
    pub burned_a: u64,
    pub burned_b: u64,
    pub pol_a: u64,
    pub pol_b: u64,
    pub retained_a: u64,
    pub retained_b: u64,
}

#[event]
pub struct OrcaFeeRatesCranked {
    pub whirlpool: Address,
    pub old_fee_rate: u16,
    pub new_fee_rate: u16,
    pub old_protocol_fee_rate: u16,
    pub new_protocol_fee_rate: u16,
    pub twap_vol_bps: u16,
    pub observed: u8,
    pub slot: u64,
}

// =============================================================================
// Error Enum
// =============================================================================

#[error_code]
pub enum ToroError {
    #[msg("Basis points exceed hard immutable bound")]
    InvalidBps,
    #[msg("StakePool program ID is not one of the 3 pinned SPL-family programs")]
    InvalidStakePoolProgram,
    #[msg("Zero output after floor rounding")]
    ZeroOutput,
    #[msg("Slippage floor not met on post-CPI balance delta")]
    SlippageExceeded,
    #[msg("Arithmetic overflow or division by zero")]
    MathOverflow,
    #[msg("Unauthorized account or authority mismatch")]
    Unauthorized,
    #[msg("Invalid or spoofed StakePool account layout")]
    InvalidStakePool,
    #[msg("Re-derived StakePool withdraw authority mismatch")]
    InvalidWithdrawAuthority,
    #[msg("Invalid Token-2022 or SPL mint account")]
    InvalidMint,
    #[msg("Invalid token program ID")]
    InvalidTokenProgram,
    #[msg("Unsupported or unsafe Token-2022 mint extension")]
    InvalidExtension,
    #[msg("Amount must be strictly positive")]
    ZeroAmount,
    #[msg("Permissionless crank cooldown has not elapsed")]
    CooldownActive,
    #[msg("Initial wrap amount below anti-inflation minimum")]
    InitialWrapTooSmall,
    #[msg("Duplicate mutable account substitution rejected")]
    DuplicateAccount,
    #[msg("Invalid FeeLeverMode discriminant")]
    InvalidFeeLeverMode,
    #[msg("Invalid AggroPreset discriminant")]
    InvalidAggroPreset,
    #[msg("Invalid PR #1508 SlotReferenceFeeConfig")]
    InvalidSlotRefConfig,
    #[msg("Invalid or delegated/closeable PDA token account")]
    InvalidTokenAccount,
    #[msg("Mint transfer_fee_config_authority or withdraw_withheld_authority is not expected PDA")]
    InvalidTransferFeeAuthority,
    #[msg("Non-monotonic timestamp rejected")]
    NonMonotonicTimestamp,
    #[msg("StakePool has gated sol_deposit_authority or sol_withdraw_authority")]
    StakePoolGated,
    #[msg("StakePool default deposit fee must be 0%")]
    NonZeroDepositFee,
    #[msg("PR #694 backing-per-token floor monotonicity violated")]
    FloorViolation,
    #[msg("StakePool balance already updated in current epoch")]
    EpochAlreadyUpdated,
    #[msg("Unexpected account owner")]
    InvalidAccountOwner,
    #[msg("Invalid Orca Whirlpool or WhirlpoolsConfig account")]
    InvalidPool,
}
