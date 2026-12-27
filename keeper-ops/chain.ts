import { encodeBase58, isValidPubkey, sha256Hex } from './base58.ts'

export const BPF_LOADER_UPGRADEABLE_ID = 'BPFLoaderUpgradeab1e11111111111111111111111'
export const STAKE_PROGRAM_ID = 'Stake11111111111111111111111111111111111111'
export const SANCTUM_STAKE_POOL_PROGRAM_ID = 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY'
export const ORCA_WHIRLPOOL_PROGRAM_ID = 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc'
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const METEORA_DAMM_V2_PROGRAM_ID = 'cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG'
export const LEAN_CLIENT_CHECKER_KEY = '9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC'

/**
 * Legacy or permanently closed program IDs that must never be targeted by ToroSOL v2 keeper execution.
 * 62sN5ruW stays alive strictly for legacy v1 coins and is untouched by v2.
 */
export const CLOSED_PROGRAM_IDS = new Set<string>([
  'toroWtvp7DNVwSBp3RiYf3g8yydrmRUgmmvfHkwBbqG',
])
export const CLOSED_PROGRAM_PREFIXES = ['toroWtvp', '62c8kgj1', 'HKiSnPXa']
export const LEGACY_V1_UNTOUCHED_PROGRAM_IDS = new Set<string>([
  '62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP',
])

export const PROGRAMDATA_HEADER_SIZE = 45 // tag(4) + slot(8) + option(1) + authority(32)
export const STAKE_ACCOUNT_SIZE = 200
export const DEFAULT_MAX_SLOT_LAG = 50
export const DEFAULT_MAX_FINALIZED_SPREAD = 64

export interface RpcAccountData {
  owner: string
  lamports: bigint
  executable: boolean
  data: Buffer
}

export interface RpcClient {
  endpoint: string
  getSlot(commitment: 'processed' | 'confirmed' | 'finalized'): Promise<number>
  getEpochInfo(): Promise<{ epoch: number; slotIndex: number; slotsInEpoch: number }>
  getAccountInfo(pubkey: string): Promise<RpcAccountData | null>
  getMinimumBalanceForRentExemption(dataLen: number): Promise<bigint>
}

export interface SlotLagReport {
  ok: boolean
  endpoint: string
  confirmedSlot: number
  finalizedSlot: number
  maxSeenSlot: number
  slotLag: number
  finalizedSpread: number
  maxAllowedLag: number
  reason: string
}

export interface ProgramDataCheckResult {
  ok: boolean
  programId: string
  programDataAddress: string | null
  deployedSlot: bigint | null
  upgradeAuthority: string | null
  payloadBytes: number
  payloadSha256: string | null
  trimmedElfBytes: number
  trimmedElfSha256: string | null
  expectedSha256: string | null
  hashMatches: boolean
  isImmutable: boolean
  errors: string[]
}

export interface ParsedPoolFee {
  numerator: bigint
  denominator: bigint
}

export interface ParsedStakePool {
  manager: string
  staker: string
  validatorList: string
  reserveStake: string
  poolMint: string
  managerFeeAccount: string
  totalLamports: bigint
  poolTokenSupply: bigint
  lastUpdateEpoch: bigint
  epochFee: ParsedPoolFee
  solDepositFee: ParsedPoolFee
  solWithdrawalFee: ParsedPoolFee
  navSolPerToken: number
}

export interface ParsedT22Mint {
  mintAuthority: string | null
  freezeAuthority: string | null
  supply: bigint
  decimals: number
  hasTransferFeeConfig: boolean
  transferFeeConfigAuthority: string | null
  withdrawWithheldAuthority: string | null
  withheldInMint: bigint
  olderEpoch: bigint
  olderBps: number
  olderMaxFee: bigint
  newerEpoch: bigint
  newerBps: number
  newerMaxFee: bigint
  activeBps: number
}

export function isBlockedProgramId(programId: string): string | null {
  if (!isValidPubkey(programId)) return `Invalid base58 pubkey: ${programId}`
  if (CLOSED_PROGRAM_IDS.has(programId) || CLOSED_PROGRAM_PREFIXES.some((p) => programId.startsWith(p))) {
    return `Refusing closed legacy program: ${programId}`
  }
  if (LEGACY_V1_UNTOUCHED_PROGRAM_IDS.has(programId)) {
    return `Refusing untouched legacy v1 program 62sN5ruW: ${programId}`
  }
  return null
}

/**
 * Parse Loader-v3 Program account: tag=2 (u32 LE) + programDataAddress (32 bytes).
 */
export function parseUpgradeableProgramAccount(data: Buffer): { programDataAddress: string } {
  if (data.length < 36) {
    throw new Error(`Program account too short (${data.length} bytes, expected >= 36)`)
  }
  const tag = data.readUInt32LE(0)
  if (tag !== 2) {
    throw new Error(`Expected UpgradeableLoaderState::Program tag=2, got ${tag}`)
  }
  return { programDataAddress: encodeBase58(data.subarray(4, 36)) }
}

/**
 * Parse Loader-v3 ProgramData account:
 *   0..4:   tag=3 (u32 LE)
 *   4..12:  last deployed slot (u64 LE)
 *   12:     Option<Pubkey> tag (0 = None/immutable, 1 = Some(authority))
 *   13..45: upgrade authority pubkey bytes (zeroed when tag=0)
 *   45..:   ELF payload including trailing zero padding preserved on upgrade
 */
export function parseProgramDataAccount(data: Buffer): {
  deployedSlot: bigint
  upgradeAuthority: string | null
  payload: Buffer
  payloadSha256: string
  trimmedElfBytes: number
  trimmedElfSha256: string
} {
  if (data.length < PROGRAMDATA_HEADER_SIZE) {
    throw new Error(`ProgramData too short (${data.length} bytes, expected >= ${PROGRAMDATA_HEADER_SIZE})`)
  }
  const tag = data.readUInt32LE(0)
  if (tag !== 3) {
    throw new Error(`Expected UpgradeableLoaderState::ProgramData tag=3, got ${tag}`)
  }
  const deployedSlot = data.readBigUInt64LE(4)
  const opt = data[12]
  if (opt !== 0 && opt !== 1) {
    throw new Error(`Invalid upgrade authority Option tag: ${opt}`)
  }
  const upgradeAuthority = opt === 1 ? encodeBase58(data.subarray(13, 45)) : null
  const payload = data.subarray(PROGRAMDATA_HEADER_SIZE)
  const payloadSha256 = sha256Hex(payload)

  let trimmedLen = payload.length
  while (trimmedLen > 0 && payload[trimmedLen - 1] === 0) trimmedLen--
  const trimmedElfSha256 = sha256Hex(payload.subarray(0, trimmedLen))

  return {
    deployedSlot,
    upgradeAuthority,
    payload,
    payloadSha256,
    trimmedElfBytes: trimmedLen,
    trimmedElfSha256,
  }
}

/**
 * Fail-closed preflight verifying:
 *   1. programId is not a closed or legacy v1 program.
 *   2. program account exists, is executable, owned by BPFLoaderUpgradeab1e.
 *   3. ProgramData account exists, owned by BPFLoaderUpgradeab1e.
 *   4. upgrade_authority == null (immutable / frozen).
 *   5. Full ProgramData[45:] SHA-256 (including zero padding) matches expectedSha256 when provided.
 */
export async function verifyProgramDataPreflight(
  rpc: RpcClient,
  opts: {
    programId: string
    expectedSha256?: string | null
    requireHashMatch?: boolean
    allowMutableDryRun?: boolean
  },
): Promise<ProgramDataCheckResult> {
  const errors: string[] = []
  const expectedNorm = opts.expectedSha256 ? opts.expectedSha256.trim().toLowerCase() : null
  const blocked = isBlockedProgramId(opts.programId)
  if (blocked) errors.push(blocked)

  if (expectedNorm !== null && !/^[0-9a-f]{64}$/.test(expectedNorm)) {
    errors.push(`Invalid expected SHA-256 digest: ${opts.expectedSha256}`)
  }

  if (opts.requireHashMatch && expectedNorm === null) {
    errors.push('Missing expected ProgramData SHA-256 hash (required for preflight verification)')
  }

  if (blocked) {
    return {
      ok: false,
      programId: opts.programId,
      programDataAddress: null,
      deployedSlot: null,
      upgradeAuthority: null,
      payloadBytes: 0,
      payloadSha256: null,
      trimmedElfBytes: 0,
      trimmedElfSha256: null,
      expectedSha256: expectedNorm,
      hashMatches: false,
      isImmutable: false,
      errors,
    }
  }

  const progAcc = await rpc.getAccountInfo(opts.programId)
  if (!progAcc) {
    errors.push(`Program account not found on RPC: ${opts.programId}`)
    return {
      ok: false,
      programId: opts.programId,
      programDataAddress: null,
      deployedSlot: null,
      upgradeAuthority: null,
      payloadBytes: 0,
      payloadSha256: null,
      trimmedElfBytes: 0,
      trimmedElfSha256: null,
      expectedSha256: expectedNorm,
      hashMatches: false,
      isImmutable: false,
      errors,
    }
  }
  if (!progAcc.executable) {
    errors.push(`Program account is not executable: ${opts.programId}`)
  }
  if (progAcc.owner !== BPF_LOADER_UPGRADEABLE_ID) {
    errors.push(`Unexpected program owner ${progAcc.owner}, expected ${BPF_LOADER_UPGRADEABLE_ID}`)
  }

  let programDataAddress: string
  try {
    programDataAddress = parseUpgradeableProgramAccount(progAcc.data).programDataAddress
  } catch (e) {
    errors.push((e as Error).message)
    return {
      ok: false,
      programId: opts.programId,
      programDataAddress: null,
      deployedSlot: null,
      upgradeAuthority: null,
      payloadBytes: 0,
      payloadSha256: null,
      trimmedElfBytes: 0,
      trimmedElfSha256: null,
      expectedSha256: expectedNorm,
      hashMatches: false,
      isImmutable: false,
      errors,
    }
  }

  const pdAcc = await rpc.getAccountInfo(programDataAddress)
  if (!pdAcc) {
    errors.push(`ProgramData account missing (program may be closed): ${programDataAddress}`)
    return {
      ok: false,
      programId: opts.programId,
      programDataAddress,
      deployedSlot: null,
      upgradeAuthority: null,
      payloadBytes: 0,
      payloadSha256: null,
      trimmedElfBytes: 0,
      trimmedElfSha256: null,
      expectedSha256: expectedNorm,
      hashMatches: false,
      isImmutable: false,
      errors,
    }
  }
  if (pdAcc.owner !== BPF_LOADER_UPGRADEABLE_ID) {
    errors.push(`Unexpected ProgramData owner ${pdAcc.owner}, expected ${BPF_LOADER_UPGRADEABLE_ID}`)
  }

  let parsed: ReturnType<typeof parseProgramDataAccount>
  try {
    parsed = parseProgramDataAccount(pdAcc.data)
  } catch (e) {
    errors.push((e as Error).message)
    return {
      ok: false,
      programId: opts.programId,
      programDataAddress,
      deployedSlot: null,
      upgradeAuthority: null,
      payloadBytes: 0,
      payloadSha256: null,
      trimmedElfBytes: 0,
      trimmedElfSha256: null,
      expectedSha256: expectedNorm,
      hashMatches: false,
      isImmutable: false,
      errors,
    }
  }

  const isImmutable = parsed.upgradeAuthority === null
  if (!isImmutable && !opts.allowMutableDryRun) {
    errors.push(`Program upgrade_authority is mutable (${parsed.upgradeAuthority}); expected null`)
  }

  const hashMatches = expectedNorm !== null ? parsed.payloadSha256 === expectedNorm : false
  if (expectedNorm !== null && !hashMatches) {
    errors.push(`ProgramData SHA-256 mismatch: on-chain=${parsed.payloadSha256} expected=${expectedNorm}`)
  }

  return {
    ok: errors.length === 0,
    programId: opts.programId,
    programDataAddress,
    deployedSlot: parsed.deployedSlot,
    upgradeAuthority: parsed.upgradeAuthority,
    payloadBytes: parsed.payload.length,
    payloadSha256: parsed.payloadSha256,
    trimmedElfBytes: parsed.trimmedElfBytes,
    trimmedElfSha256: parsed.trimmedElfSha256,
    expectedSha256: expectedNorm,
    hashMatches,
    isImmutable,
    errors,
  }
}

/**
 * Checks RPC slot freshness against optional peer/backup endpoints and confirmed-vs-finalized spread.
 */
export async function checkRpcSlotLag(
  primary: RpcClient,
  peers: RpcClient[] = [],
  opts: { maxSlotLag?: number; maxFinalizedSpread?: number } = {},
): Promise<SlotLagReport> {
  const maxAllowedLag = opts.maxSlotLag ?? DEFAULT_MAX_SLOT_LAG
  const maxSpread = opts.maxFinalizedSpread ?? DEFAULT_MAX_FINALIZED_SPREAD

  const [confirmedSlot, finalizedSlot] = await Promise.all([
    primary.getSlot('confirmed'),
    primary.getSlot('finalized'),
  ])

  let maxSeenSlot = confirmedSlot
  const peerErrors: string[] = []
  for (const peer of peers) {
    try {
      const peerSlot = await peer.getSlot('confirmed')
      if (peerSlot > maxSeenSlot) maxSeenSlot = peerSlot
    } catch (e) {
      peerErrors.push(`${sanitizeEndpoint(peer.endpoint)}: ${(e as Error).message}`)
    }
  }

  const slotLag = Math.max(0, maxSeenSlot - confirmedSlot)
  const finalizedSpread = confirmedSlot - finalizedSlot

  let ok = true
  let reason = 'ok'
  if (confirmedSlot <= 0 || finalizedSlot <= 0) {
    ok = false
    reason = `Invalid RPC slots confirmed=${confirmedSlot} finalized=${finalizedSlot}`
  } else if (finalizedSpread < 0) {
    ok = false
    reason = `Inconsistent RPC state: confirmed (${confirmedSlot}) < finalized (${finalizedSlot})`
  } else if (slotLag > maxAllowedLag) {
    ok = false
    reason = `Primary RPC lags peers by ${slotLag} slots (limit ${maxAllowedLag})`
  } else if (finalizedSpread > maxSpread) {
    ok = false
    reason = `Confirmed-to-finalized spread ${finalizedSpread} exceeds ${maxSpread} slots`
  } else if (peerErrors.length > 0 && peers.length === peerErrors.length) {
    reason = `ok (primary only; all peers failed: ${peerErrors.join('; ')})`
  }

  return {
    ok,
    endpoint: sanitizeEndpoint(primary.endpoint),
    confirmedSlot,
    finalizedSlot,
    maxSeenSlot,
    slotLag,
    finalizedSpread,
    maxAllowedLag,
    reason,
  }
}

export function sanitizeEndpoint(url: string): string {
  try {
    const u = new URL(url)
    return `${u.protocol}//${u.host}${u.pathname}`
  } catch {
    return url.split('?')[0] ?? url
  }
}

/**
 * Verifies Sanctum SP12tWFx StakeStateV2::Initialized reserve stake rent floor.
 * Matches sanctum.ts: max(recorded rent_exempt_reserve, live chain rent).
 */
export function computeReserveRentFloor(account: RpcAccountData | null, currentRent: bigint): bigint {
  if (!account || account.owner !== STAKE_PROGRAM_ID || account.data.length !== STAKE_ACCOUNT_SIZE) {
    throw new Error('Cannot verify stake reserve account layout or owner')
  }
  if (account.data.readUInt32LE(0) !== 1 || currentRent <= 0n) {
    throw new Error('Stake reserve is not initialized or rent floor is invalid')
  }
  const recordedRent = account.data.readBigUInt64LE(4)
  return recordedRent > currentRent ? recordedRent : currentRent
}

/**
 * Parse Sanctum SPL StakePool account (611 bytes) using sequential Option/FutureEpoch decoding.
 */
export function parseStakePoolData(d: Buffer): ParsedStakePool {
  if (d.length < 611) throw new Error(`StakePool account too short: ${d.length} (expected >= 611)`)
  const readFee = (off: number): ParsedPoolFee => {
    if (off + 16 > d.length) throw new Error(`StakePool fee offset out of bounds: ${off}`)
    return {
      denominator: d.readBigUInt64LE(off),
      numerator: d.readBigUInt64LE(off + 8),
    }
  }
  const totalLamports = d.readBigUInt64LE(258)
  const poolTokenSupply = d.readBigUInt64LE(266)
  const lastUpdateEpoch = d.readBigUInt64LE(274)
  const epochFee = readFee(330)

  let off = 346
  const skipFutureFee = () => {
    if (off >= d.length) throw new Error(`StakePool FutureFee tag out of bounds: ${off}`)
    const tag = d[off++]
    if (tag !== 0) off += 16
  }
  const skipOptPubkey = () => {
    if (off >= d.length) throw new Error(`StakePool Option<Pubkey> tag out of bounds: ${off}`)
    const tag = d[off++]
    if (tag !== 0) off += 32
  }
  skipFutureFee() // next_epoch_fee
  skipOptPubkey() // preferred_deposit_validator
  skipOptPubkey() // preferred_withdraw_validator
  off += 16 // stake_deposit_fee
  off += 16 // stake_withdrawal_fee
  skipFutureFee() // next_stake_withdrawal_fee
  off += 1 // stake_referral_fee
  skipOptPubkey() // sol_deposit_authority
  const solDepositFee = readFee(off)
  off += 16
  off += 1 // sol_referral_fee
  skipOptPubkey() // sol_withdraw_authority
  const solWithdrawalFee = readFee(off)

  const navSolPerToken = poolTokenSupply > 0n ? Number(totalLamports) / Number(poolTokenSupply) : 1.0
  return {
    manager: encodeBase58(d.subarray(1, 33)),
    staker: encodeBase58(d.subarray(33, 65)),
    validatorList: encodeBase58(d.subarray(98, 130)),
    reserveStake: encodeBase58(d.subarray(130, 162)),
    poolMint: encodeBase58(d.subarray(162, 194)),
    managerFeeAccount: encodeBase58(d.subarray(194, 226)),
    totalLamports,
    poolTokenSupply,
    lastUpdateEpoch,
    epochFee,
    solDepositFee,
    solWithdrawalFee,
    navSolPerToken,
  }
}

/**
 * Parse Token-2022 mint authorities + full TransferFeeConfig TLV extension (type=1).
 * Extension layout after base+4:
 *   0..32:   transfer_fee_config_authority (COption/Pubkey bytes; all zero = None)
 *   32..64:  withdraw_withheld_authority (Pubkey bytes; all zero = None)
 *   64..72:  withheld_amount (u64 LE)
 *   72..90:  older_transfer_fee { epoch(u64), maximum_fee(u64), transfer_fee_basis_points(u16) }
 *   90..108: newer_transfer_fee { epoch(u64), maximum_fee(u64), transfer_fee_basis_points(u16) }
 */
export function parseT22MintData(d: Buffer, curEpoch: bigint): ParsedT22Mint {
  if (d.length < 82) throw new Error(`Mint account too short: ${d.length}`)
  const mintAuthOpt = d.readUInt32LE(0)
  const mintAuthority = mintAuthOpt === 1 ? encodeBase58(d.subarray(4, 36)) : null
  const supply = d.readBigUInt64LE(36)
  const decimals = d[44]
  const freezeAuthOpt = d.readUInt32LE(46)
  const freezeAuthority = freezeAuthOpt === 1 ? encodeBase58(d.subarray(50, 82)) : null

  const out: ParsedT22Mint = {
    mintAuthority,
    freezeAuthority,
    supply,
    decimals,
    hasTransferFeeConfig: false,
    transferFeeConfigAuthority: null,
    withdrawWithheldAuthority: null,
    withheldInMint: 0n,
    olderEpoch: 0n,
    olderBps: 0,
    olderMaxFee: 0n,
    newerEpoch: 0n,
    newerBps: 0,
    newerMaxFee: 0n,
    activeBps: 0,
  }

  const isAllZero = (slice: Buffer) => slice.every((b) => b === 0)

  if (d.length > 165 && d[165] === 1) {
    let off = 166
    while (off + 4 <= d.length) {
      const type = d.readUInt16LE(off)
      const len = d.readUInt16LE(off + 2)
      if (type === 0) break
      if (type === 1 && len >= 108 && off + 4 + len <= d.length) {
        const b = off + 4
        const feeAuth = d.subarray(b, b + 32)
        const withdrawAuth = d.subarray(b + 32, b + 64)
        out.hasTransferFeeConfig = true
        out.transferFeeConfigAuthority = isAllZero(feeAuth) ? null : encodeBase58(feeAuth)
        out.withdrawWithheldAuthority = isAllZero(withdrawAuth) ? null : encodeBase58(withdrawAuth)
        out.withheldInMint = d.readBigUInt64LE(b + 64)
        out.olderEpoch = d.readBigUInt64LE(b + 72)
        out.olderMaxFee = d.readBigUInt64LE(b + 80)
        out.olderBps = d.readUInt16LE(b + 88)
        out.newerEpoch = d.readBigUInt64LE(b + 90)
        out.newerMaxFee = d.readBigUInt64LE(b + 98)
        out.newerBps = d.readUInt16LE(b + 106)
        out.activeBps = curEpoch >= out.newerEpoch ? out.newerBps : out.olderBps
        break
      }
      off += 4 + len
    }
  }
  return out
}

export class JsonRpcClient implements RpcClient {
  readonly endpoint: string
  private nextId = 1

  constructor(endpoint: string) {
    this.endpoint = endpoint
  }

  private async call<T>(method: string, params: unknown[]): Promise<T> {
    const resp = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method, params }),
    })
    if (!resp.ok) {
      throw new Error(`RPC HTTP ${resp.status} on ${sanitizeEndpoint(this.endpoint)}`)
    }
    const json = (await resp.json()) as { result?: T; error?: { code: number; message: string } }
    if (json.error) {
      throw new Error(`RPC error ${json.error.code}: ${json.error.message}`)
    }
    if (json.result === undefined) {
      throw new Error(`RPC missing result for ${method}`)
    }
    return json.result
  }

  async getSlot(commitment: 'processed' | 'confirmed' | 'finalized'): Promise<number> {
    return this.call<number>('getSlot', [{ commitment }])
  }

  async getEpochInfo(): Promise<{ epoch: number; slotIndex: number; slotsInEpoch: number }> {
    return this.call<{ epoch: number; slotIndex: number; slotsInEpoch: number }>('getEpochInfo', [
      { commitment: 'confirmed' },
    ])
  }

  async getAccountInfo(pubkey: string): Promise<RpcAccountData | null> {
    const res = await this.call<{
      value: {
        owner: string
        lamports: number
        executable: boolean
        data: [string, string]
      } | null
    }>('getAccountInfo', [pubkey, { encoding: 'base64', commitment: 'confirmed' }])
    if (!res.value) return null
    return {
      owner: res.value.owner,
      lamports: BigInt(res.value.lamports),
      executable: res.value.executable,
      data: Buffer.from(res.value.data[0], 'base64'),
    }
  }

  async getMinimumBalanceForRentExemption(dataLen: number): Promise<bigint> {
    const lam = await this.call<number>('getMinimumBalanceForRentExemption', [dataLen, { commitment: 'confirmed' }])
    return BigInt(lam)
  }
}

export async function withRpcFailover<T>(
  endpoints: RpcClient[],
  fn: (client: RpcClient) => Promise<T>,
): Promise<{ client: RpcClient; result: T; attempts: number }> {
  if (endpoints.length === 0) throw new Error('No RPC endpoints configured')
  let lastErr: unknown
  for (let i = 0; i < endpoints.length; i++) {
    try {
      const result = await fn(endpoints[i])
      return { client: endpoints[i], result, attempts: i + 1 }
    } catch (e) {
      lastErr = e
    }
  }
  throw new Error(`All ${endpoints.length} RPC endpoint(s) failed: ${(lastErr as Error).message}`)
}
