#!/usr/bin/env bun
/**
 * receipts.ts: Honest on-chain receipt indexer distilled from 06_receipts.ts.
 * Zero secrets, zero private keys, zero local paths, zero discretionary EOA assumptions.
 */

import fs from 'node:fs'
import path from 'node:path'
import { formatLamportsAsSol } from './base58.ts'
import {
  computeReserveRentFloor,
  JsonRpcClient,
  parseStakePoolData,
  parseT22MintData,
  SANCTUM_STAKE_POOL_PROGRAM_ID,
  STAKE_ACCOUNT_SIZE,
  verifyProgramDataPreflight,
  type ProgramDataCheckResult,
  type RpcClient,
} from './chain.ts'

export interface ConfirmedTxEvent {
  timestampUtc: string
  action: string
  signature: string
  signer: string
  isOperator: boolean
  detail: string
}

export interface FlowAttributionSummary {
  totalEvents: number
  organicEvents: number
  operatorEvents: number
  unattributedEvents: number
  organicVolumeAtoms: string
  operatorVolumeAtoms: string
  organicTollAtoms: string
  operatorTollAtoms: string
  organicSharePct: number | null
  operatorSharePct: number | null
  note: string
}

export interface SidePoolRecordInput {
  poolAddress: string
  pairLabel: string
  feeBps: number
  creatorWallet?: string | null
  lpWallets: string[]
  tvlLamports: bigint
  isCascadePool: boolean
}

export interface SidePoolClassification {
  poolAddress: string
  pairLabel: string
  feeBps: number
  isHighFee50PctPlus: boolean
  isKingmakerBand79To99Pct: boolean
  creatorMatchesOperator: boolean
  recurringLpWallets: string[]
  classification: 'organic-lp' | 'operator-lp' | 'high-fee-side-pool' | 'recurring-high-fee-side-pool-lp'
}

export interface SidePoolTelemetrySummary {
  totalPoolsInspected: number
  highFee50PctPlusCount: number
  kingmakerBand79To99PctCount: number
  recurringLpClusterWallets: string[]
  organicPoolCount: number
  operatorOrRecurringLpPoolCount: number
  pools: SidePoolClassification[]
  sourceCitation: string
}

export interface ReceiptSnapshot {
  generatedAtUtc: string
  network: 'mainnet-beta' | 'devnet'
  slot: number
  epoch: {
    current: number
    progressPct: number
    nextEpoch: number
    nextEpochEtaHours: number
  }
  program: {
    programId: string
    programDataAddress: string | null
    deployedSlot: string | null
    upgradeAuthority: string | null
    isImmutable: boolean
    programDataBytes: number
    programDataSha256: string | null
    expectedSha256: string | null
    hashMatches: boolean
  }
  mint: {
    address: string
    mintAuthority: string | null
    freezeAuthority: string | null
    transferFeeConfigAuthority: string | null
    withdrawWithheldAuthority: string | null
    supplyAtoms: string
    activeTransferFeeBps: number
    olderEpoch: string
    olderBps: number
    newerEpoch: string
    newerBps: number
    withheldInMintAtoms: string
  }
  backing: {
    stakePoolProgram: string
    stakePool: string
    reserveStake: string
    tvlLamports: string
    grossReserveLamports: string
    reserveRentFloorLamports: string
    withdrawableReserveLamports: string
    navSolPerToken: number
    depositFee: string
    withdrawalFee: string
    epochFee: string
  }
  flowAttribution: FlowAttributionSummary
  sidePoolTelemetry: SidePoolTelemetrySummary
  securityDisclosures: {
    audits: 0
    proofScope: 'model_proof_only' | 'source_verified' | 'pending'
    depositFeeBps: number
    legacyV1Untouched: string
    grossBurnYieldCaveat: string
  }
  recentConfirmedTxs: ConfirmedTxEvent[]
}

export function buildFlowAttributionSummary(
  events: {
    signer?: string | null
    volumeAtoms: bigint
    tollAtoms: bigint
  }[],
  operatorWallets: Set<string>,
): FlowAttributionSummary {
  let organicEvents = 0
  let operatorEvents = 0
  let unattributedEvents = 0
  let organicVolume = 0n
  let operatorVolume = 0n
  let organicToll = 0n
  let operatorToll = 0n

  for (const ev of events) {
    if (!ev.signer) {
      unattributedEvents += 1
      continue
    }
    if (operatorWallets.has(ev.signer)) {
      operatorEvents += 1
      operatorVolume += ev.volumeAtoms
      operatorToll += ev.tollAtoms
    } else {
      organicEvents += 1
      organicVolume += ev.volumeAtoms
      organicToll += ev.tollAtoms
    }
  }

  const attributedVol = organicVolume + operatorVolume
  const organicSharePct =
    attributedVol > 0n ? Number((organicVolume * 10_000n) / attributedVol) / 100 : null
  const operatorSharePct =
    attributedVol > 0n ? Number((operatorVolume * 10_000n) / attributedVol) / 100 : null

  return {
    totalEvents: events.length,
    organicEvents,
    operatorEvents,
    unattributedEvents,
    organicVolumeAtoms: organicVolume.toString(),
    operatorVolumeAtoms: operatorVolume.toString(),
    organicTollAtoms: organicToll.toString(),
    operatorTollAtoms: operatorToll.toString(),
    organicSharePct,
    operatorSharePct,
    note:
      attributedVol === 0n
        ? 'No attributed flow volume recorded yet; share reported as null (never fabricated).'
        : 'Attributed strictly by observed fee-payer/signer vs configured operatorWallets.',
  }
}

/**
 * Read-only side-pool fee-tier and creator/LP wallet clustering telemetry.
 * Empirical reference: Kingmakers.md (gist d188f1d24a0265c2ed533347cbcae47a) flags
 * recurring high-fee side-pool LP (79 to 99% tiers) alongside cascades.md (6979b7e4).
 * Strictly observational: zero rigging, wash, or dump automation.
 */
export function analyzeSidePoolTelemetry(
  pools: SidePoolRecordInput[],
  operatorWallets: Set<string>,
): SidePoolTelemetrySummary {
  const walletPoolCount = new Map<string, number>()
  for (const p of pools) {
    const unique = new Set<string>(p.lpWallets)
    if (p.creatorWallet) unique.add(p.creatorWallet)
    for (const w of unique) {
      walletPoolCount.set(w, (walletPoolCount.get(w) ?? 0) + 1)
    }
  }

  const recurringLpClusterWallets = Array.from(walletPoolCount.entries())
    .filter(([, count]) => count >= 2)
    .map(([wallet]) => wallet)
    .sort()
  const recurringSet = new Set(recurringLpClusterWallets)

  let highFee50PctPlusCount = 0
  let kingmakerBand79To99PctCount = 0
  let organicPoolCount = 0
  let operatorOrRecurringLpPoolCount = 0

  const classifications: SidePoolClassification[] = pools.map((p) => {
    const isHighFee50PctPlus = p.feeBps >= 5000
    const isKingmakerBand79To99Pct = p.feeBps >= 7900 && p.feeBps <= 9900
    const creatorMatchesOperator = Boolean(p.creatorWallet && operatorWallets.has(p.creatorWallet))
    const hasOperatorLp = p.lpWallets.some((w) => operatorWallets.has(w))
    const recurringLpWallets = Array.from(new Set(p.lpWallets.filter((w) => recurringSet.has(w))))

    if (isHighFee50PctPlus) highFee50PctPlusCount += 1
    if (isKingmakerBand79To99Pct) kingmakerBand79To99PctCount += 1

    let classification: SidePoolClassification['classification']
    if (isHighFee50PctPlus && (creatorMatchesOperator || hasOperatorLp || recurringLpWallets.length > 0)) {
      classification = 'recurring-high-fee-side-pool-lp'
      operatorOrRecurringLpPoolCount += 1
    } else if (isHighFee50PctPlus) {
      classification = 'high-fee-side-pool'
      operatorOrRecurringLpPoolCount += 1
    } else if (creatorMatchesOperator || hasOperatorLp) {
      classification = 'operator-lp'
      operatorOrRecurringLpPoolCount += 1
    } else {
      classification = 'organic-lp'
      organicPoolCount += 1
    }

    return {
      poolAddress: p.poolAddress,
      pairLabel: p.pairLabel,
      feeBps: p.feeBps,
      isHighFee50PctPlus,
      isKingmakerBand79To99Pct,
      creatorMatchesOperator,
      recurringLpWallets,
      classification,
    }
  })

  return {
    totalPoolsInspected: pools.length,
    highFee50PctPlusCount,
    kingmakerBand79To99PctCount,
    recurringLpClusterWallets,
    organicPoolCount,
    operatorOrRecurringLpPoolCount,
    pools: classifications,
    sourceCitation:
      'Read-only market-structure telemetry informed by Kingmakers.md (gist d188f1d24a0265c2ed533347cbcae47a) and cascades.md (gist 6979b7e4d1e021c2df1bff265708cebf).',
  }
}

export async function generateReceiptSnapshot(
  rpc: RpcClient,
  config: {
    network: 'mainnet-beta' | 'devnet'
    programId: string
    expectedSha256?: string | null
    allowMutableDryRun?: boolean
    mint: string
    stakePool: string
    proofScope?: 'model_proof_only' | 'source_verified' | 'pending'
    operatorWallets?: string[]
    recentTxs?: ConfirmedTxEvent[]
    flowEvents?: { signer?: string | null; volumeAtoms: bigint; tollAtoms: bigint }[]
    sidePools?: SidePoolRecordInput[]
  },
): Promise<{ snapshot: ReceiptSnapshot; programCheck: ProgramDataCheckResult }> {
  const [slot, epochInfo, programCheck, poolAcc, mintAcc, stakeRent] = await Promise.all([
    rpc.getSlot('confirmed'),
    rpc.getEpochInfo(),
    verifyProgramDataPreflight(rpc, {
      programId: config.programId,
      expectedSha256: config.expectedSha256 ?? null,
      allowMutableDryRun: config.allowMutableDryRun ?? false,
    }),
    rpc.getAccountInfo(config.stakePool),
    rpc.getAccountInfo(config.mint),
    rpc.getMinimumBalanceForRentExemption(STAKE_ACCOUNT_SIZE),
  ])

  if (!poolAcc) throw new Error(`StakePool account not found: ${config.stakePool}`)
  if (!mintAcc) throw new Error(`Mint account not found: ${config.mint}`)

  const pool = parseStakePoolData(poolAcc.data)
  const mint = parseT22MintData(mintAcc.data, BigInt(epochInfo.epoch))
  const reserveAcc = await rpc.getAccountInfo(pool.reserveStake)
  const rentFloor = computeReserveRentFloor(reserveAcc, stakeRent)
  const grossReserve = reserveAcc!.lamports
  const withdrawableReserve = grossReserve > rentFloor ? grossReserve - rentFloor : 0n
  const epochPct = (epochInfo.slotIndex / Math.max(1, epochInfo.slotsInEpoch)) * 100
  const nextEpochEtaHours = ((epochInfo.slotsInEpoch - epochInfo.slotIndex) * 0.4) / 3600
  const depositFeeBps =
    pool.solDepositFee.denominator > 0n
      ? Number((pool.solDepositFee.numerator * 10_000n) / pool.solDepositFee.denominator)
      : 0

  const opSet = new Set(config.operatorWallets ?? [])
  const flowAttribution = buildFlowAttributionSummary(config.flowEvents ?? [], opSet)
  const sidePoolTelemetry = analyzeSidePoolTelemetry(config.sidePools ?? [], opSet)

  const snapshot: ReceiptSnapshot = {
    generatedAtUtc: new Date().toISOString(),
    network: config.network,
    slot,
    epoch: {
      current: epochInfo.epoch,
      progressPct: Number(epochPct.toFixed(2)),
      nextEpoch: epochInfo.epoch + 1,
      nextEpochEtaHours: Number(nextEpochEtaHours.toFixed(2)),
    },
    program: {
      programId: config.programId,
      programDataAddress: programCheck.programDataAddress,
      deployedSlot: programCheck.deployedSlot !== null ? programCheck.deployedSlot.toString() : null,
      upgradeAuthority: programCheck.upgradeAuthority,
      isImmutable: programCheck.isImmutable,
      programDataBytes: programCheck.payloadBytes,
      programDataSha256: programCheck.payloadSha256,
      expectedSha256: programCheck.expectedSha256,
      hashMatches: programCheck.hashMatches,
    },
    mint: {
      address: config.mint,
      mintAuthority: mint.mintAuthority,
      freezeAuthority: mint.freezeAuthority,
      transferFeeConfigAuthority: mint.transferFeeConfigAuthority,
      withdrawWithheldAuthority: mint.withdrawWithheldAuthority,
      supplyAtoms: mint.supply.toString(),
      activeTransferFeeBps: mint.activeBps,
      olderEpoch: mint.olderEpoch.toString(),
      olderBps: mint.olderBps,
      newerEpoch: mint.newerEpoch.toString(),
      newerBps: mint.newerBps,
      withheldInMintAtoms: mint.withheldInMint.toString(),
    },
    backing: {
      stakePoolProgram: SANCTUM_STAKE_POOL_PROGRAM_ID,
      stakePool: config.stakePool,
      reserveStake: pool.reserveStake,
      tvlLamports: pool.totalLamports.toString(),
      grossReserveLamports: grossReserve.toString(),
      reserveRentFloorLamports: rentFloor.toString(),
      withdrawableReserveLamports: withdrawableReserve.toString(),
      navSolPerToken: Number(pool.navSolPerToken.toFixed(6)),
      depositFee: `${pool.solDepositFee.numerator}/${pool.solDepositFee.denominator}`,
      withdrawalFee: `${pool.solWithdrawalFee.numerator}/${pool.solWithdrawalFee.denominator}`,
      epochFee: `${pool.epochFee.numerator}/${pool.epochFee.denominator}`,
    },
    flowAttribution,
    sidePoolTelemetry,
    securityDisclosures: {
      audits: 0,
      proofScope: config.proofScope ?? 'pending',
      depositFeeBps,
      legacyV1Untouched: '62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP',
      grossBurnYieldCaveat:
        'Gross burn yield on pool capital is not consolidated net profit; backing, LVR, external price drift, outside arb, and gas enter the net ledger.',
    },
    recentConfirmedTxs: config.recentTxs ?? [],
  }

  return { snapshot, programCheck }
}

/**
 * Renders honest markdown receipts with zero em dashes, en dashes, or double hyphens.
 */
export function renderReceiptMarkdown(s: ReceiptSnapshot): string {
  const txRows =
    s.recentConfirmedTxs.length > 0
      ? s.recentConfirmedTxs
          .map(
            (t) =>
              `| \`${t.timestampUtc}\` | \`${t.action}\` | ${t.isOperator ? 'operator' : 'organic'} | ${t.detail || 'n/a'} | [\`${t.signature.slice(0, 12)}...\`](https://solscan.io/tx/${t.signature}) |`,
          )
          .join('\n')
      : '| none | none | n/a | no confirmed transactions indexed | n/a |'

  const orgStr = s.flowAttribution.organicSharePct !== null ? `${s.flowAttribution.organicSharePct.toFixed(2)}%` : 'unattributed'
  const opStr = s.flowAttribution.operatorSharePct !== null ? `${s.flowAttribution.operatorSharePct.toFixed(2)}%` : 'unattributed'

  const sideRows =
    s.sidePoolTelemetry.pools.length > 0
      ? s.sidePoolTelemetry.pools
          .map(
            (p) =>
              `| \`${p.pairLabel}\` | \`${p.poolAddress.slice(0, 10)}...\` | \`${(p.feeBps / 100).toFixed(2)}%\` | \`${p.classification}\` | \`${p.recurringLpWallets.length}\` |`,
          )
          .join('\n')
      : '| none | n/a | n/a | none inspected | 0 |'

  return `# ToroSOL v2 On-Chain Receipts

Generated directly from RPC state at slot \`${s.slot}\` (\`${s.generatedAtUtc}\`, network \`${s.network}\`).
No secrets, no private keys, no hardcoded discretionary EOA authority.

## 1. Program Immutability and Build Verification

| Field | Value |
| - | - |
| Program ID | \`${s.program.programId}\` |
| ProgramData | \`${s.program.programDataAddress ?? 'missing'}\` |
| Deployed slot | \`${s.program.deployedSlot ?? 'n/a'}\` |
| Upgrade authority | \`${s.program.upgradeAuthority ?? 'null (immutable)'}\` |
| Payload size (incl. zero pad) | \`${s.program.programDataBytes} bytes\` |
| ProgramData SHA-256 | \`${s.program.programDataSha256 ?? 'n/a'}\` |
| Expected SHA-256 match | \`${s.program.hashMatches ? 'match' : 'unverified/mismatch'}\` |
| Independent audits | \`${s.securityDisclosures.audits}\` |
| Formal proof scope | \`${s.securityDisclosures.proofScope}\` |

## 2. Mint Authorities and Deterministic Fee Schedule

| Field | Value |
| - | - |
| Mint | \`${s.mint.address}\` |
| Mint authority | \`${s.mint.mintAuthority ?? 'null'}\` |
| Freeze authority | \`${s.mint.freezeAuthority ?? 'null (revoked)'}\` |
| TransferFeeConfig authority | \`${s.mint.transferFeeConfigAuthority ?? 'null'}\` |
| WithdrawWithheld authority | \`${s.mint.withdrawWithheldAuthority ?? 'null'}\` |
| Active T22 transfer fee | \`${s.mint.activeTransferFeeBps} bps\` |
| Older / Newer schedule | \`ep ${s.mint.olderEpoch}: ${s.mint.olderBps} bps / ep ${s.mint.newerEpoch}: ${s.mint.newerBps} bps\` |
| Withheld in mint | \`${formatLamportsAsSol(BigInt(s.mint.withheldInMintAtoms))}\` |

## 3. Backing and Immediately Withdrawable Reserve

| Field | Value |
| - | - |
| Stake pool program | \`${s.backing.stakePoolProgram}\` |
| Stake pool | \`${s.backing.stakePool}\` |
| TVL | \`${formatLamportsAsSol(BigInt(s.backing.tvlLamports))} SOL\` |
| Gross reserve | \`${formatLamportsAsSol(BigInt(s.backing.grossReserveLamports))} SOL\` |
| Reserve rent floor | \`${formatLamportsAsSol(BigInt(s.backing.reserveRentFloorLamports))} SOL\` |
| Withdrawable reserve | \`${formatLamportsAsSol(BigInt(s.backing.withdrawableReserveLamports))} SOL\` |
| NAV | \`${s.backing.navSolPerToken.toFixed(6)} SOL\` |
| Deposit / Withdrawal / Epoch fee | \`${s.backing.depositFee}\` / \`${s.backing.withdrawalFee}\` / \`${s.backing.epochFee}\` |
| Epoch progress | \`${s.epoch.current} (${s.epoch.progressPct.toFixed(2)}%, next in ~${s.epoch.nextEpochEtaHours.toFixed(1)}h)\` |

## 4. Organic vs Operator Flow Attribution

| Metric | Value |
| - | - |
| Organic share | \`${orgStr}\` (\`${s.flowAttribution.organicEvents}\` events) |
| Operator share | \`${opStr}\` (\`${s.flowAttribution.operatorEvents}\` events) |
| Unattributed events | \`${s.flowAttribution.unattributedEvents}\` |
| Note | ${s.flowAttribution.note} |

## 5. Side-Pool Fee-Tier Telemetry (Read-Only)

| Metric | Value |
| - | - |
| Pools inspected | \`${s.sidePoolTelemetry.totalPoolsInspected}\` |
| High-fee pools (>= 50%) | \`${s.sidePoolTelemetry.highFee50PctPlusCount}\` |
| Kingmaker band (79 to 99%) | \`${s.sidePoolTelemetry.kingmakerBand79To99PctCount}\` |
| Recurring LP cluster wallets | \`${s.sidePoolTelemetry.recurringLpClusterWallets.length}\` |
| Organic / Operator-or-recurring pools | \`${s.sidePoolTelemetry.organicPoolCount}\` / \`${s.sidePoolTelemetry.operatorOrRecurringLpPoolCount}\` |

| Pair | Pool | Fee Tier | Classification | Recurring LPs |
| - | - | - | - | - |
${sideRows}

${s.sidePoolTelemetry.sourceCitation}

## 6. Disclosures

- ${s.securityDisclosures.grossBurnYieldCaveat}
- Legacy v1 program \`${s.securityDisclosures.legacyV1Untouched}\` remains untouched for existing coins.
- Deposit fee is \`${s.securityDisclosures.depositFeeBps} bps\` (\`0%\` default on direct StakePool deposit).

## 7. Recent Confirmed Transactions

| UTC Time | Action | Class | Detail | Explorer |
| - | - | - | - | - |
${txRows}
`
}

function parseArg(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag)
  return idx >= 0 ? argv[idx + 1] : undefined
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const rpcUrl = parseArg(argv, '--rpc') ?? process.env.RPC_URL ?? ''
  const programId = parseArg(argv, '--program-id') ?? process.env.TORO_PROGRAM_ID ?? ''
  const mint = parseArg(argv, '--mint') ?? process.env.TORO_MINT ?? ''
  const stakePool = parseArg(argv, '--stake-pool') ?? process.env.TORO_STAKE_POOL ?? ''
  const expectedSha256 = parseArg(argv, '--expected-sha256') ?? process.env.TORO_EXPECTED_SHA256 ?? null
  const outDir = parseArg(argv, '--out-dir') ?? '.'
  const allowMutable = argv.includes('--allow-mutable-dry-run')
  const networkRaw = parseArg(argv, '--network') ?? 'mainnet-beta'
  const network = networkRaw === 'devnet' ? 'devnet' : 'mainnet-beta'

  if (!rpcUrl || !programId || !mint || !stakePool) {
    console.error(
      'Usage: receipts.ts --rpc <URL> --program-id <PUBKEY> --mint <PUBKEY> --stake-pool <PUBKEY> [--expected-sha256 <HEX>] [--out-dir <DIR>] [--network mainnet-beta|devnet] [--allow-mutable-dry-run]',
    )
    process.exit(2)
  }

  const rpc = new JsonRpcClient(rpcUrl)
  const { snapshot, programCheck } = await generateReceiptSnapshot(rpc, {
    network,
    programId,
    mint,
    stakePool,
    expectedSha256,
    allowMutableDryRun: allowMutable,
  })
  if (!programCheck.ok) {
    console.error(`Preflight failed: ${programCheck.errors.join('; ')}`)
    process.exit(1)
  }

  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(path.join(outDir, 'receipts.json'), JSON.stringify(snapshot, null, 2) + '\n')
  fs.writeFileSync(path.join(outDir, 'RECEIPTS.md'), renderReceiptMarkdown(snapshot))
  console.log(
    `[receipts] slot=${snapshot.slot} nav=${snapshot.backing.navSolPerToken} withdrawable=${snapshot.backing.withdrawableReserveLamports} lamports`,
  )
}

const isMain = import.meta.url === `file://${process.argv[1]}`
if (isMain) {
  main().catch((e) => {
    console.error(`[receipts] fatal: ${(e as Error).message}`)
    process.exit(1)
  })
}
