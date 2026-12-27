//! Standalone LiteSVM 0.18 E2E suite executing the compiled `artifacts/toro_core_v2.so`
//! inside the real SBF VM alongside real `spl_token` and `spl_token_2022`.

use {
    litesvm::LiteSVM,
    solana_account::Account,
    solana_clock::Clock,
    solana_instruction::{AccountMeta, Instruction},
    solana_keypair::Keypair,
    solana_message::Message,
    solana_pubkey::Pubkey,
    solana_signer::Signer,
    solana_transaction::Transaction,
    std::path::PathBuf,
};

const PROGRAM_ID_STR: &str = "6g7Q98dA97xS3h45LejAWmWebMBETxvRNESEYPMNqM6P";
const SANCTUM_SP_STR: &str = "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY";
const TOKEN_PROGRAM_STR: &str = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_STR: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ORCA_PROGRAM_STR: &str = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
const SYSTEM_PROGRAM_STR: &str = "11111111111111111111111111111111";

const WHIRLPOOL_DISC: [u8; 8] = [63, 149, 209, 12, 225, 128, 99, 9];
const WHIRLPOOLS_CONFIG_DISC: [u8; 8] = [157, 20, 49, 224, 217, 87, 193, 254];

fn pid() -> Pubkey {
    PROGRAM_ID_STR.parse().unwrap()
}
fn sanctum_sp() -> Pubkey {
    SANCTUM_SP_STR.parse().unwrap()
}
fn token_keg() -> Pubkey {
    TOKEN_PROGRAM_STR.parse().unwrap()
}
fn token_2022() -> Pubkey {
    TOKEN_2022_STR.parse().unwrap()
}
fn orca_prog() -> Pubkey {
    ORCA_PROGRAM_STR.parse().unwrap()
}
fn sys_prog() -> Pubkey {
    SYSTEM_PROGRAM_STR.parse().unwrap()
}

fn load_elf() -> Vec<u8> {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../artifacts/toro_core_v2.so");
    std::fs::read(&p).expect("missing artifacts/toro_core_v2.so")
}

fn send_ix(svm: &mut LiteSVM, payer: &Keypair, signers: &[&Keypair], ix: Instruction) -> Result<(), String> {
    svm.expire_blockhash();
    let bh = svm.latest_blockhash();
    let msg = Message::new(&[ix], Some(&payer.pubkey()));
    let tx = Transaction::new(signers, msg, bh);
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{e:?}"))
}

fn build_stake_pool(
    manager: &Pubkey,
    withdraw_bump: u8,
    validator_list: &Pubkey,
    reserve_stake: &Pubkey,
    pool_mint: &Pubkey,
    manager_fee_account: &Pubkey,
    token_program: &Pubkey,
    total_lamports: u64,
    pool_token_supply: u64,
    sol_deposit_fee_num: u64,
    sol_deposit_gated: bool,
    sol_withdraw_gated: bool,
) -> Vec<u8> {
    let mut d = vec![0u8; 611];
    d[0] = 1; // StakePool account_type
    d[1..33].copy_from_slice(manager.as_ref());
    d[33..65].copy_from_slice(manager.as_ref()); // staker
    d[65..97].copy_from_slice(manager.as_ref()); // stake_deposit_authority
    d[97] = withdraw_bump;
    d[98..130].copy_from_slice(validator_list.as_ref());
    d[130..162].copy_from_slice(reserve_stake.as_ref());
    d[162..194].copy_from_slice(pool_mint.as_ref());
    d[194..226].copy_from_slice(manager_fee_account.as_ref());
    d[226..258].copy_from_slice(token_program.as_ref());
    d[258..266].copy_from_slice(&total_lamports.to_le_bytes());
    d[266..274].copy_from_slice(&pool_token_supply.to_le_bytes());
    d[274..282].copy_from_slice(&100u64.to_le_bytes()); // last_update_epoch
    let mut o = 330usize;
    // epoch_fee (den=10_000, num=0)
    d[o..o + 8].copy_from_slice(&10_000u64.to_le_bytes());
    o += 16;
    // next_epoch_fee = None
    d[o] = 0;
    o += 1;
    // preferred_deposit_validator_vote_address = None
    d[o] = 0;
    o += 1;
    // preferred_withdraw_validator_vote_address = None
    d[o] = 0;
    o += 1;
    // stake_deposit_fee (den=10_000, num=0)
    d[o..o + 8].copy_from_slice(&10_000u64.to_le_bytes());
    o += 16;
    // stake_withdrawal_fee (den=10_000, num=0)
    d[o..o + 8].copy_from_slice(&10_000u64.to_le_bytes());
    o += 16;
    // next_stake_withdrawal_fee = None
    d[o] = 0;
    o += 1;
    // stake_referral_fee = 0
    d[o] = 0;
    o += 1;
    // sol_deposit_authority = Option<Pubkey>
    if sol_deposit_gated {
        d[o] = 1;
        d[o + 1..o + 33].copy_from_slice(&[9u8; 32]);
        o += 33;
    } else {
        d[o] = 0;
        o += 1;
    }
    // sol_deposit_fee (den=10_000, num=sol_deposit_fee_num)
    d[o..o + 8].copy_from_slice(&10_000u64.to_le_bytes());
    d[o + 8..o + 16].copy_from_slice(&sol_deposit_fee_num.to_le_bytes());
    o += 16;
    // sol_referral_fee = 0
    d[o] = 0;
    o += 1;
    // sol_withdraw_authority = Option<Pubkey>
    if sol_withdraw_gated {
        d[o] = 1;
        d[o + 1..o + 33].copy_from_slice(&[8u8; 32]);
        o += 33;
    } else {
        d[o] = 0;
        o += 1;
    }
    // sol_withdrawal_fee (den=10_000, num=22)
    d[o..o + 8].copy_from_slice(&10_000u64.to_le_bytes());
    d[o + 8..o + 16].copy_from_slice(&22u64.to_le_bytes());
    o += 16;
    // next_sol_withdrawal_fee = None
    d[o] = 0;
    d
}

fn build_t22_mint_with_fee(
    mint_auth: &Pubkey,
    freeze_auth: Option<&Pubkey>,
    fee_cfg_auth: &Pubkey,
    withdraw_auth: &Pubkey,
    supply: u64,
    decimals: u8,
    bps: u16,
) -> Vec<u8> {
    let mut d = vec![0u8; 278];
    d[0..4].copy_from_slice(&1u32.to_le_bytes());
    d[4..36].copy_from_slice(mint_auth.as_ref());
    d[36..44].copy_from_slice(&supply.to_le_bytes());
    d[44] = decimals;
    d[45] = 1; // initialized
    if let Some(fa) = freeze_auth {
        d[46..50].copy_from_slice(&1u32.to_le_bytes());
        d[50..82].copy_from_slice(fa.as_ref());
    }
    d[165] = 1; // AccountType::Mint
    d[166..168].copy_from_slice(&1u16.to_le_bytes()); // ExtensionType::TransferFeeConfig
    d[168..170].copy_from_slice(&108u16.to_le_bytes());
    let e = 170;
    d[e..e + 32].copy_from_slice(fee_cfg_auth.as_ref());
    d[e + 32..e + 64].copy_from_slice(withdraw_auth.as_ref());
    // older_epoch = 0, older_max = u64::MAX, older_bps = bps
    d[e + 80..e + 88].copy_from_slice(&u64::MAX.to_le_bytes());
    d[e + 88..e + 90].copy_from_slice(&bps.to_le_bytes());
    // newer_epoch = 0, newer_max = u64::MAX, newer_bps = bps
    d[e + 98..e + 106].copy_from_slice(&u64::MAX.to_le_bytes());
    d[e + 106..e + 108].copy_from_slice(&bps.to_le_bytes());
    d
}

fn build_spl_mint(mint_auth: &Pubkey, supply: u64, decimals: u8) -> Vec<u8> {
    let mut d = vec![0u8; 82];
    d[0..4].copy_from_slice(&1u32.to_le_bytes());
    d[4..36].copy_from_slice(mint_auth.as_ref());
    d[36..44].copy_from_slice(&supply.to_le_bytes());
    d[44] = decimals;
    d[45] = 1;
    d
}

fn build_spl_token_account(mint: &Pubkey, owner: &Pubkey, amount: u64) -> Vec<u8> {
    let mut d = vec![0u8; 165];
    d[0..32].copy_from_slice(mint.as_ref());
    d[32..64].copy_from_slice(owner.as_ref());
    d[64..72].copy_from_slice(&amount.to_le_bytes());
    d[108] = 1; // initialized
    d
}

fn build_t22_token_account(mint: &Pubkey, owner: &Pubkey, amount: u64) -> Vec<u8> {
    let mut d = vec![0u8; 178];
    d[0..32].copy_from_slice(mint.as_ref());
    d[32..64].copy_from_slice(owner.as_ref());
    d[64..72].copy_from_slice(&amount.to_le_bytes());
    d[108] = 1;
    d[165] = 2; // AccountType::Account
    d[166..168].copy_from_slice(&2u16.to_le_bytes()); // TransferFeeAmount
    d[168..170].copy_from_slice(&8u16.to_le_bytes());
    d
}

fn read_u64(d: &[u8], off: usize) -> u64 {
    u64::from_le_bytes(d[off..off + 8].try_into().unwrap())
}

fn build_whirlpools_config(fee_auth: &Pubkey, collect_auth: &Pubkey) -> Vec<u8> {
    let mut d = vec![0u8; 108];
    d[0..8].copy_from_slice(&WHIRLPOOLS_CONFIG_DISC);
    d[8..40].copy_from_slice(fee_auth.as_ref());
    d[40..72].copy_from_slice(collect_auth.as_ref());
    d
}

fn build_whirlpool(config: &Pubkey, fee_rate: u16, proto_rate: u16, sqrt_price: u128) -> Vec<u8> {
    let mut d = vec![0u8; 653];
    d[0..8].copy_from_slice(&WHIRLPOOL_DISC);
    d[8..40].copy_from_slice(config.as_ref());
    d[41..43].copy_from_slice(&64u16.to_le_bytes());
    d[45..47].copy_from_slice(&fee_rate.to_le_bytes());
    d[47..49].copy_from_slice(&proto_rate.to_le_bytes());
    d[65..81].copy_from_slice(&sqrt_price.to_le_bytes());
    d
}

fn dummy_exec(svm: &mut LiteSVM, id: Pubkey) {
    svm.add_program(id, &load_elf()).unwrap();
}

#[test]
fn e2e_toro_core_v2_sbf_lifecycle_and_negative_guards() {
    let mut svm = LiteSVM::new();
    let program_id = pid();
    svm.add_program(program_id, &load_elf()).expect("load toro_core_v2.so");

    // Stub executable StakePool program ID and Orca program ID for registration/init tests.
    dummy_exec(&mut svm, sanctum_sp());
    dummy_exec(&mut svm, orca_prog());

    let payer = Keypair::new();
    let bob = Keypair::new();
    svm.airdrop(&payer.pubkey(), 100_000_000_000).unwrap();
    svm.airdrop(&bob.pubkey(), 10_000_000_000).unwrap();
    svm.set_sysvar(&Clock {
        slot: 1_000,
        epoch: 10,
        unix_timestamp: 1_700_000_000,
        ..Default::default()
    });

    let (config_pda, _) = Pubkey::find_program_address(&[b"v2-config"], &program_id);
    let (ev_auth, _) = Pubkey::find_program_address(&[b"__event_authority"], &program_id);

    // Canonical sink LST StakePool (0% deposit fee, solWithdrawAuthority = None).
    let torosol_mint = Pubkey::new_unique();
    let torosol_sp = Pubkey::new_unique();
    let (torosol_wauth, torosol_wbump) = Pubkey::find_program_address(&[torosol_sp.as_ref(), b"withdraw"], &sanctum_sp());
    let torosol_vlist = Pubkey::new_unique();
    let torosol_reserve = Pubkey::new_unique();
    let torosol_mgr_fee = Pubkey::new_unique();
    svm.set_account(
        torosol_mint,
        Account {
            lamports: 10_000_000,
            data: build_t22_mint_with_fee(&torosol_wauth, None, &config_pda, &config_pda, 1_000_000, 9, 300),
            owner: token_2022(),
            executable: false,
            rent_epoch: 0,
        },
    )
    .unwrap();
    svm.set_account(
        torosol_sp,
        Account {
            lamports: 10_000_000,
            data: build_stake_pool(
                &payer.pubkey(),
                torosol_wbump,
                &torosol_vlist,
                &torosol_reserve,
                &torosol_mint,
                &torosol_mgr_fee,
                &token_2022(),
                3_000_000,
                1_000_000,
                0,
                false,
                false,
            ),
            owner: sanctum_sp(),
            executable: false,
            rent_epoch: 0,
        },
    )
    .unwrap();

    // 1. init_config (disc 0) rejects invalid burn share (4999).
    let mut bad_init = vec![0u8];
    bad_init.extend_from_slice(&1_000u16.to_le_bytes());
    bad_init.extend_from_slice(&50u16.to_le_bytes());
    bad_init.extend_from_slice(&4_999u16.to_le_bytes());
    bad_init.push(2); // MostAggro
    let bad_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new(config_pda, false),
            AccountMeta::new_readonly(sanctum_sp(), false),
            AccountMeta::new_readonly(torosol_sp, false),
            AccountMeta::new_readonly(torosol_mint, false),
            AccountMeta::new_readonly(sys_prog(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
        ],
        data: bad_init,
    };
    assert!(send_ix(&mut svm, &payer, &[&payer], bad_ix).is_err(), "burn_share=4999 must fail");

    // 2. init_config (disc 0) succeeds with 60/40 split, 0% deposit fee, MostAggro AutoTwap.
    let mut ok_init = vec![0u8];
    ok_init.extend_from_slice(&1_000u16.to_le_bytes());
    ok_init.extend_from_slice(&50u16.to_le_bytes());
    ok_init.extend_from_slice(&6_000u16.to_le_bytes());
    ok_init.push(2);
    let init_ix = Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new(config_pda, false),
            AccountMeta::new_readonly(sanctum_sp(), false),
            AccountMeta::new_readonly(torosol_sp, false),
            AccountMeta::new_readonly(torosol_mint, false),
            AccountMeta::new_readonly(sys_prog(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
        ],
        data: ok_init,
    };
    send_ix(&mut svm, &payer, &[&payer], init_ix).expect("init_config should succeed");

    // 3. register_lst (disc 1) positive + negative checks.
    let lst_mint = Pubkey::new_unique();
    let (lst_pda, _) = Pubkey::find_program_address(&[b"v2-lst", lst_mint.as_ref()], &program_id);
    let lst_sp = Pubkey::new_unique();
    let (lst_wauth, lst_wbump) = Pubkey::find_program_address(&[lst_sp.as_ref(), b"withdraw"], &sanctum_sp());
    let mk_reg_ix = |mint: Pubkey, sp: Pubkey, wauth: Pubkey, pda: Pubkey| {
        let mut data = vec![1u8];
        data.push(2); // MostAggro
        data.extend_from_slice(&6_000u16.to_le_bytes());
        data.extend_from_slice(&1_000u64.to_le_bytes());
        data.extend_from_slice(&60u32.to_le_bytes());
        Instruction {
            program_id,
            accounts: vec![
                AccountMeta::new(payer.pubkey(), true),
                AccountMeta::new(config_pda, false),
                AccountMeta::new(pda, false),
                AccountMeta::new_readonly(sanctum_sp(), false),
                AccountMeta::new_readonly(sp, false),
                AccountMeta::new_readonly(wauth, false),
                AccountMeta::new_readonly(mint, false),
                AccountMeta::new_readonly(torosol_sp, false),
                AccountMeta::new_readonly(sys_prog(), false),
                AccountMeta::new_readonly(token_2022(), false),
                AccountMeta::new_readonly(ev_auth, false),
                AccountMeta::new_readonly(program_id, false),
            ],
            data,
        }
    };

    // 3a. Reject EOA transfer_fee_config_authority.
    let bad_eoa_mint = Pubkey::new_unique();
    let (bad_eoa_pda, _) = Pubkey::find_program_address(&[b"v2-lst", bad_eoa_mint.as_ref()], &program_id);
    let bad_eoa_sp = Pubkey::new_unique();
    let (bad_eoa_wauth, bad_eoa_wbump) = Pubkey::find_program_address(&[bad_eoa_sp.as_ref(), b"withdraw"], &sanctum_sp());
    svm.set_account(bad_eoa_mint, Account {
        lamports: 10_000_000,
        data: build_t22_mint_with_fee(&bad_eoa_wauth, None, &payer.pubkey(), &bad_eoa_pda, 1_000_000, 9, 300),
        owner: token_2022(), executable: false, rent_epoch: 0,
    }).unwrap();
    svm.set_account(bad_eoa_sp, Account {
        lamports: 10_000_000,
        data: build_stake_pool(&payer.pubkey(), bad_eoa_wbump, &Pubkey::new_unique(), &Pubkey::new_unique(), &bad_eoa_mint, &Pubkey::new_unique(), &token_2022(), 1_000_000, 1_000_000, 0, false, false),
        owner: sanctum_sp(), executable: false, rent_epoch: 0,
    }).unwrap();
    assert!(send_ix(&mut svm, &payer, &[&payer], mk_reg_ix(bad_eoa_mint, bad_eoa_sp, bad_eoa_wauth, bad_eoa_pda)).is_err(), "EOA fee config authority must fail");

    // 3b. Reject non-zero deposit fee.
    let bad_dep_mint = Pubkey::new_unique();
    let (bad_dep_pda, _) = Pubkey::find_program_address(&[b"v2-lst", bad_dep_mint.as_ref()], &program_id);
    let bad_dep_sp = Pubkey::new_unique();
    let (bad_dep_wauth, bad_dep_wbump) = Pubkey::find_program_address(&[bad_dep_sp.as_ref(), b"withdraw"], &sanctum_sp());
    svm.set_account(bad_dep_mint, Account {
        lamports: 10_000_000,
        data: build_t22_mint_with_fee(&bad_dep_wauth, None, &bad_dep_pda, &bad_dep_pda, 1_000_000, 9, 300),
        owner: token_2022(), executable: false, rent_epoch: 0,
    }).unwrap();
    svm.set_account(bad_dep_sp, Account {
        lamports: 10_000_000,
        data: build_stake_pool(&payer.pubkey(), bad_dep_wbump, &Pubkey::new_unique(), &Pubkey::new_unique(), &bad_dep_mint, &Pubkey::new_unique(), &token_2022(), 1_000_000, 1_000_000, 50, false, false),
        owner: sanctum_sp(), executable: false, rent_epoch: 0,
    }).unwrap();
    assert!(send_ix(&mut svm, &payer, &[&payer], mk_reg_ix(bad_dep_mint, bad_dep_sp, bad_dep_wauth, bad_dep_pda)).is_err(), "non-zero deposit fee must fail");

    // 3c. Reject gated sol_withdraw_authority.
    let bad_gate_mint = Pubkey::new_unique();
    let (bad_gate_pda, _) = Pubkey::find_program_address(&[b"v2-lst", bad_gate_mint.as_ref()], &program_id);
    let bad_gate_sp = Pubkey::new_unique();
    let (bad_gate_wauth, bad_gate_wbump) = Pubkey::find_program_address(&[bad_gate_sp.as_ref(), b"withdraw"], &sanctum_sp());
    svm.set_account(bad_gate_mint, Account {
        lamports: 10_000_000,
        data: build_t22_mint_with_fee(&bad_gate_wauth, None, &bad_gate_pda, &bad_gate_pda, 1_000_000, 9, 300),
        owner: token_2022(), executable: false, rent_epoch: 0,
    }).unwrap();
    svm.set_account(bad_gate_sp, Account {
        lamports: 10_000_000,
        data: build_stake_pool(&payer.pubkey(), bad_gate_wbump, &Pubkey::new_unique(), &Pubkey::new_unique(), &bad_gate_mint, &Pubkey::new_unique(), &token_2022(), 1_000_000, 1_000_000, 0, false, true),
        owner: sanctum_sp(), executable: false, rent_epoch: 0,
    }).unwrap();
    assert!(send_ix(&mut svm, &payer, &[&payer], mk_reg_ix(bad_gate_mint, bad_gate_sp, bad_gate_wauth, bad_gate_pda)).is_err(), "sol_withdraw_authority != None must fail");

    // 3d. Valid registration succeeds!
    svm.set_account(lst_mint, Account {
        lamports: 10_000_000,
        data: build_t22_mint_with_fee(&lst_wauth, None, &lst_pda, &lst_pda, 1_000_000, 9, 300),
        owner: token_2022(), executable: false, rent_epoch: 0,
    }).unwrap();
    svm.set_account(lst_sp, Account {
        lamports: 10_000_000,
        data: build_stake_pool(&payer.pubkey(), lst_wbump, &Pubkey::new_unique(), &Pubkey::new_unique(), &lst_mint, &Pubkey::new_unique(), &token_2022(), 2_000_000, 1_000_000, 0, false, false),
        owner: sanctum_sp(), executable: false, rent_epoch: 0,
    }).unwrap();
    send_ix(&mut svm, &payer, &[&payer], mk_reg_ix(lst_mint, lst_sp, lst_wauth, lst_pda)).expect("valid register_lst should succeed");

    // 4. Full real Token-2022 PR #694 vault wrap lifecycle (create_wrap_vault -> wrap -> harvest/burn -> unwrap + PR #1508 ratchet -> crank_wrap_fee_lever)!
    let unwrapped_mint = Pubkey::new_unique();
    svm.set_account(unwrapped_mint, Account {
        lamports: 10_000_000,
        data: build_spl_mint(&payer.pubkey(), 10_000_000_000, 6),
        owner: token_keg(), executable: false, rent_epoch: 0,
    }).unwrap();
    let vault_id = 1u64;
    let (vault_pda, _) = Pubkey::find_program_address(&[b"v2-wrap-vault", unwrapped_mint.as_ref(), &vault_id.to_le_bytes()], &program_id);
    let (wrapped_mint, _) = Pubkey::find_program_address(&[b"v2-wrap-mint", vault_pda.as_ref()], &program_id);
    let (escrow_pda, _) = Pubkey::find_program_address(&[b"v2-wrap-escrow", vault_pda.as_ref()], &program_id);
    let (fee_vault_pda, _) = Pubkey::find_program_address(&[b"v2-wrap-fee", vault_pda.as_ref()], &program_id);
    let (pol_owner, _) = Pubkey::find_program_address(&[b"v2-pol", wrapped_mint.as_ref()], &program_id);

    let mut cw_data = vec![10u8];
    cw_data.extend_from_slice(&vault_id.to_le_bytes());
    cw_data.push(2); // MostAggro (150..500 bps, init 300 bps)
    cw_data.extend_from_slice(&6_000u16.to_le_bytes()); // 60/40
    cw_data.extend_from_slice(&50u16.to_le_bytes()); // 0.5% crank tip
    cw_data.extend_from_slice(&1_000u64.to_le_bytes()); // min_initial_wrap
    cw_data.extend_from_slice(&1_000u64.to_le_bytes()); // min_harvest_threshold
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new(config_pda, false),
            AccountMeta::new(vault_pda, false),
            AccountMeta::new_readonly(unwrapped_mint, false),
            AccountMeta::new_readonly(token_keg(), false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new(escrow_pda, false),
            AccountMeta::new(fee_vault_pda, false),
            AccountMeta::new_readonly(sys_prog(), false),
            AccountMeta::new_readonly(token_2022(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
        ],
        data: cw_data,
    }).expect("create_wrap_vault should succeed");

    // Seed user unwrapped + wrapped accounts and POL vault account.
    let user_u = Pubkey::new_unique();
    let user_w = Pubkey::new_unique();
    let bob_w = Pubkey::new_unique();
    let pol_w = Pubkey::new_unique();
    svm.set_account(user_u, Account { lamports: 10_000_000, data: build_spl_token_account(&unwrapped_mint, &payer.pubkey(), 1_000_000), owner: token_keg(), executable: false, rent_epoch: 0 }).unwrap();
    svm.set_account(user_w, Account { lamports: 10_000_000, data: build_t22_token_account(&wrapped_mint, &payer.pubkey(), 0), owner: token_2022(), executable: false, rent_epoch: 0 }).unwrap();
    svm.set_account(bob_w, Account { lamports: 10_000_000, data: build_t22_token_account(&wrapped_mint, &bob.pubkey(), 0), owner: token_2022(), executable: false, rent_epoch: 0 }).unwrap();
    svm.set_account(pol_w, Account { lamports: 10_000_000, data: build_t22_token_account(&wrapped_mint, &pol_owner, 0), owner: token_2022(), executable: false, rent_epoch: 0 }).unwrap();

    // 4a. Reject dust initial wrap (< min_initial_wrap=1000).
    let mut wrap_dust = vec![11u8];
    wrap_dust.extend_from_slice(&500u64.to_le_bytes());
    wrap_dust.extend_from_slice(&500u64.to_le_bytes());
    assert!(send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new_readonly(payer.pubkey(), true),
            AccountMeta::new_readonly(vault_pda, false),
            AccountMeta::new_readonly(unwrapped_mint, false),
            AccountMeta::new_readonly(token_keg(), false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new(escrow_pda, false),
            AccountMeta::new(user_u, false),
            AccountMeta::new(user_w, false),
            AccountMeta::new_readonly(token_2022(), false),
        ],
        data: wrap_dust,
    }).is_err(), "dust initial wrap must fail");

    // 4b. Wrap 500_000 at 0% fee -> receives exact 500_000 wrapped tokens!
    let mut wrap_ok = vec![11u8];
    wrap_ok.extend_from_slice(&500_000u64.to_le_bytes());
    wrap_ok.extend_from_slice(&500_000u64.to_le_bytes());
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new_readonly(payer.pubkey(), true),
            AccountMeta::new_readonly(vault_pda, false),
            AccountMeta::new_readonly(unwrapped_mint, false),
            AccountMeta::new_readonly(token_keg(), false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new(escrow_pda, false),
            AccountMeta::new(user_u, false),
            AccountMeta::new(user_w, false),
            AccountMeta::new_readonly(token_2022(), false),
        ],
        data: wrap_ok,
    }).expect("wrap 500_000 should succeed");
    assert_eq!(read_u64(&svm.get_account(&user_w).unwrap().data, 64), 500_000);
    assert_eq!(read_u64(&svm.get_account(&escrow_pda).unwrap().data, 64), 500_000);

    // 4c. Transfer 200_000 wrapped T22 payer -> bob (charges 300 bps = 6_000 withheld on bob_w!).
    let mut xfer = vec![12u8]; // TransferChecked
    xfer.extend_from_slice(&200_000u64.to_le_bytes());
    xfer.push(6);
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id: token_2022(),
        accounts: vec![
            AccountMeta::new(user_w, false),
            AccountMeta::new_readonly(wrapped_mint, false),
            AccountMeta::new(bob_w, false),
            AccountMeta::new_readonly(payer.pubkey(), true),
        ],
        data: xfer,
    }).expect("T22 transfer_checked should succeed");
    assert_eq!(read_u64(&svm.get_account(&bob_w).unwrap().data, 64), 194_000);

    // 4d. crank_wrap_harvest_and_burn (disc 13): exact atomic conservation split!
    send_ix(&mut svm, &bob, &[&bob], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new_readonly(bob.pubkey(), true),
            AccountMeta::new(vault_pda, false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new_readonly(escrow_pda, false),
            AccountMeta::new(fee_vault_pda, false),
            AccountMeta::new(pol_w, false),
            AccountMeta::new(bob_w, false),
            AccountMeta::new_readonly(token_2022(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
            AccountMeta::new(bob_w, false), // remaining_accounts: withheld source
        ],
        data: vec![13u8],
    }).expect("crank_wrap_harvest_and_burn should succeed");
    let supply_after_burn = read_u64(&svm.get_account(&wrapped_mint).unwrap().data, 36);
    // Harvested 6_000 -> tip 0.5% = 30 -> rem = 5_970 -> pol = floor(5_970 * 0.4) = 2_388 (gross), burn = 3_582!
    assert_eq!(supply_after_burn, 500_000 - 3_582, "exact burn must shrink supply");
    let escrow_now = read_u64(&svm.get_account(&escrow_pda).unwrap().data, 64);
    assert!(escrow_now > supply_after_burn, "backing floor per wrapped token strictly rose");

    // 4e. init_actor_ref (disc 7) + unwrap (disc 12): casual 1st & 2nd hits pay 0 bps; 3rd hit in same slot triggers PR #1508 ratchet!
    let (actor_ref, _) = Pubkey::find_program_address(&[b"v2-actor-ref", wrapped_mint.as_ref(), payer.pubkey().as_ref()], &program_id);
    let mut ar_data = vec![7u8];
    ar_data.extend_from_slice(wrapped_mint.as_ref());
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new_readonly(payer.pubkey(), false),
            AccountMeta::new(actor_ref, false),
            AccountMeta::new_readonly(sys_prog(), false),
        ],
        data: ar_data,
    }).expect("init_actor_ref should succeed");

    let mk_unwrap = |amt: u64, min_out: u64| {
        let mut d = vec![12u8];
        d.extend_from_slice(&amt.to_le_bytes());
        d.extend_from_slice(&min_out.to_le_bytes());
        Instruction {
            program_id,
            accounts: vec![
                AccountMeta::new_readonly(payer.pubkey(), true),
                AccountMeta::new(vault_pda, false),
                AccountMeta::new(actor_ref, false),
                AccountMeta::new_readonly(unwrapped_mint, false),
                AccountMeta::new_readonly(token_keg(), false),
                AccountMeta::new(wrapped_mint, false),
                AccountMeta::new(escrow_pda, false),
                AccountMeta::new(fee_vault_pda, false),
                AccountMeta::new(user_w, false),
                AccountMeta::new(user_u, false),
                AccountMeta::new_readonly(token_2022(), false),
                AccountMeta::new_readonly(ev_auth, false),
                AccountMeta::new_readonly(program_id, false),
            ],
            data: d,
        }
    };
    let u_before = read_u64(&svm.get_account(&user_u).unwrap().data, 64);
    send_ix(&mut svm, &payer, &[&payer], mk_unwrap(10_000, 10_000)).expect("unwrap #1 (0 bps ratchet)");
    send_ix(&mut svm, &payer, &[&payer], mk_unwrap(10_000, 10_000)).expect("unwrap #2 (0 bps ratchet)");
    let u_after_2 = read_u64(&svm.get_account(&user_u).unwrap().data, 64);
    // Because ratio > 1.0, user received MORE than 20_000 underlying for 20_000 wrapped!
    assert!(u_after_2 - u_before > 20_000);

    // 3rd same-slot hit triggers MostAggro fast ratchet (15 * 3^2 = 135 bps = 135 burned directly!).
    let supply_before_3 = read_u64(&svm.get_account(&wrapped_mint).unwrap().data, 36);
    send_ix(&mut svm, &payer, &[&payer], mk_unwrap(10_000, 9_500)).expect("unwrap #3 (ratchet fires)");
    let u_after_3 = read_u64(&svm.get_account(&user_u).unwrap().data, 64);
    let supply_after_3 = read_u64(&svm.get_account(&wrapped_mint).unwrap().data, 36);
    assert_eq!(supply_before_3 - supply_after_3, 10_000, "full 10k wrapped exited supply (135 burned as ratchet fee + 9865 redeemed)");
    assert!(u_after_3 - u_after_2 < 10_000, "3rd same-slot unwrap paid PR #1508 ratchet");

    // 4f. crank_wrap_fee_lever (disc 14): same-slot no-op & valid-spacing observation.
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new_readonly(payer.pubkey(), true),
            AccountMeta::new(vault_pda, false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new_readonly(escrow_pda, false),
            AccountMeta::new_readonly(token_2022(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
        ],
        data: vec![14u8],
    }).expect("crank_wrap_fee_lever same-slot no-op succeeds");

    svm.set_sysvar(&Clock {
        slot: 1_200,
        epoch: 12,
        unix_timestamp: 1_700_000_060,
        ..Default::default()
    });
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new_readonly(payer.pubkey(), true),
            AccountMeta::new(vault_pda, false),
            AccountMeta::new(wrapped_mint, false),
            AccountMeta::new_readonly(escrow_pda, false),
            AccountMeta::new_readonly(token_2022(), false),
            AccountMeta::new_readonly(ev_auth, false),
            AccountMeta::new_readonly(program_id, false),
        ],
        data: vec![14u8],
    }).expect("crank_wrap_fee_lever spaced observation succeeds");

    // 5. init_orca_pool_lever (disc 15): rejects EOA config authority, accepts [b"v2-orca-auth"] PDA with 0..60_000 & 0..2_500!
    let (orca_auth, _) = Pubkey::find_program_address(&[b"v2-orca-auth"], &program_id);
    let bad_cfg = Pubkey::new_unique();
    let bad_wp = Pubkey::new_unique();
    let (bad_pl, _) = Pubkey::find_program_address(&[b"v2-orca-pool", bad_wp.as_ref()], &program_id);
    svm.set_account(bad_cfg, Account { lamports: 10_000_000, data: build_whirlpools_config(&payer.pubkey(), &orca_auth), owner: orca_prog(), executable: false, rent_epoch: 0 }).unwrap();
    svm.set_account(bad_wp, Account { lamports: 10_000_000, data: build_whirlpool(&bad_cfg, 500, 2_500, 1u128 << 64), owner: orca_prog(), executable: false, rent_epoch: 0 }).unwrap();
    assert!(send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new(bad_pl, false),
            AccountMeta::new_readonly(bad_cfg, false),
            AccountMeta::new_readonly(bad_wp, false),
            AccountMeta::new_readonly(sys_prog(), false),
        ],
        data: vec![15u8, 2u8],
    }).is_err(), "Orca EOA fee_authority must fail");

    let ok_cfg = Pubkey::new_unique();
    let ok_wp = Pubkey::new_unique();
    let (ok_pl, _) = Pubkey::find_program_address(&[b"v2-orca-pool", ok_wp.as_ref()], &program_id);
    svm.set_account(ok_cfg, Account { lamports: 10_000_000, data: build_whirlpools_config(&orca_auth, &orca_auth), owner: orca_prog(), executable: false, rent_epoch: 0 }).unwrap();
    svm.set_account(ok_wp, Account { lamports: 10_000_000, data: build_whirlpool(&ok_cfg, 500, 2_500, 1u128 << 64), owner: orca_prog(), executable: false, rent_epoch: 0 }).unwrap();
    send_ix(&mut svm, &payer, &[&payer], Instruction {
        program_id,
        accounts: vec![
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new(ok_pl, false),
            AccountMeta::new_readonly(ok_cfg, false),
            AccountMeta::new_readonly(ok_wp, false),
            AccountMeta::new_readonly(sys_prog(), false),
        ],
        data: vec![15u8, 2u8],
    }).expect("init_orca_pool_lever with PDA authority should succeed");

    // Verify OrcaPoolLever hard ceilings on-chain (60_000 and 2_500).
    let pl_data = svm.get_account(&ok_pl).unwrap().data;
    assert_eq!(u16::from_le_bytes([pl_data[72], pl_data[73]]), 60_000);
    assert_eq!(u16::from_le_bytes([pl_data[74], pl_data[75]]), 2_500);
}
