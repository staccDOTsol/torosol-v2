// Real Sanctum SP12tWFx DepositSol (ix 14) + WithdrawSol (ix 16) legacy Transaction builder.
// Serializes real wire-format Transaction bytes (zero @solana/web3.js bloat).
// Always runs simulateTransaction preflight before wallet signAndSendTransaction.

import {
  ATA_RENT_LAMPORTS,
  LAMPORTS_PER_SOL,
  MAINNET_V1,
  V2_TARGET,
} from './constants.ts'
import type { LiveTelemetrySnapshot } from './rpc.ts'
import {
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_STAKE_HISTORY_PUBKEY,
  StakeProgram,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from './sol.ts'

export type TradeDirection = 'mint' | 'redeem'

export const ATA_PROGRAM_ID = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')
export const TOKEN_2022_PROGRAM_ID = new PublicKey(MAINNET_V1.token2022Program)
export const STAKE_POOL_PROGRAM_ID = new PublicKey(MAINNET_V1.stakePoolProgram)

function u64LE(v: bigint): Uint8Array {
  const b = new Uint8Array(8)
  let x = v < 0n ? 0n : v
  for (let i = 0; i < 8; i++) {
    b[i] = Number(x & 0xffn)
    x >>= 8n
  }
  return b
}

export function deriveWithdrawAuthority(stakePool: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [stakePool.toBytes(), new TextEncoder().encode('withdraw')],
    STAKE_POOL_PROGRAM_ID,
  )[0]
}

export function deriveAssociatedTokenAddress2022(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBytes(), TOKEN_2022_PROGRAM_ID.toBytes(), mint.toBytes()],
    ATA_PROGRAM_ID,
  )[0]
}

export function ixCreateAtaIdempotent2022(funder: PublicKey, owner: PublicKey, mint: PublicKey): {
  ata: PublicKey
  ix: TransactionInstruction
} {
  const ata = deriveAssociatedTokenAddress2022(owner, mint)
  const ix = new TransactionInstruction({
    programId: ATA_PROGRAM_ID,
    keys: [
      { pubkey: funder, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Uint8Array.of(1), // CreateIdempotent
  })
  return { ata, ix }
}

export function buildStakePoolTxBytes(args: {
  direction: TradeDirection
  ownerAddress: string
  amountAtoms: bigint
  recentBlockhash: string
  managerFeeAccount?: string
}): { txBytes: Uint8Array; txBase64: string; userAta: string; withdrawAuth: string } {
  if (args.amountAtoms <= 0n) throw new Error('Amount must be positive')
  const owner = new PublicKey(args.ownerAddress)
  const stakePool = new PublicKey(MAINNET_V1.stakePool)
  const reserveStake = new PublicKey(MAINNET_V1.reserveStake)
  const poolMint = new PublicKey(MAINNET_V1.toroMint)
  const managerFeeAccount = new PublicKey(args.managerFeeAccount || 'DruV37zLUcsTdDmPzMWZSw2jXKBrogcTo9BYCc2TQgLj')
  const withdrawAuth = deriveWithdrawAuthority(stakePool)
  const { ata: userAta, ix: createAtaIx } = ixCreateAtaIdempotent2022(owner, owner, poolMint)

  const tx = new Transaction({
    feePayer: owner,
    recentBlockhash: args.recentBlockhash,
  })

  if (args.direction === 'mint') {
    const data = new Uint8Array(9)
    data[0] = 14 // StakePoolInstruction::DepositSol
    data.set(u64LE(args.amountAtoms), 1)
    tx.add(
      createAtaIx,
      new TransactionInstruction({
        programId: STAKE_POOL_PROGRAM_ID,
        keys: [
          { pubkey: stakePool, isSigner: false, isWritable: true },
          { pubkey: withdrawAuth, isSigner: false, isWritable: false },
          { pubkey: reserveStake, isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: true, isWritable: true },
          { pubkey: userAta, isSigner: false, isWritable: true },
          { pubkey: managerFeeAccount, isSigner: false, isWritable: true },
          { pubkey: userAta, isSigner: false, isWritable: true }, // referrer = user's own ATA
          { pubkey: poolMint, isSigner: false, isWritable: true },
          { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data,
      }),
    )
  } else {
    const data = new Uint8Array(9)
    data[0] = 16 // StakePoolInstruction::WithdrawSol
    data.set(u64LE(args.amountAtoms), 1)
    tx.add(
      new TransactionInstruction({
        programId: STAKE_POOL_PROGRAM_ID,
        keys: [
          { pubkey: stakePool, isSigner: false, isWritable: true },
          { pubkey: withdrawAuth, isSigner: false, isWritable: false },
          { pubkey: owner, isSigner: true, isWritable: false },
          { pubkey: userAta, isSigner: false, isWritable: true },
          { pubkey: reserveStake, isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: false, isWritable: true },
          { pubkey: managerFeeAccount, isSigner: false, isWritable: true },
          { pubkey: poolMint, isSigner: false, isWritable: true },
          { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: SYSVAR_STAKE_HISTORY_PUBKEY, isSigner: false, isWritable: false },
          { pubkey: StakeProgram.programId, isSigner: false, isWritable: false },
          { pubkey: TOKEN_2022_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data,
      }),
    )
  }

  const txBytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false })
  let bin = ''
  for (let i = 0; i < txBytes.length; i++) bin += String.fromCharCode(txBytes[i]!)
  return {
    txBytes,
    txBase64: globalThis.btoa(bin),
    userAta: userAta.toBase58(),
    withdrawAuth: withdrawAuth.toBase58(),
  }
}

export interface RouteQuoteSummary {
  direction: TradeDirection
  routeLabel: string
  destination: string
  instructionDiscriminator: number
  amountInAtoms: bigint
  estimatedGrossOutAtoms: bigint
  minOutAtoms: bigint
  depositFeeBps: number
  withdrawalFeeBps: number
  activeT22TollBps: number
  ataRentLamports: number
  slippageBps: number
  authorityTruth: string
  exceedsReserve: boolean
}

export function computeRouteSummary(args: {
  direction: TradeDirection
  amountInput: number
  slippageBps: number
  needsNewAta: boolean
  telemetry: LiveTelemetrySnapshot
}): RouteQuoteSummary {
  const safeAmount = Number.isFinite(args.amountInput) && args.amountInput > 0 ? args.amountInput : 0
  const inAtoms = BigInt(Math.round(safeAmount * LAMPORTS_PER_SOL))
  const nav = args.telemetry.stakePool?.navSolPerToken ?? 1
  const depositFeeBps = args.telemetry.depositFeeBps ?? V2_TARGET.depositFeeBps
  const withdrawalFeeBps = args.telemetry.withdrawalFeeBps ?? 22
  const activeT22TollBps = args.telemetry.mint?.activeBps ?? 0
  const slippageBps = Math.max(0, Math.min(500, Math.round(args.slippageBps)))

  let grossOutAtoms = 0n
  if (args.direction === 'mint') {
    const afterDep = (inAtoms * BigInt(10_000 - depositFeeBps)) / 10_000n
    grossOutAtoms = nav > 0 ? BigInt(Math.floor(Number(afterDep) / nav)) : 0n
  } else {
    const afterWd = (inAtoms * BigInt(10_000 - withdrawalFeeBps)) / 10_000n
    grossOutAtoms = BigInt(Math.floor(Number(afterWd) * nav))
  }
  const minOutAtoms = (grossOutAtoms * BigInt(10_000 - slippageBps)) / 10_000n
  const exceedsReserve =
    args.direction === 'redeem' &&
    args.telemetry.reserveWithdrawableLamports !== null &&
    grossOutAtoms > args.telemetry.reserveWithdrawableLamports

  const feeAuth = args.telemetry.mint?.transferFeeConfigAuthority
  const authorityTruth =
    args.telemetry.status === 'live' && feeAuth === MAINNET_V1.operatorEoa
      ? 'v1 pool: EOA 331n | v2 core 54LiNv: immutable (None)'
      : 'v2 core 54LiNv: immutable (None)'

  return {
    direction: args.direction,
    routeLabel:
      args.direction === 'mint'
        ? 'v1 StakePool DepositSol (SP12tWFx)'
        : 'v1 StakePool WithdrawSol (ReserveStake)',
    destination: args.direction === 'mint' ? MAINNET_V1.toroMint : MAINNET_V1.reserveStake,
    instructionDiscriminator: args.direction === 'mint' ? 14 : 16,
    amountInAtoms: inAtoms,
    estimatedGrossOutAtoms: grossOutAtoms,
    minOutAtoms,
    depositFeeBps,
    withdrawalFeeBps,
    activeT22TollBps,
    ataRentLamports: args.direction === 'mint' && args.needsNewAta ? ATA_RENT_LAMPORTS : 0,
    slippageBps,
    authorityTruth,
    exceedsReserve,
  }
}

export function clientRpcChain(): string[] {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('torosol.fun')) {
    return [`${window.location.origin}/api/rpc`, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']
  }
  return ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']
}

async function rpcPost<T>(urls: readonly string[], method: string, params: unknown[]): Promise<T> {
  let lastErr = 'RPC unreachable'
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        cache: 'no-store',
      })
      if (!res.ok) {
        lastErr = `RPC HTTP ${res.status}`
        continue
      }
      const json = (await res.json()) as { result?: T; error?: { message?: string } }
      if (json.error) {
        lastErr = json.error.message ?? 'RPC error'
        continue
      }
      if (json.result !== undefined) return json.result
    } catch (e) {
      lastErr = e instanceof Error ? e.message : 'RPC error'
    }
  }
  throw new Error(lastErr)
}

export async function fetchLatestBlockhash(urls: readonly string[]): Promise<string> {
  const res = await rpcPost<{ value: { blockhash: string } }>(urls, 'getLatestBlockhash', [
    { commitment: 'confirmed' },
  ])
  return res.value.blockhash
}

export async function simulateTxBase64(
  urls: readonly string[],
  txBase64: string,
): Promise<{ ok: boolean; unitsConsumed: number | null; error: string | null }> {
  const res = await rpcPost<{
    value: { err: unknown; unitsConsumed?: number; logs?: string[] }
  }>(urls, 'simulateTransaction', [
    txBase64,
    { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' },
  ])
  if (res.value.err !== null && res.value.err !== undefined) {
    const tail = res.value.logs?.slice(-2).join(' | ') || ''
    return {
      ok: false,
      unitsConsumed: res.value.unitsConsumed ?? null,
      error: `${JSON.stringify(res.value.err)}${tail ? ` (${tail})` : ''}`,
    }
  }
  return { ok: true, unitsConsumed: res.value.unitsConsumed ?? null, error: null }
}

export async function sendSignedTxBase64(urls: readonly string[], signedBase64: string): Promise<string> {
  return await rpcPost<string>(urls, 'sendTransaction', [
    signedBase64,
    { encoding: 'base64', preflightCommitment: 'confirmed', skipPreflight: false },
  ])
}
