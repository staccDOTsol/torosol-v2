# Orca `WhirlpoolsConfig` PDA Handover Specification (Unsigned)

This document specifies the **unsigned** transactions required to hand control of an existing Orca `WhirlpoolsConfig` (`whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`) to `toro-core-v2`'s immutable PDA (`[b"v2-orca-auth"]`). Do NOT broadcast any step without explicit user confirmation AND after `toro-core-v2` is deployed, ProgramData SHA-256 verified, and `upgrade_authority == None`.

## 1. Derived target PDA

- Program ID: `<TORO_CORE_V2_PROGRAM_ID>` (currently placeholder `6g7Q98dA97xS3h45LejAWmWebMBETxvRNESEYPMNqM6P`; replace via `scripts/set_program_id.py` before deploy).
- Authority PDA: `find_program_address([b"v2-orca-auth"], <TORO_CORE_V2_PROGRAM_ID>)`.
- Immutable property: once `upgrade_authority == None` on `<TORO_CORE_V2_PROGRAM_ID>`, NO human wallet can call `set_fee_authority`, `set_collect_protocol_fees_authority`, `set_fee_rate`, `set_protocol_fee_rate`, or withdraw collected protocol fees arbitrarily.

## 2. Unsigned handover instructions (executed by current authority)

### Step A: `set_fee_authority` (irreversible once handed to PDA)
- Program: `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`
- Discriminator (`sha256("global:set_fee_authority")[..8]`): `[31, 1, 50, 87, 237, 101, 97, 132]`
- Data: `discriminator (8 B)` only (`new_fee_authority` passed as account 2)
- Accounts:
  0. `whirlpools_config` (writable)
  1. `fee_authority` (signer, current config `fee_authority`)
  2. `new_fee_authority` (readonly, `orca_config_auth` PDA)

### Step B: `set_collect_protocol_fees_authority` (irreversible once handed to PDA)
- Program: `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`
- Discriminator (`sha256("global:set_collect_protocol_fees_authority")[..8]`): `[34, 150, 93, 244, 139, 225, 233, 67]`
- Data: `discriminator (8 B)` only (`new_collect_protocol_fees_authority` passed as account 2)
- Accounts:
  0. `whirlpools_config` (writable)
  1. `collect_protocol_fees_authority` (signer, current config `collect_protocol_fees_authority`)
  2. `new_collect_protocol_fees_authority` (readonly, `orca_config_auth` PDA)

## 3. On-chain instructions exposed by `toro-core-v2` after handover

- `init_orca_pool_lever` (disc 15): verifies `fee_authority == collect_protocol_fees_authority == orca_config_auth PDA`, seeds `OrcaPoolLever` PDA (`[b"v2-orca-pool", whirlpool]`) with strict `AutoTwap` mode (`ZERO_CREATOR`), `min = 0` to Orca hard cap (`60_000` pool fee = `600 bps`, `2_500` protocol fee = `25%`).
- `crank_orca_fee_rates` (disc 16): permissionlessly steps Orca `set_fee_rate` (`0..=60_000`, `6%` = `600 bps` max) and `set_protocol_fee_rate` (`0..=2_500`, `25%` of swap fee max) using the pool's on-chain `sqrt_price` lag-integrated TWAP. For Orca `AdaptiveFeeTier` pools, enable dynamic fees with `min = 0` base fee floor (note `SetAdaptiveFeeConstants` uses unix timestamps and resets volatility variables).
- `collect_orca_protocol_fees` (disc 17): permissionlessly invokes Orca `collect_protocol_fees_v2` (native Token-2022 + Memo + net-of-transfer-fee delta accounting).
  - If a side's mint equals `config.torosol_mint`, executes the immutable `burn_share_bps / add_liq_share_bps` conservation split (`token_burn` with rounding dust -> burn, `add_liq_amount` -> `pol_vault` PDA).
  - If a side's mint is another token (e.g. `wSOL`, `USDC`, or another LST), retains `100%` of the net received delta inside the 0-custody PDA destination account (zero EOA drain).

## 4. Verified Orca Whirlpool T22 and PDA gotchas

1. Always call `CollectProtocolFeesV2` (v1 requires classic `Tokenkeg`).
2. `CollectProtocolFeesV2` checks only destination mint, not owner; `toro-core-v2` constrains `dest_a/b` owner to `orca_config_auth` and `pol_vault_a/b` owner to `pol_vault_pda`.
3. Always measure net arrival delta (`post - pre` on `dest.amount`), not `protocol_fee_owed_a/b`, because Token-2022 withholds epoch transfer fee on destination.
4. `CollectProtocolFeesV2` transfers both sides atomically even when owed is `0`; `memo_program` is mandatory for Orca's `"TFe:"` memo, and one frozen side blocks the other.
5. Hard caps: `MAX_FEE_RATE = 60_000` (denominator `1_000_000` = `6%`), `MAX_PROTOCOL_FEE_RATE = 2_500` (denominator `10_000` = `25%` of swap fee). `SetAdaptiveFeeConstants` uses unix timestamps (not slots) and resets volatility variables. `TokenBadge` requires `ConfigFeatureFlags::TOKEN_BADGE`, gated by Orca's global admin key, not `fee_authority`.

## 5. Live config eligibility note (read-only RPC audit)

- `mac2` wallet `12Nqk2jy...` controls `382` `WhirlpoolsConfig` accounts (public keys only; no private key read), including `Fc4FwZYyBaimBsYf6EJPyNbN9Finyxcok2A6wGqVNRtf` (`default_protocol_fee_rate = 2500`, `25%`) and named configs `5gBdTqeT...` (`ORCA_TIER2`), `BwfsBwGm...` (`TIER4_JITO`), `ECvVf6Pc...` (`TIER4B_MSOL`), `qbRvfJSS...` (`TIER3B_USDT`), and `2L7Z3Acr...` (`TIER4C_INF`).
- `2JFwRaPC...` and `7f194Xfj...` are controlled by `DU9q5Jed...`, NOT `12Nqk2jy...` or `mac1` `FJCJbXdM...`; do NOT target them for `12N` handover.
- Create/assign a fresh `AdaptiveFeeTier` with `min = 0` base fee floor and `orca_config_auth` PDA as `delegated_fee_authority` (existing named tiers have `delegated_fee_authority = 11111111...`).

## 6. Warning before signing

Handing `fee_authority` and `collect_protocol_fees_authority` to an immutable PDA **cannot be undone**, because `toro-core-v2` intentionally exposes no instruction to reassign those authorities back to an EOA. Verify `scripts/verify_programdata.py --require-immutable` passes and verify `orca_config_auth` PDAs on a dry-run simulation first.
