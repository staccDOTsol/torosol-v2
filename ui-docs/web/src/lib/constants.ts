export const MAINNET_V1 = {
  label: 'v1 active pool (Gmd2K22W)',
  toroMint: 'Gmd2K22WVRjhMH7eFfAWNa2y782zKSgHcgd8Gd457Mzt',
  stakePool: '3X1zrKG6mkWPrbKNuBckNEwUKeQkEB3FEcbSAUdzzAfp',
  stakePoolProgram: 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY',
  withdrawAuth: 'yGRadR1WvSvozEPdJ318qvABDZ4nY1aAg1eovx6ia8k',
  reserveStake: 'FewUSFpSCUorumAgnUjTTSG1zaQXTnKwNQjFo2fSRhuS',
  managerFeeAccount: 'DruV37zLUcsTdDmPzMWZSw2jXKBrogcTo9BYCc2TQgLj',
  token2022Program: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  stakeProgram: 'Stake11111111111111111111111111111111111111',
  orcaSolPool: '3m5V1UfeYiFUiMRQxvdZQv6kktUcSCHzbMa4HsVSt2Up',
  orcaUsdcPool: '559rsvoXtSiwdXZJX6rYhvanz7frfrCb7V1HHSfEXAd3',
  operatorEoa: '331nEBz4i3XjyaUHVyHnpw9xBoW7D6P1qMPnUPd76Mth',
  legacyProtocol62sN: '62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP',
  historicalV1OperatorTollSharePct: 85.5,
} as const

export const V2_TARGET = {
  label: 'v2 mainnet (immutable)',
  programId: '54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC',
  programData: '7t9mpBDZzRxxXZaNLspx4GiV7CLz1evkghZuv6WF8iXz',
  deploySlot: 486_484_904,
  elfBytes: 239_568,
  isa: 'sbpfv3' as const,
  elfSha256: '9292607c62b39a2fc07fbe75d837bf4b68f1f9a4a799bec519b7ed114de10e2b',
  protocolConfig: 'uoojwu895TJZG9TM66ZULtMHzhGuQ5ni1HziRHZtQgb',
  orcaConfig: '5gBdTqeTTZQ6TfjZPbugptaJay5sWgy5d6ywNs8da775',
  orcaAuthPda: 'FaG3kgmDuFLGdkXbyckjRsPkiyGfxu93y2GCq8BqrbGH',
  sinkPda: 'E8CXZDXN9V9ReEty29fySTZdco2wckzpc6jUnXRc9Crm',
  freezeSig: 'Ue2j6jpU8Kgjtbyan2t4m4AVsVLzSZbSWB1wwA2Esgqf3jBQy7iWYLLR735jpkW8XMuZSnqkWUKv82aPXNA1efE',
  immutable: true as const,
  upgradeAuthorityStatus: 'immutable (None)' as const,
  depositFeeBps: 0,
  discretionaryEoaOverride: false,
  solWithdrawAuthority: null as string | null,
  feeConfigAuthorityMode: 'immutable-pda',
  withdrawWithheldAuthorityMode: 'immutable-pda',
  hardCeilingBps: 1000,
  orcaAdaptiveFeeMinBps: 0,
  orcaAdaptiveFeeMaxBps: 600,
  orcaProtocolFeeMinPct: 0,
  orcaProtocolFeeMaxPct: 25,
  auditsCount: 0,
  leanClientStatus: 'frozen / chain_match (uploading 6/6)' as const,
  leanClientUrl: 'https://leanclient.app/p/54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC/mainnet-beta',
  leanClientFirstProofUrl: 'https://leanclient.app/proofs/3f93878562ef593e884743a3c02a82795b7fd1fe2a9d8580846f59a87d9671aa',
  leanClientEnv: 'lean-4.36.0-kit-0.2.0',
  leanClientCostSol: 0,
  leanClientSigsPerClaim: 2,
  buildMatchStatus: 'verified-sha256' as const,
  rebaseDisclosedWebDepositFeePct: 5,
} as const

export const CLOSED_PROGRAMS_WARNING = [
  { id: 'toroWtvp7DNVwSBp3RiYf3g8yydrmRUgmmvfHkwBbqG', note: 'Closed 2026-12-07. Do not deposit or route.' },
  { id: '62c8kgj1MYxCsXqVkxBuTcdKZaBu5rwvkrH1uRpLAiHm', note: 'Closed 2026-12-08. Legacy launcher offline.' },
] as const

export const VENUE_COMPAT = [
  { venue: 'Orca CLMM', token2022: true, classicSpl: true, note: 'Primary Stage 0/2 venue (TransferFeeConfig OK)' },
  { venue: 'Raydium CPMM', token2022: true, classicSpl: true, note: 'Direct pool T22 OK (TransferFeeConfig)' },
  { venue: 'Meteora DAMM v2', token2022: true, classicSpl: true, note: 'Direct pool T22 OK (TransferFeeConfig; TransferHook CPI gap)' },
  { venue: 'Lean AMM v2', token2022: true, classicSpl: true, note: 'Accepts T22 raises (ExtendedQuote)' },
  { venue: 'Lean Fair Launch raise', token2022: false, classicSpl: true, note: 'Quote.lean native=false for CPMM/DAMM/DLMM raises' },
] as const

export const DEFAULT_RPC_FALLBACK_URLS = [
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
] as const
export const DEFAULT_RPC_URL = DEFAULT_RPC_FALLBACK_URLS[0]
export const LAMPORTS_PER_SOL = 1_000_000_000
export const ATA_RENT_LAMPORTS = 2_039_280
export const STAKE_ACCOUNT_SIZE = 200
export const FALLBACK_STAKE_RENT_LAMPORTS = 2_282_880
export const ORCA_POOL_RENT_EST_SOL = 0.025

export function shortKey(key: string | null | undefined, n = 4): string {
  if (!key) return 'None'
  if (key.length <= n * 2 + 3) return key
  return `${key.slice(0, n)}...${key.slice(-n)}`
}

export function fmtSol(lamports: bigint | number, decimals = 4): string {
  const n = typeof lamports === 'bigint' ? Number(lamports) / LAMPORTS_PER_SOL : lamports
  if (!Number.isFinite(n)) return 'unverified'
  return n.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function fmtBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return 'none'
  return `${bps} bps (${(bps / 100).toFixed(2)}%)`
}
