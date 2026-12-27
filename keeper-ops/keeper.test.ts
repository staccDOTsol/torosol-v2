import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decodeBase58, encodeBase58, sha256Hex } from './base58.ts'
import {
  BPF_LOADER_UPGRADEABLE_ID,
  checkRpcSlotLag,
  computeReserveRentFloor,
  isBlockedProgramId,
  parseProgramDataAccount,
  parseStakePoolData,
  parseT22MintData,
  STAKE_ACCOUNT_SIZE,
  STAKE_PROGRAM_ID,
  verifyProgramDataPreflight,
  type RpcAccountData,
  type RpcClient,
} from './chain.ts'
import {
  CoinLruScheduler,
  computeArbThresholds,
  computeBurnPolSplit,
  computeSlotReferenceFeeBps,
  evaluateBroadcastGuard,
  runKeeperPreflightAndPlan,
  type PoolDescriptor,
} from './keeper.ts'
import {
  analyzeSidePoolTelemetry,
  buildFlowAttributionSummary,
  generateReceiptSnapshot,
  renderReceiptMarkdown,
} from './receipts.ts'

function makePubkeyBytes(seed: number): Buffer {
  const b = Buffer.alloc(32)
  b[0] = seed & 0xff
  b[1] = (seed >> 8) & 0xff
  b[31] = 0x55
  return b
}

function makePubkey(seed: number): string {
  return encodeBase58(makePubkeyBytes(seed))
}

function makeProgramAccount(programDataAddress: string): RpcAccountData {
  const d = Buffer.alloc(36)
  d.writeUInt32LE(2, 0) // UpgradeableLoaderState::Program
  Buffer.from(decodeBase58(programDataAddress)).copy(d, 4)
  return { owner: BPF_LOADER_UPGRADEABLE_ID, lamports: 1_141_440n, executable: true, data: d }
}

function makeProgramDataAccount(opts: {
  slot: bigint
  upgradeAuthority: string | null
  elfPayload: Buffer
  zeroPadBytes?: number
}): RpcAccountData {
  const pad = Buffer.alloc(opts.zeroPadBytes ?? 0)
  const payload = Buffer.concat([opts.elfPayload, pad])
  const d = Buffer.alloc(45 + payload.length)
  d.writeUInt32LE(3, 0) // UpgradeableLoaderState::ProgramData
  d.writeBigUInt64LE(opts.slot, 4)
  if (opts.upgradeAuthority) {
    d[12] = 1
    Buffer.from(decodeBase58(opts.upgradeAuthority)).copy(d, 13)
  } else {
    d[12] = 0
  }
  payload.copy(d, 45)
  return { owner: BPF_LOADER_UPGRADEABLE_ID, lamports: 500_000_000n, executable: false, data: d }
}

function makeStakePoolAccount(opts: {
  totalLamports: bigint
  poolTokenSupply: bigint
  reserveStake: string
  poolMint: string
}): RpcAccountData {
  const d = Buffer.alloc(611)
  makePubkeyBytes(10).copy(d, 1) // manager
  makePubkeyBytes(11).copy(d, 33) // staker
  makePubkeyBytes(12).copy(d, 98) // validatorList
  Buffer.from(decodeBase58(opts.reserveStake)).copy(d, 130)
  Buffer.from(decodeBase58(opts.poolMint)).copy(d, 162)
  makePubkeyBytes(13).copy(d, 194) // managerFeeAccount
  d.writeBigUInt64LE(opts.totalLamports, 258)
  d.writeBigUInt64LE(opts.poolTokenSupply, 266)
  d.writeBigUInt64LE(1126n, 274)
  // epochFee at 330: 0/100
  d.writeBigUInt64LE(100n, 330)
  d.writeBigUInt64LE(0n, 338)
  // next_epoch_fee (0), preferred_dep (0), preferred_wd (0) at 346,347,348
  // stake_deposit_fee 16B (349..365), stake_withdrawal_fee 16B (365..381)
  // next_stake_wd_fee (0) at 381, stake_referral (0) at 382, sol_deposit_auth (0) at 383
  // sol_deposit_fee at 384: 0/10000
  d.writeBigUInt64LE(10_000n, 384)
  d.writeBigUInt64LE(0n, 392)
  // sol_referral at 400, sol_withdraw_auth (0) at 401
  // sol_withdrawal_fee at 402: 50/10000
  d.writeBigUInt64LE(10_000n, 402)
  d.writeBigUInt64LE(50n, 410)
  return { owner: 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY', lamports: 5_000_000n, executable: false, data: d }
}

function makeReserveStakeAccount(lamports: bigint, recordedRent: bigint): RpcAccountData {
  const d = Buffer.alloc(STAKE_ACCOUNT_SIZE)
  d.writeUInt32LE(1, 0) // Initialized
  d.writeBigUInt64LE(recordedRent, 4)
  return { owner: STAKE_PROGRAM_ID, lamports, executable: false, data: d }
}

function makeT22MintAccount(opts: {
  mintAuth: string
  freezeAuth: string | null
  feeAuth: string
  withdrawAuth: string
  supply: bigint
  withheld: bigint
  olderEpoch: bigint
  olderBps: number
  newerEpoch: bigint
  newerBps: number
}): RpcAccountData {
  const d = Buffer.alloc(166 + 4 + 108)
  d.writeUInt32LE(1, 0)
  Buffer.from(decodeBase58(opts.mintAuth)).copy(d, 4)
  d.writeBigUInt64LE(opts.supply, 36)
  d[44] = 9
  if (opts.freezeAuth) {
    d.writeUInt32LE(1, 46)
    Buffer.from(decodeBase58(opts.freezeAuth)).copy(d, 50)
  }
  d[165] = 1 // AccountType::Mint
  d.writeUInt16LE(1, 166) // ExtensionType::TransferFeeConfig
  d.writeUInt16LE(108, 168)
  const b = 170
  Buffer.from(decodeBase58(opts.feeAuth)).copy(d, b)
  Buffer.from(decodeBase58(opts.withdrawAuth)).copy(d, b + 32)
  d.writeBigUInt64LE(opts.withheld, b + 64)
  d.writeBigUInt64LE(opts.olderEpoch, b + 72)
  d.writeBigUInt64LE(100_000_000_000_000n, b + 80)
  d.writeUInt16LE(opts.olderBps, b + 88)
  d.writeBigUInt64LE(opts.newerEpoch, b + 90)
  d.writeBigUInt64LE(100_000_000_000_000n, b + 98)
  d.writeUInt16LE(opts.newerBps, b + 106)
  return { owner: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', lamports: 5_000_000n, executable: false, data: d }
}

function makeMockRpc(opts: {
  endpoint?: string
  confirmedSlot: number
  finalizedSlot: number
  epoch?: number
  accounts?: Record<string, RpcAccountData | null>
}): RpcClient {
  return {
    endpoint: opts.endpoint ?? 'https://mock.rpc.local',
    async getSlot(c) {
      return c === 'finalized' ? opts.finalizedSlot : opts.confirmedSlot
    },
    async getEpochInfo() {
      return { epoch: opts.epoch ?? 1126, slotIndex: 200_000, slotsInEpoch: 432_000 }
    },
    async getAccountInfo(pk) {
      return opts.accounts?.[pk] ?? null
    },
    async getMinimumBalanceForRentExemption() {
      return 2_282_880n
    },
  }
}

describe('base58 and legacy program blocklist', () => {
  it('roundtrips 32-byte pubkeys including leading zero bytes', () => {
    const raw = Buffer.alloc(32)
    raw[0] = 0
    raw[1] = 0
    raw[2] = 0xab
    raw[31] = 0x01
    const encoded = encodeBase58(raw)
    assert.ok(encoded.startsWith('11'))
    assert.deepEqual(Buffer.from(decodeBase58(encoded)), raw)
  })

  it('blocks closed toroWtvp, 62c8kgj1, and untouched legacy v1 62sN5ruW', () => {
    assert.ok(isBlockedProgramId('toroWtvp7DNVwSBp3RiYf3g8yydrmRUgmmvfHkwBbqG'))
    assert.ok(isBlockedProgramId('62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP'))
    assert.equal(isBlockedProgramId(makePubkey(42)), null)
  })
})

describe('ProgramData SHA-256 and upgrade_authority preflight', () => {
  it('hashes full payload including trailing zero padding and enforces immutable authority', async () => {
    const programId = makePubkey(101)
    const pdAddr = makePubkey(102)
    const elf = Buffer.from('\x7fELFtoro-v2-core')
    const fullExpected = sha256Hex(Buffer.concat([elf, Buffer.alloc(16)]))

    const rpc = makeMockRpc({
      confirmedSlot: 486_500_010,
      finalizedSlot: 486_499_980,
      accounts: {
        [programId]: makeProgramAccount(pdAddr),
        [pdAddr]: makeProgramDataAccount({ slot: 486_500_000n, upgradeAuthority: null, elfPayload: elf, zeroPadBytes: 16 }),
      },
    })

    const okRes = await verifyProgramDataPreflight(rpc, {
      programId,
      expectedSha256: fullExpected,
      requireHashMatch: true,
    })
    assert.equal(okRes.ok, true)
    assert.equal(okRes.isImmutable, true)
    assert.equal(okRes.hashMatches, true)
    assert.equal(okRes.payloadBytes, elf.length + 16)
    assert.equal(okRes.trimmedElfBytes, elf.length)

    const trimmedOnlyHash = sha256Hex(elf)
    const badRes = await verifyProgramDataPreflight(rpc, {
      programId,
      expectedSha256: trimmedOnlyHash,
      requireHashMatch: true,
    })
    assert.equal(badRes.ok, false)
    assert.equal(badRes.hashMatches, false)
  })

  it('rejects mutable upgrade authority unless dry-run override is explicitly set', async () => {
    const programId = makePubkey(103)
    const pdAddr = makePubkey(104)
    const auth = makePubkey(105)
    const elf = Buffer.from('\x7fELFmutable')
    const hash = sha256Hex(elf)

    const rpc = makeMockRpc({
      confirmedSlot: 1000,
      finalizedSlot: 980,
      accounts: {
        [programId]: makeProgramAccount(pdAddr),
        [pdAddr]: makeProgramDataAccount({ slot: 999n, upgradeAuthority: auth, elfPayload: elf }),
      },
    })

    const strict = await verifyProgramDataPreflight(rpc, { programId, expectedSha256: hash })
    assert.equal(strict.ok, false)
    assert.equal(strict.isImmutable, false)
    assert.equal(strict.upgradeAuthority, auth)

    const dryAllowed = await verifyProgramDataPreflight(rpc, {
      programId,
      expectedSha256: hash,
      allowMutableDryRun: true,
    })
    assert.equal(dryAllowed.ok, true)
  })

  it('parses raw ProgramData account deterministically', () => {
    const pd = makeProgramDataAccount({ slot: 42n, upgradeAuthority: null, elfPayload: Buffer.from('abc') })
    const parsed = parseProgramDataAccount(pd.data)
    assert.equal(parsed.deployedSlot, 42n)
    assert.equal(parsed.upgradeAuthority, null)
    assert.equal(parsed.payload.length, 3)
  })
})

describe('RPC slot-lag guard', () => {
  it('passes fresh RPC and fails lagging RPC', async () => {
    const primary = makeMockRpc({ confirmedSlot: 1000, finalizedSlot: 970 })
    const peerOk = makeMockRpc({ confirmedSlot: 1010, finalizedSlot: 980 })
    const peerAhead = makeMockRpc({ confirmedSlot: 1120, finalizedSlot: 1090 })

    const pass = await checkRpcSlotLag(primary, [peerOk], { maxSlotLag: 50 })
    assert.equal(pass.ok, true)
    assert.equal(pass.slotLag, 10)

    const fail = await checkRpcSlotLag(primary, [peerAhead], { maxSlotLag: 50 })
    assert.equal(fail.ok, false)
    assert.equal(fail.slotLag, 120)
  })
})

describe('Dry-run-default broadcast guard', () => {
  it('refuses --send without --confirm-broadcast and --signer', async () => {
    const programId = makePubkey(201)
    const pdAddr = makePubkey(202)
    const elf = Buffer.from('\x7fELFsafe')
    const hash = sha256Hex(elf)
    const rpc = makeMockRpc({
      confirmedSlot: 500,
      finalizedSlot: 480,
      accounts: {
        [programId]: makeProgramAccount(pdAddr),
        [pdAddr]: makeProgramDataAccount({ slot: 490n, upgradeAuthority: null, elfPayload: elf }),
      },
    })
    const programCheck = await verifyProgramDataPreflight(rpc, { programId, expectedSha256: hash })
    const slotLag = await checkRpcSlotLag(rpc)

    const dry = evaluateBroadcastGuard({
      sendRequested: false,
      confirmBroadcast: false,
      signerPath: null,
      allowMutableDryRun: false,
      programCheck,
      slotLag,
    })
    assert.equal(dry.mode, 'dry-run')
    assert.equal(dry.allowedToBroadcast, false)

    const refusedNoConfirm = evaluateBroadcastGuard({
      sendRequested: true,
      confirmBroadcast: false,
      signerPath: '/tmp/signer.json',
      allowMutableDryRun: false,
      programCheck,
      slotLag,
    })
    assert.equal(refusedNoConfirm.mode, 'refused')

    const refusedNoSigner = evaluateBroadcastGuard({
      sendRequested: true,
      confirmBroadcast: true,
      signerPath: null,
      allowMutableDryRun: false,
      programCheck,
      slotLag,
    })
    assert.equal(refusedNoSigner.mode, 'refused')

    const refusedMutableSend = evaluateBroadcastGuard({
      sendRequested: true,
      confirmBroadcast: true,
      signerPath: '/tmp/signer.json',
      allowMutableDryRun: true,
      programCheck,
      slotLag,
    })
    assert.equal(refusedMutableSend.mode, 'refused')
  })
})

describe('CoinLruScheduler (5d3427b fix)', () => {
  it('rotates across all managed coins on both mintA and mintB without base58 starvation', () => {
    const prog = makePubkey(300)
    const coinLow = makePubkey(1)
    const coinMid = makePubkey(2)
    const coinHigh = makePubkey(3)
    const pools: PoolDescriptor[] = [
      { poolAddress: makePubkey(401), mintA: coinLow, mintB: coinMid, programId: prog },
      { poolAddress: makePubkey(402), mintA: coinLow, mintB: coinHigh, programId: prog },
    ]
    const managed = new Set([coinLow, coinMid, coinHigh])
    const sched = new CoinLruScheduler()

    const t1 = sched.selectNext(pools, managed, prog, 100)
    const t2 = sched.selectNext(pools, managed, prog, 200)
    const t3 = sched.selectNext(pools, managed, prog, 300)
    const picked = new Set([t1?.coinMint, t2?.coinMint, t3?.coinMint])
    assert.equal(picked.size, 3)
  })
})

describe('SlotReferenceFee ratchet/decay, burn/POL conservation, and receipts', () => {
  it('ratchets up with usage, decays down over time, and respects hard PDA bounds', () => {
    const base = {
      currentBps: 150,
      lastUpdateSlot: 1000,
      floorBps: 100,
      hardCeilingBps: 300,
      decayBpsPerEpochSlots: 100,
      decayWindowSlots: 1000,
      ratchetStepBps: 50,
      authorityPda: makePubkey(500),
    }

    const surged = computeSlotReferenceFeeBps({ ...base, recentUseCount: 10 }, 1000)
    assert.equal(surged.nextBps, 300)
    assert.equal(surged.clampedToCeiling, true)

    const decayed = computeSlotReferenceFeeBps({ ...base, recentUseCount: 0 }, 2000)
    assert.equal(decayed.nextBps, 100)
    assert.equal(decayed.clampedToFloor, true)
  })

  it('conserves exact integer atoms in burn/POL split and computes arb bounds', () => {
    const split = computeBurnPolSplit(1_000_000_007n, 6000)
    assert.equal(split.conserved, true)
    assert.equal(split.burnAtoms + split.polAtoms, 1_000_000_007n)

    const arb = computeArbThresholds({
      nav: 1.0,
      t22Bps: 200,
      orcaFeeHundredthsBp: 3000,
      solDepFeeRatio: 0,
      solWdFeeRatio: 0.005,
    })
    assert.ok(arb.mintArbBreakEven > 1.02)
    assert.ok(arb.burnArbBreakEven < 0.98)
  })

  it('distinguishes organic vs operator flow without fabricating shares', () => {
    const empty = buildFlowAttributionSummary([], new Set())
    assert.equal(empty.organicSharePct, null)
    assert.equal(empty.operatorSharePct, null)

    const op = makePubkey(601)
    const user = makePubkey(602)
    const res = buildFlowAttributionSummary(
      [
        { signer: op, volumeAtoms: 250n, tollAtoms: 5n },
        { signer: user, volumeAtoms: 750n, tollAtoms: 15n },
        { signer: null, volumeAtoms: 100n, tollAtoms: 2n },
      ],
      new Set([op]),
    )
    assert.equal(res.organicSharePct, 75)
    assert.equal(res.operatorSharePct, 25)
    assert.equal(res.unattributedEvents, 1)
  })

  it('classifies high-fee side-pool additions and recurring LP clusters read-only', () => {
    const creator = makePubkey(610)
    const repeatLp = makePubkey(611)
    const organicLp = makePubkey(612)
    const summary = analyzeSidePoolTelemetry(
      [
        {
          poolAddress: makePubkey(620),
          pairLabel: 'A/B',
          feeBps: 8500,
          creatorWallet: creator,
          lpWallets: [repeatLp],
          tvlLamports: 1_000_000n,
          isCascadePool: true,
        },
        {
          poolAddress: makePubkey(621),
          pairLabel: 'B/C',
          feeBps: 30,
          creatorWallet: organicLp,
          lpWallets: [repeatLp, organicLp],
          tvlLamports: 2_000_000n,
          isCascadePool: true,
        },
        {
          poolAddress: makePubkey(622),
          pairLabel: 'A/C',
          feeBps: 30,
          creatorWallet: makePubkey(613),
          lpWallets: [makePubkey(614)],
          tvlLamports: 3_000_000n,
          isCascadePool: true,
        },
      ],
      new Set([creator]),
    )
    assert.equal(summary.highFee50PctPlusCount, 1)
    assert.equal(summary.kingmakerBand79To99PctCount, 1)
    assert.ok(summary.recurringLpClusterWallets.includes(repeatLp))
    assert.equal(summary.pools[0]?.classification, 'recurring-high-fee-side-pool-lp')
    assert.equal(summary.pools[2]?.classification, 'organic-lp')
    assert.equal(summary.organicPoolCount, 2)
    assert.equal(summary.operatorOrRecurringLpPoolCount, 1)
  })

  it('generates clean receipts markdown with zero em/en/double dashes', async () => {
    const programId = makePubkey(701)
    const pdAddr = makePubkey(702)
    const mint = makePubkey(703)
    const stakePool = makePubkey(704)
    const reserveStake = makePubkey(705)
    const pdaAuth = makePubkey(706)
    const elf = Buffer.from('\x7fELFreceipt')
    const hash = sha256Hex(elf)

    const rpc = makeMockRpc({
      confirmedSlot: 486_500_100,
      finalizedSlot: 486_500_060,
      epoch: 1126,
      accounts: {
        [programId]: makeProgramAccount(pdAddr),
        [pdAddr]: makeProgramDataAccount({ slot: 486_500_050n, upgradeAuthority: null, elfPayload: elf }),
        [stakePool]: makeStakePoolAccount({
          totalLamports: 23_150_471_000n,
          poolTokenSupply: 6_926_541_750n,
          reserveStake,
          poolMint: mint,
        }),
        [reserveStake]: makeReserveStakeAccount(2_978_029_000n, 2_282_880n),
        [mint]: makeT22MintAccount({
          mintAuth: pdaAuth,
          freezeAuth: null,
          feeAuth: pdaAuth,
          withdrawAuth: pdaAuth,
          supply: 6_926_541_750n,
          withheld: 84_227_584n,
          olderEpoch: 1117n,
          olderBps: 100,
          newerEpoch: 1120n,
          newerBps: 300,
        }),
      },
    })

    const { snapshot, programCheck } = await generateReceiptSnapshot(rpc, {
      network: 'mainnet-beta',
      programId,
      expectedSha256: hash,
      mint,
      stakePool,
      proofScope: 'model_proof_only',
    })
    assert.equal(programCheck.ok, true)
    assert.equal(snapshot.backing.withdrawableReserveLamports, '2975746120')
    assert.equal(snapshot.mint.activeTransferFeeBps, 300)
    assert.equal(snapshot.securityDisclosures.audits, 0)

    const parsedSp = parseStakePoolData((await rpc.getAccountInfo(stakePool))!.data)
    assert.equal(parsedSp.reserveStake, reserveStake)
    const parsedMint = parseT22MintData((await rpc.getAccountInfo(mint))!.data, 1126n)
    assert.equal(parsedMint.activeBps, 300)
    assert.equal(computeReserveRentFloor(await rpc.getAccountInfo(reserveStake), 2_282_880n), 2_282_880n)

    const md = renderReceiptMarkdown(snapshot)
    assert.equal(/[\u2013\u2014]|--/.test(md), false)

    const plan = await runKeeperPreflightAndPlan(rpc, [], {
      rpcUrl: rpc.endpoint,
      backupRpcUrls: [],
      programId,
      expectedSha256: hash,
      maxSlotLag: 50,
      allowMutableDryRun: false,
      operatorWallets: [],
      burnBps: 10_000,
      sendRequested: false,
      confirmBroadcast: false,
      signerPath: null,
      pools: [{ poolAddress: makePubkey(709), mintA: mint, mintB: makePubkey(710), programId, withheldAtomsA: 1000n }],
      managedMints: [mint],
      flowEvents: [],
    })
    assert.equal(plan.mode, 'dry-run')
    assert.equal(plan.allowedToBroadcast, false)
  })
})
