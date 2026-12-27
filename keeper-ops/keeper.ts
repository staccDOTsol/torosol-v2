#!/usr/bin/env bun
/**
 * keeper.ts: Permissionless, dry-run-default keeper for ToroSOL v2.
 * Distilled from 03_keeper_service.ts, 63_bump_walker_daemon.ts (5d3427b LRU fix), and 06_receipts.ts.
 *
 * Safety invariants:
 *   1. Dry-run by default. Passing --send without --confirm-broadcast and --signer is refused.
 *   2. Zero reliance on 331n discretionary keys; never loads ~/.config/solana/id.json or ~/hooked.json.
 *   3. Fail-closed RPC slot-lag guard + ProgramData SHA-256 + upgrade_authority == null preflight.
 *   4. Preserves real-time deterministic SlotReferenceFee ratchet/decay levers under immutable PDA caps.
 *   5. Tracks organic vs operator flow strictly by observed signer vs configured operatorWallets.
 *   6. Zero secrets, zero API keys, zero hardcoded rebate addresses.
 */

import fs from 'node:fs'
import { isValidPubkey } from './base58.ts'
import {
  checkRpcSlotLag,
  DEFAULT_MAX_SLOT_LAG,
  isBlockedProgramId,
  JsonRpcClient,
  verifyProgramDataPreflight,
  type ProgramDataCheckResult,
  type RpcClient,
  type SlotLagReport,
} from './chain.ts'
import {
  buildFlowAttributionSummary,
  type FlowAttributionSummary,
} from './receipts.ts'

export const FORBIDDEN_DISCRETIONARY_EOA_PREFIX = '331nEBz4'

export interface BroadcastGuardInput {
  sendRequested: boolean
  confirmBroadcast: boolean
  signerPath: string | null
  allowMutableDryRun: boolean
  programCheck: ProgramDataCheckResult
  slotLag: SlotLagReport
}

export interface BroadcastGuardResult {
  allowedToBroadcast: boolean
  mode: 'dry-run' | 'refused' | 'armed-unsigned'
  reasons: string[]
}

/**
 * Enforces fail-closed dry-run default. Never permits broadcast without explicit
 * --send, --confirm-broadcast, --signer, immutable ProgramData hash match, and fresh RPC.
 */
export function evaluateBroadcastGuard(input: BroadcastGuardInput): BroadcastGuardResult {
  const reasons: string[] = []

  if (!input.slotLag.ok) {
    reasons.push(`RPC slot-lag guard failed: ${input.slotLag.reason}`)
  }
  if (!input.programCheck.ok) {
    reasons.push(`ProgramData preflight failed: ${input.programCheck.errors.join('; ')}`)
  }

  if (!input.sendRequested) {
    return {
      allowedToBroadcast: false,
      mode: reasons.length === 0 ? 'dry-run' : 'refused',
      reasons,
    }
  }

  if (!input.confirmBroadcast) {
    reasons.push('--send refused: missing explicit --confirm-broadcast flag.')
  }
  if (!input.signerPath || input.signerPath.trim().length === 0) {
    reasons.push('--send refused: missing explicit --signer <path> (never defaults to 331n or id.json).')
  }
  if (input.allowMutableDryRun) {
    reasons.push('--send refused: --allow-mutable-dry-run cannot be combined with broadcast.')
  }
  if (!input.programCheck.isImmutable) {
    reasons.push('--send refused: program upgrade_authority must be null (immutable).')
  }
  if (!input.programCheck.hashMatches) {
    reasons.push('--send refused: ProgramData SHA-256 does not match expected build hash.')
  }

  return {
    allowedToBroadcast: reasons.length === 0,
    mode: reasons.length === 0 ? 'armed-unsigned' : 'refused',
    reasons,
  }
}

export interface PoolDescriptor {
  poolAddress: string
  mintA: string
  mintB: string
  programId: string
  withheldAtomsA?: bigint
  withheldAtomsB?: bigint
  spotPrice?: number
}

export interface ScheduledTick {
  coinMint: string
  pool: PoolDescriptor
  aToB: boolean
  reason: string
}

/**
 * LRU per-coin scheduler distilled from 63_bump_walker_daemon.ts (commit 5d3427b).
 * Groups pools under EVERY managed coin they touch (both mintA and mintB) so base58
 * ordering never starves high-letter coins.
 */
export class CoinLruScheduler {
  private readonly lastWalkedAt = new Map<string, number>()
  private readonly coinPoolCursor = new Map<string, number>()
  private tickCount = 0

  selectNext(
    pools: PoolDescriptor[],
    managedMints: Set<string>,
    programId: string,
    nowMs: number,
  ): ScheduledTick | null {
    const poolsByCoin = new Map<string, PoolDescriptor[]>()
    for (const p of pools) {
      if (p.programId !== programId) continue
      for (const mint of [p.mintA, p.mintB]) {
        if (!managedMints.has(mint)) continue
        const list = poolsByCoin.get(mint) ?? []
        if (!list.some((x) => x.poolAddress === p.poolAddress)) {
          list.push(p)
        }
        poolsByCoin.set(mint, list)
      }
    }

    if (poolsByCoin.size === 0) return null

    let targetCoin = ''
    let oldest = Number.POSITIVE_INFINITY
    for (const coin of poolsByCoin.keys()) {
      const ts = this.lastWalkedAt.get(coin) ?? 0
      if (ts < oldest) {
        oldest = ts
        targetCoin = coin
      }
    }

    const coinPools = poolsByCoin.get(targetCoin)!
    const cursor = this.coinPoolCursor.get(targetCoin) ?? 0
    const pool = coinPools[cursor % coinPools.length]!
    this.coinPoolCursor.set(targetCoin, cursor + 1)
    this.lastWalkedAt.set(targetCoin, nowMs)

    const coinIsA = pool.mintA === targetCoin
    const aToB = this.tickCount % 2 === 0 ? !coinIsA : coinIsA
    this.tickCount += 1

    return {
      coinMint: targetCoin,
      pool,
      aToB,
      reason: `lru-coin=${targetCoin.slice(0, 6)} pool=${pool.poolAddress.slice(0, 6)} cursor=${cursor % coinPools.length}/${coinPools.length}`,
    }
  }
}

export interface SlotReferenceFeeState {
  currentBps: number
  lastUpdateSlot: number
  floorBps: number
  hardCeilingBps: number
  decayBpsPerEpochSlots: number
  decayWindowSlots: number
  ratchetStepBps: number
  recentUseCount: number
  authorityPda: string
}

/**
 * Real-time deterministic SlotReferenceFee ratchet/decay evaluator (preserving EpochFeeMath mechanics).
 * Ratchets up deterministically with usage and decays down over elapsed slot time, clamped strictly
 * to [floorBps, hardCeilingBps] owned by an immutable PDA (zero discretionary EOA override).
 */
export function computeSlotReferenceFeeBps(
  state: SlotReferenceFeeState,
  currentSlot: number,
): {
  nextBps: number
  ratchetDeltaBps: number
  decayDeltaBps: number
  clampedToCeiling: boolean
  clampedToFloor: boolean
  elapsedSlots: number
} {
  if (state.floorBps < 0 || state.hardCeilingBps < state.floorBps || state.hardCeilingBps > 10_000) {
    throw new Error('Invalid floorBps/hardCeilingBps bounds')
  }
  if (state.decayWindowSlots <= 0) {
    throw new Error('decayWindowSlots must be > 0')
  }
  const elapsedSlots = Math.max(0, currentSlot - state.lastUpdateSlot)
  const decayDeltaBps = Math.floor(
    (elapsedSlots * state.decayBpsPerEpochSlots) / state.decayWindowSlots,
  )
  const ratchetDeltaBps = Math.max(0, state.recentUseCount) * Math.max(0, state.ratchetStepBps)
  const raw = state.currentBps + ratchetDeltaBps - decayDeltaBps

  let nextBps = raw
  let clampedToCeiling = false
  let clampedToFloor = false
  if (nextBps > state.hardCeilingBps) {
    nextBps = state.hardCeilingBps
    clampedToCeiling = true
  }
  if (nextBps < state.floorBps) {
    nextBps = state.floorBps
    clampedToFloor = true
  }

  return {
    nextBps,
    ratchetDeltaBps,
    decayDeltaBps,
    clampedToCeiling,
    clampedToFloor,
    elapsedSlots,
  }
}

/**
 * Immutable atomic burn / POL conservation split verifier.
 * Guarantees burnAtoms + polAtoms === totalAtoms with zero rounding loss.
 */
export function computeBurnPolSplit(
  totalAtoms: bigint,
  burnBps: number,
): { burnAtoms: bigint; polAtoms: bigint; conserved: boolean } {
  if (totalAtoms < 0n) throw new Error('totalAtoms cannot be negative')
  if (!Number.isInteger(burnBps) || burnBps < 0 || burnBps > 10_000) {
    throw new Error(`burnBps must be integer in 0..10000, got ${burnBps}`)
  }
  const burnAtoms = (totalAtoms * BigInt(burnBps)) / 10_000n
  const polAtoms = totalAtoms - burnAtoms
  return {
    burnAtoms,
    polAtoms,
    conserved: burnAtoms + polAtoms === totalAtoms,
  }
}

/**
 * Computes round-trip mint-arb and burn-arb break-even NAV multipliers
 * distilled from 03_keeper_service.ts.
 */
export function computeArbThresholds(args: {
  nav: number
  t22Bps: number
  orcaFeeHundredthsBp: number
  solDepFeeRatio: number
  solWdFeeRatio: number
}): {
  mintArbBreakEven: number
  burnArbBreakEven: number
  roundtripLossPct: number
} {
  const fT22 = args.t22Bps / 10_000
  const fOrca = args.orcaFeeHundredthsBp / 1_000_000
  const denom = (1 - args.solDepFeeRatio) * (1 - fT22) * (1 - fOrca)
  const mintArbBreakEven = denom > 0 ? args.nav / denom : Number.POSITIVE_INFINITY
  const burnArbBreakEven = args.nav * (1 - args.solWdFeeRatio) * (1 - fT22) * (1 - fOrca)
  const roundtripLossPct =
    Number.isFinite(mintArbBreakEven) && mintArbBreakEven > 0
      ? ((mintArbBreakEven - burnArbBreakEven) / mintArbBreakEven) * 100
      : 100
  return { mintArbBreakEven, burnArbBreakEven, roundtripLossPct }
}

export interface KeeperConfig {
  rpcUrl: string
  backupRpcUrls: string[]
  programId: string
  expectedSha256: string | null
  maxSlotLag: number
  allowMutableDryRun: boolean
  operatorWallets: string[]
  burnBps: number
  sendRequested: boolean
  confirmBroadcast: boolean
  signerPath: string | null
  pools: PoolDescriptor[]
  managedMints: string[]
  flowEvents: { signer?: string | null; volumeAtoms: bigint; tollAtoms: bigint }[]
}

export interface KeeperPlanOutput {
  timestampUtc: string
  mode: BroadcastGuardResult['mode']
  allowedToBroadcast: boolean
  guardReasons: string[]
  slotLag: SlotLagReport
  programCheck: ProgramDataCheckResult
  nextScheduledTick: ScheduledTick | null
  flowAttribution: FlowAttributionSummary
  actions: string[]
  disclosures: {
    usesDiscretionary331nKey: false
    audits: 0
    depositFeeBps: 0
    note: string
  }
}

export function validateKeeperConfig(cfg: KeeperConfig): string[] {
  const errors: string[] = []
  const blocked = isBlockedProgramId(cfg.programId)
  if (blocked) errors.push(blocked)

  for (const w of cfg.operatorWallets) {
    if (!isValidPubkey(w)) errors.push(`Invalid operatorWallet pubkey: ${w}`)
  }
  if (!Number.isInteger(cfg.burnBps) || cfg.burnBps < 0 || cfg.burnBps > 10_000) {
    errors.push(`Invalid burnBps: ${cfg.burnBps}`)
  }
  if (cfg.signerPath && cfg.signerPath.includes(FORBIDDEN_DISCRETIONARY_EOA_PREFIX)) {
    errors.push('Refusing discretionary legacy EOA 331n signer path.')
  }
  return errors
}

export async function runKeeperPreflightAndPlan(
  primary: RpcClient,
  peers: RpcClient[],
  cfg: KeeperConfig,
  scheduler: CoinLruScheduler = new CoinLruScheduler(),
  nowMs = Date.now(),
): Promise<KeeperPlanOutput> {
  const cfgErrors = validateKeeperConfig(cfg)
  if (cfgErrors.length > 0) {
    throw new Error(`Invalid keeper config: ${cfgErrors.join('; ')}`)
  }

  const slotLag = await checkRpcSlotLag(primary, peers, { maxSlotLag: cfg.maxSlotLag })
  const programCheck = await verifyProgramDataPreflight(primary, {
    programId: cfg.programId,
    expectedSha256: cfg.expectedSha256,
    requireHashMatch: cfg.sendRequested,
    allowMutableDryRun: cfg.allowMutableDryRun,
  })

  const guard = evaluateBroadcastGuard({
    sendRequested: cfg.sendRequested,
    confirmBroadcast: cfg.confirmBroadcast,
    signerPath: cfg.signerPath,
    allowMutableDryRun: cfg.allowMutableDryRun,
    programCheck,
    slotLag,
  })

  const nextScheduledTick =
    guard.mode === 'refused'
      ? null
      : scheduler.selectNext(cfg.pools, new Set(cfg.managedMints), cfg.programId, nowMs)

  const flowAttribution = buildFlowAttributionSummary(cfg.flowEvents, new Set(cfg.operatorWallets))

  const actions: string[] = []
  if (guard.mode === 'refused') {
    actions.push('ABORT: preflight or broadcast guard refused execution.')
  } else {
    actions.push('PLAN(permissionless): crank SlotReferenceFee epoch/slot decay if elapsed > 0.')
    if (nextScheduledTick) {
      const p = nextScheduledTick.pool
      const totalWithheld = (p.withheldAtomsA ?? 0n) + (p.withheldAtomsB ?? 0n)
      const split = computeBurnPolSplit(totalWithheld, cfg.burnBps)
      actions.push(
        `PLAN(lru): ${nextScheduledTick.reason} dir=${nextScheduledTick.aToB ? 'A>B' : 'B>A'} withheld=${totalWithheld.toString()} burn=${split.burnAtoms.toString()} pol=${split.polAtoms.toString()}`,
      )
    } else {
      actions.push('PLAN(lru): no managed pools registered for target programId.')
    }
    if (guard.mode === 'armed-unsigned') {
      actions.push(
        'REFUSED_TO_BROADCAST: keeper-ops ships unsigned dry-run planning only; execute signed tx solely via explicit user-approved Stage 0 deploy step.',
      )
    }
  }

  return {
    timestampUtc: new Date(nowMs).toISOString(),
    mode: guard.mode,
    allowedToBroadcast: false, // Never broadcasts autonomously from keeper-ops
    guardReasons: guard.reasons,
    slotLag,
    programCheck,
    nextScheduledTick,
    flowAttribution,
    actions,
    disclosures: {
      usesDiscretionary331nKey: false,
      audits: 0,
      depositFeeBps: 0,
      note: 'Permissionless dry-run planner. Zero EOA fee override; fees follow deterministic SlotReferenceFee PDA ratchet/decay bounds.',
    },
  }
}

function parseArg(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag)
  return idx >= 0 ? argv[idx + 1] : undefined
}

function parseConfigFile(filePath: string): Partial<KeeperConfig> {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>
  return {
    programId: typeof raw.programId === 'string' ? raw.programId : undefined,
    expectedSha256: typeof raw.expectedSha256 === 'string' ? raw.expectedSha256 : undefined,
    operatorWallets: Array.isArray(raw.operatorWallets) ? (raw.operatorWallets as string[]) : undefined,
    managedMints: Array.isArray(raw.managedMints) ? (raw.managedMints as string[]) : undefined,
    burnBps: typeof raw.burnBps === 'number' ? raw.burnBps : undefined,
    pools: Array.isArray(raw.pools) ? (raw.pools as PoolDescriptor[]) : undefined,
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.length === 0) {
    console.log(`Usage: keeper.ts --rpc <URL> --program-id <PUBKEY> [options]
Options:
  --backup-rpc <URL,...>      Optional peer RPCs for slot-lag guard
  --expected-sha256 <HEX>     Expected ProgramData[45:] SHA-256 (incl. zero pad)
  --max-slot-lag <N>          Max allowed slot lag (default ${DEFAULT_MAX_SLOT_LAG})
  --operator-wallets <CSV>    Pubkeys attributed as operator flow (default empty)
  --config <FILE>             Optional JSON config (programId, expectedSha256, pools, managedMints)
  --burn-bps <N>              Immutable burn split bps (default 10000)
  --allow-mutable-dry-run     Allow pre-freeze dry-run inspection only (never with --send)
  --send                      Disabled unless paired with --confirm-broadcast and --signer <PATH>
  --confirm-broadcast         Explicit operator broadcast acknowledgment
  --signer <PATH>             Explicit non-331n signer file path`)
    return
  }

  const cfgFile = parseArg(argv, '--config')
  const fileCfg = cfgFile ? parseConfigFile(cfgFile) : {}
  const rpcUrl = parseArg(argv, '--rpc') ?? process.env.RPC_URL ?? ''
  const backupRaw = parseArg(argv, '--backup-rpc') ?? ''
  const programId = parseArg(argv, '--program-id') ?? fileCfg.programId ?? process.env.TORO_PROGRAM_ID ?? ''
  const expectedSha256 =
    parseArg(argv, '--expected-sha256') ?? fileCfg.expectedSha256 ?? process.env.TORO_EXPECTED_SHA256 ?? null
  const maxSlotLag = Number(parseArg(argv, '--max-slot-lag') ?? String(DEFAULT_MAX_SLOT_LAG))
  const opWalletsRaw = parseArg(argv, '--operator-wallets') ?? ''
  const operatorWallets = opWalletsRaw
    ? opWalletsRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : (fileCfg.operatorWallets ?? [])
  const burnBps = Number(parseArg(argv, '--burn-bps') ?? String(fileCfg.burnBps ?? 10_000))
  const sendRequested = argv.includes('--send')
  const confirmBroadcast = argv.includes('--confirm-broadcast')
  const signerPath = parseArg(argv, '--signer') ?? null
  const allowMutableDryRun = argv.includes('--allow-mutable-dry-run')

  if (!rpcUrl || !programId) {
    console.error('[keeper] missing required --rpc or --program-id')
    process.exit(2)
  }

  // Fail closed immediately on --send without explicit confirmation + signer before making any RPC assumptions
  if (sendRequested && (!confirmBroadcast || !signerPath)) {
    console.error(
      '[keeper] REFUSED: --send is disabled unless BOTH --confirm-broadcast and --signer <path> are explicitly supplied.',
    )
    process.exit(3)
  }

  const primary = new JsonRpcClient(rpcUrl)
  const peers = backupRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((u) => new JsonRpcClient(u))

  const plan = await runKeeperPreflightAndPlan(primary, peers, {
    rpcUrl,
    backupRpcUrls: peers.map((p) => p.endpoint),
    programId,
    expectedSha256,
    maxSlotLag,
    allowMutableDryRun,
    operatorWallets,
    burnBps,
    sendRequested,
    confirmBroadcast,
    signerPath,
    pools: fileCfg.pools ?? [],
    managedMints: fileCfg.managedMints ?? [],
    flowEvents: [],
  })

  console.log(JSON.stringify(plan, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2))
  if (plan.mode === 'refused') process.exit(1)
}

const isMain = import.meta.url === `file://${process.argv[1]}`
if (isMain) {
  main().catch((e) => {
    console.error(`[keeper] fatal: ${(e as Error).message}`)
    process.exit(1)
  })
}
