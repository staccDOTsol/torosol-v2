import {
  FALLBACK_STAKE_RENT_LAMPORTS,
  MAINNET_V1,
  STAKE_ACCOUNT_SIZE,
} from './constants.ts'

const B58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  let num = 0n
  for (let i = 0; i < bytes.length; i++) {
    num = (num << 8n) + BigInt(bytes[i]!)
  }
  let out = ''
  while (num > 0n) {
    const rem = Number(num % 58n)
    num /= 58n
    out = B58_ALPHABET[rem]! + out
  }
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) {
    out = '1' + out
  }
  return out
}

export function decodeBase64(b64: string): Uint8Array {
  const bin = globalThis.atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function pubkeyAt(bytes: Uint8Array, offset: number): string {
  return encodeBase58(bytes.subarray(offset, offset + 32))
}

function optNonZeroPubkeyAt(bytes: Uint8Array, offset: number): string | null {
  for (let i = 0; i < 32; i++) {
    if (bytes[offset + i] !== 0) return pubkeyAt(bytes, offset)
  }
  return null
}

export interface FeeFraction {
  denominator: bigint
  numerator: bigint
}

export function feeFractionToBps(fee: FeeFraction): number {
  if (fee.denominator <= 0n) return 0
  return Number((fee.numerator * 10_000n) / fee.denominator)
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
  epochFee: FeeFraction
  solDepositFee: FeeFraction
  solWithdrawalFee: FeeFraction
  solWithdrawAuthoritySet: boolean
  navSolPerToken: number | null
}

export function parseStakePoolBytes(bytes: Uint8Array): ParsedStakePool {
  if (bytes.length < 450) {
    throw new Error(`StakePool account too short (${bytes.length} B)`)
  }
  const v = viewOf(bytes)
  const readFee = (off: number): FeeFraction => {
    if (off + 16 > bytes.length) throw new Error('StakePool fee out of bounds')
    return {
      denominator: v.getBigUint64(off, true),
      numerator: v.getBigUint64(off + 8, true),
    }
  }
  const totalLamports = v.getBigUint64(258, true)
  const poolTokenSupply = v.getBigUint64(266, true)
  const lastUpdateEpoch = v.getBigUint64(274, true)
  const epochFee = readFee(330)

  let off = 346
  const skipFutureFee = () => {
    if (off >= bytes.length) throw new Error('StakePool futureFee out of bounds')
    const tag = bytes[off++]
    if (tag !== 0) off += 16
  }
  const readOptPubkeyFlag = (): boolean => {
    if (off >= bytes.length) throw new Error('StakePool optPubkey out of bounds')
    const tag = bytes[off++]
    if (tag !== 0) {
      off += 32
      return true
    }
    return false
  }
  skipFutureFee() // next_epoch_fee
  readOptPubkeyFlag() // preferred_deposit_validator
  readOptPubkeyFlag() // preferred_withdraw_validator
  off += 16 // stake_deposit_fee
  off += 16 // stake_withdrawal_fee
  skipFutureFee() // next_stake_withdrawal_fee
  off += 1 // stake_referral_fee
  readOptPubkeyFlag() // sol_deposit_authority
  const solDepositFee = readFee(off)
  off += 16
  off += 1 // sol_referral_fee
  const solWithdrawAuthoritySet = readOptPubkeyFlag()
  const solWithdrawalFee = readFee(off)

  const navSolPerToken =
    poolTokenSupply > 0n ? Number(totalLamports) / Number(poolTokenSupply) : null

  return {
    manager: pubkeyAt(bytes, 1),
    staker: pubkeyAt(bytes, 33),
    validatorList: pubkeyAt(bytes, 98),
    reserveStake: pubkeyAt(bytes, 130),
    poolMint: pubkeyAt(bytes, 162),
    managerFeeAccount: pubkeyAt(bytes, 194),
    totalLamports,
    poolTokenSupply,
    lastUpdateEpoch,
    epochFee,
    solDepositFee,
    solWithdrawalFee,
    solWithdrawAuthoritySet,
    navSolPerToken,
  }
}

export interface ParsedMintInfo {
  supply: bigint
  decimals: number
  mintAuthority: string | null
  freezeAuthority: string | null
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

export function parseToken2022MintBytes(bytes: Uint8Array, currentEpoch: number): ParsedMintInfo {
  if (bytes.length < 82) {
    throw new Error(`Mint account too short (${bytes.length} B)`)
  }
  const v = viewOf(bytes)
  const mintAuthOpt = v.getUint32(0, true)
  const mintAuthority = mintAuthOpt === 1 ? pubkeyAt(bytes, 4) : null
  const supply = v.getBigUint64(36, true)
  const decimals = bytes[44]!
  const freezeAuthOpt = v.getUint32(46, true)
  const freezeAuthority = freezeAuthOpt === 1 ? pubkeyAt(bytes, 50) : null

  let transferFeeConfigAuthority: string | null = null
  let withdrawWithheldAuthority: string | null = null
  let withheldInMint = 0n
  let olderEpoch = 0n
  let olderBps = 0
  let olderMaxFee = 0n
  let newerEpoch = 0n
  let newerBps = 0
  let newerMaxFee = 0n

  if (bytes.length > 165 && bytes[165] === 1) {
    let off = 166
    while (off + 4 <= bytes.length) {
      const extType = v.getUint16(off, true)
      const extLen = v.getUint16(off + 2, true)
      if (extType === 0) break
      if (extType === 1) {
        const base = off + 4
        if (extLen < 108 || base + 108 > bytes.length) {
          throw new Error('Malformed TransferFeeConfig TLV')
        }
        transferFeeConfigAuthority = optNonZeroPubkeyAt(bytes, base)
        withdrawWithheldAuthority = optNonZeroPubkeyAt(bytes, base + 32)
        withheldInMint = v.getBigUint64(base + 64, true)
        olderEpoch = v.getBigUint64(base + 72, true)
        olderMaxFee = v.getBigUint64(base + 80, true)
        olderBps = v.getUint16(base + 88, true)
        newerEpoch = v.getBigUint64(base + 90, true)
        newerMaxFee = v.getBigUint64(base + 98, true)
        newerBps = v.getUint16(base + 106, true)
        break
      }
      off += 4 + extLen
    }
  }

  const activeBps = BigInt(currentEpoch) >= newerEpoch ? newerBps : olderBps

  return {
    supply,
    decimals,
    mintAuthority,
    freezeAuthority,
    transferFeeConfigAuthority,
    withdrawWithheldAuthority,
    withheldInMint,
    olderEpoch,
    olderBps,
    olderMaxFee,
    newerEpoch,
    newerBps,
    newerMaxFee,
    activeBps,
  }
}

export function parseReserveWithdrawable(
  bytes: Uint8Array,
  lamports: bigint,
  currentRentLamports: bigint,
): { rentFloor: bigint; withdrawableLamports: bigint } {
  if (bytes.length !== STAKE_ACCOUNT_SIZE) {
    throw new Error(`Unexpected reserve stake size (${bytes.length} B)`)
  }
  const v = viewOf(bytes)
  if (v.getUint32(0, true) !== 1) {
    throw new Error('Reserve stake account not in Initialized state')
  }
  const recordedRent = v.getBigUint64(4, true)
  const rentFloor = recordedRent > currentRentLamports ? recordedRent : currentRentLamports
  const withdrawableLamports = lamports > rentFloor ? lamports - rentFloor : 0n
  return { rentFloor, withdrawableLamports }
}

export interface LiveTelemetrySnapshot {
  status: 'live' | 'offline'
  source: 'mainnet-v1-readonly'
  rpcUrl: string
  fetchedAtMs: number
  slot: number | null
  epoch: number | null
  stakePool: ParsedStakePool | null
  mint: ParsedMintInfo | null
  reserveGrossLamports: bigint | null
  reserveWithdrawableLamports: bigint | null
  reserveRentFloorLamports: bigint | null
  depositFeeBps: number | null
  withdrawalFeeBps: number | null
  epochFeeBps: number | null
  roundTripBreakEvenBps: number | null
  operatorVsOrganicSharePct: number | null
  error: string | null
}

export function offlineSnapshot(rpcUrl: string, error: string): LiveTelemetrySnapshot {
  return {
    status: 'offline',
    source: 'mainnet-v1-readonly',
    rpcUrl,
    fetchedAtMs: Date.now(),
    slot: null,
    epoch: null,
    stakePool: null,
    mint: null,
    reserveGrossLamports: null,
    reserveWithdrawableLamports: null,
    reserveRentFloorLamports: null,
    depositFeeBps: null,
    withdrawalFeeBps: null,
    epochFeeBps: null,
    roundTripBreakEvenBps: null,
    operatorVsOrganicSharePct: null,
    error,
  }
}

interface RpcAccountResult {
  lamports: number
  owner: string
  data: [string, string]
}

async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[], signal?: AbortSignal): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal,
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`)
  const json = (await res.json()) as { result?: T; error?: { message?: string } }
  if (json.error) throw new Error(json.error.message ?? 'RPC error')
  if (json.result === undefined) throw new Error('RPC missing result')
  return json.result
}

export async function fetchLiveTelemetry(rpcUrl: string, timeoutMs = 8_000): Promise<LiveTelemetrySnapshot> {
  const ctl = new AbortController()
  const timer = globalThis.setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const [epochInfo, accountsRes, minRent] = await Promise.all([
      rpcCall<{ epoch: number; absoluteSlot: number }>(rpcUrl, 'getEpochInfo', [{ commitment: 'confirmed' }], ctl.signal),
      rpcCall<{ context: { slot: number }; value: Array<RpcAccountResult | null> }>(
        rpcUrl,
        'getMultipleAccounts',
        [
          [MAINNET_V1.stakePool, MAINNET_V1.toroMint, MAINNET_V1.reserveStake],
          { encoding: 'base64', commitment: 'confirmed' },
        ],
        ctl.signal,
      ),
      rpcCall<number>(rpcUrl, 'getMinimumBalanceForRentExemption', [STAKE_ACCOUNT_SIZE], ctl.signal).catch(
        () => FALLBACK_STAKE_RENT_LAMPORTS,
      ),
    ])

    const [poolAcc, mintAcc, resAcc] = accountsRes.value
    if (!poolAcc || poolAcc.owner !== MAINNET_V1.stakePoolProgram) {
      throw new Error('StakePool account missing or unexpected owner')
    }
    if (!mintAcc || mintAcc.owner !== MAINNET_V1.token2022Program) {
      throw new Error('Mint account missing or not Token-2022')
    }
    if (!resAcc || resAcc.owner !== MAINNET_V1.stakeProgram) {
      throw new Error('ReserveStake account missing or unexpected owner')
    }

    const stakePool = parseStakePoolBytes(decodeBase64(poolAcc.data[0]))
    const mint = parseToken2022MintBytes(decodeBase64(mintAcc.data[0]), epochInfo.epoch)
    const reserveGrossLamports = BigInt(resAcc.lamports)
    const { rentFloor, withdrawableLamports } = parseReserveWithdrawable(
      decodeBase64(resAcc.data[0]),
      reserveGrossLamports,
      BigInt(minRent),
    )

    const depositFeeBps = feeFractionToBps(stakePool.solDepositFee)
    const withdrawalFeeBps = feeFractionToBps(stakePool.solWithdrawalFee)
    const epochFeeBps = feeFractionToBps(stakePool.epochFee)
    // Conservative direct round-trip break-even: deposit fee + instant withdraw fee + active T22 transfer fee.
    // Separate DEX swaps may incur additional pool fees and two transfer tolls.
    const roundTripBreakEvenBps = depositFeeBps + withdrawalFeeBps + mint.activeBps

    return {
      status: 'live',
      source: 'mainnet-v1-readonly',
      rpcUrl,
      fetchedAtMs: Date.now(),
      slot: accountsRes.context.slot ?? epochInfo.absoluteSlot,
      epoch: epochInfo.epoch,
      stakePool,
      mint,
      reserveGrossLamports,
      reserveWithdrawableLamports: withdrawableLamports,
      reserveRentFloorLamports: rentFloor,
      depositFeeBps,
      withdrawalFeeBps,
      epochFeeBps,
      roundTripBreakEvenBps,
      operatorVsOrganicSharePct: null,
      error: null,
    }
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'RPC timed out'
          : err.message
        : 'RPC unreachable'
    return offlineSnapshot(rpcUrl, msg)
  } finally {
    globalThis.clearTimeout(timer)
  }
}

export async function fetchLiveTelemetryWithFallback(
  rpcUrls: readonly string[],
  timeoutMs = 8_000,
): Promise<LiveTelemetrySnapshot> {
  const candidates = rpcUrls.filter((u) => typeof u === 'string' && u.length > 0)
  if (candidates.length === 0) {
    return offlineSnapshot('none', 'no RPC URL configured')
  }
  const errors: string[] = []
  for (const url of candidates) {
    const snap = await fetchLiveTelemetry(url, timeoutMs)
    if (snap.status === 'live') return snap
    errors.push(`${new URL(url).host}: ${snap.error ?? 'offline'}`)
  }
  return offlineSnapshot(candidates[0]!, errors.join(' | '))
}
