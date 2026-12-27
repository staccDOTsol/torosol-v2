#!/usr/bin/env bun
/**
 * longtail_gate.ts: Stage 2 multifamily longtail wrapper gate and venue router.
 * Implements exact cascades.md rational math using BigInt fractions so boundary checks
 * (G(v) > threshold) suffer zero floating-point rounding drift.
 *
 * Gross burn yield on pool capital is NOT consolidated net profit. Backing funding,
 * external price gains/losses, LVR, outside arbitrage extraction, fixed gas costs,
 * and the full shock/return cycle must enter the net ledger.
 */

import {
  METEORA_DAMM_V2_PROGRAM_ID,
  ORCA_WHIRLPOOL_PROGRAM_ID,
} from './chain.ts'

export interface Rational {
  num: bigint
  den: bigint // always > 0
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a
  let y = b < 0n ? -b : b
  while (y !== 0n) {
    const t = x % y
    x = y
    y = t
  }
  return x === 0n ? 1n : x
}

export function rat(num: bigint, den = 1n): Rational {
  if (den === 0n) throw new Error('Rational denominator cannot be zero')
  if (num === 0n) return { num: 0n, den: 1n }
  const sign = den < 0n ? -1n : 1n
  const g = gcdBigInt(num, den)
  return { num: (num * sign) / g, den: (den * sign) / g }
}

export function parseRational(input: string | number): Rational {
  const s = String(input).trim()
  if (!s) throw new Error('Empty rational input')
  if (s.includes('/')) {
    const parts = s.split('/')
    if (parts.length !== 2) throw new Error(`Invalid fraction: ${s}`)
    return rat(BigInt(parts[0].trim()), BigInt(parts[1].trim()))
  }
  const sci = s.match(/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/)
  if (!sci) throw new Error(`Invalid decimal number: ${s}`)
  const sign = sci[1] === '-' ? -1n : 1n
  const intPart = sci[2]
  const fracPart = sci[3] ?? ''
  const exp = sci[4] ? Number(sci[4]) : 0
  const digits = BigInt(intPart + fracPart)
  const netExp = exp - fracPart.length
  if (netExp >= 0) {
    return rat(sign * digits * 10n ** BigInt(netExp), 1n)
  }
  return rat(sign * digits, 10n ** BigInt(-netExp))
}

export function ratAdd(a: Rational, b: Rational): Rational {
  return rat(a.num * b.den + b.num * a.den, a.den * b.den)
}

export function ratSub(a: Rational, b: Rational): Rational {
  return rat(a.num * b.den - b.num * a.den, a.den * b.den)
}

export function ratMul(a: Rational, b: Rational): Rational {
  return rat(a.num * b.num, a.den * b.den)
}

export function ratDiv(a: Rational, b: Rational): Rational {
  if (b.num === 0n) throw new Error('Division by zero rational')
  return rat(a.num * b.den, a.den * b.num)
}

export function ratAbs(a: Rational): Rational {
  return a.num < 0n ? { num: -a.num, den: a.den } : a
}

export function ratCmp(a: Rational, b: Rational): -1 | 0 | 1 {
  const lhs = a.num * b.den
  const rhs = b.num * a.den
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0
}

export function ratToNumber(a: Rational): number {
  return Number(a.num) / Number(a.den)
}

export function ratToFixed(a: Rational, decimals = 6): string {
  const neg = a.num < 0n
  const absNum = neg ? -a.num : a.num
  const scale = 10n ** BigInt(decimals)
  const scaled = (absNum * scale + a.den / 2n) / a.den
  const whole = scaled / scale
  const frac = (scaled % scale).toString().padStart(decimals, '0')
  return `${neg ? '-' : ''}${whole.toString()}${decimals > 0 ? '.' + frac : ''}`
}

export function sumPairwiseShocks(shocks: Rational[]): Rational {
  let s = rat(0n)
  for (let a = 0; a < shocks.length; a++) {
    for (let b = a + 1; b < shocks.length; b++) {
      s = ratAdd(s, ratAbs(ratSub(shocks[a], shocks[b])))
    }
  }
  return s
}

export interface EqualFamilyCascadeResult {
  M: number
  n: number
  m: number
  P: bigint
  S_M: Rational
  mu_M: Rational
  K_pool: Rational
  V: Rational
  T: Rational
  B_leading: Rational
  Y_M: Rational
  yieldPerFkappaMu: Rational
  asymptoticLimitY: Rational
  netLedgerCaveat: string
  asymptoticCaveat: string
}

export const NET_LEDGER_CAVEAT =
  'Gross burn yield on pool capital is not consolidated net profit. Backing funding, external price gains/losses, LVR, outside arb extraction, nonexempt redemption/router hops, fixed gas costs, and the full shock/return cycle must enter the net ledger.'

export const ASYMPTOTIC_CAVEAT =
  'B = f * T + O(f^2) is a leading-order asymptotic expansion (not a numerical error bound at f=1e-6 or proof that arbers choose the restored-support schedule).'

/**
 * Equal-family complete-graph cascade calculator from cascades.md:
 *   m = n + 1
 *   P = M*m*(M*m - 1)/2
 *   D = kappa * L
 *   V = (5*m^2 - 4) * D * S_M
 *   T = 4*n*(n + 1) * D * S_M
 *   B = f * T + O(f^2)
 *   Y_M = B / (L*P) = 4*f*kappa*n*mu_M*(M - 1) / (M*(n + 1) - 1)
 */
export function computeEqualFamilyCascade(params: {
  shocks: Rational[]
  wrappersPerFamily: number
  capitalPerPool: Rational
  kappa: Rational
  feeRate: Rational
}): EqualFamilyCascadeResult {
  const M = params.shocks.length
  const n = params.wrappersPerFamily
  if (!Number.isInteger(M) || M < 2) throw new Error(`M must be an integer >= 2, got ${M}`)
  if (!Number.isInteger(n) || n < 0) throw new Error(`n must be an integer >= 0, got ${n}`)

  const m = n + 1
  const Mb = BigInt(M)
  const nb = BigInt(n)
  const mb = BigInt(m)
  const P = (Mb * mb * (Mb * mb - 1n)) / 2n
  const S_M = sumPairwiseShocks(params.shocks)
  const mu_M = ratDiv(ratMul(rat(2n), S_M), rat(Mb * (Mb - 1n)))
  const D = ratMul(params.kappa, params.capitalPerPool)
  const K_pool = ratMul(params.capitalPerPool, rat(P))
  const V = ratMul(ratMul(rat(5n * mb * mb - 4n), D), S_M)
  const T = ratMul(ratMul(rat(4n * nb * (nb + 1n)), D), S_M)
  const B_leading = ratMul(params.feeRate, T)
  const Y_M = ratDiv(B_leading, K_pool)
  const yieldPerFkappaMu = rat(4n * nb * (Mb - 1n), Mb * (nb + 1n) - 1n)
  const asymptoticLimitY = ratDiv(
    ratMul(rat(4n * nb), ratMul(params.feeRate, ratMul(params.kappa, mu_M))),
    rat(nb + 1n),
  )

  return {
    M,
    n,
    m,
    P,
    S_M,
    mu_M,
    K_pool,
    V,
    T,
    B_leading,
    Y_M,
    yieldPerFkappaMu,
    asymptoticLimitY,
    netLedgerCaveat: NET_LEDGER_CAVEAT,
    asymptoticCaveat: ASYMPTOTIC_CAVEAT,
  }
}

export interface UnequalFamilyInput {
  label?: string
  m: number // total assets in family a (1 original + n_a wrappers)
  u: Rational // external log-price shock u_a
}

export interface UnequalFamilyCascadeResult {
  M: number
  N: bigint
  P: bigint
  S_M: Rational
  K_pool: Rational
  V: Rational
  T: Rational
  B_leading: Rational
  Y: Rational
  netLedgerCaveat: string
  asymptoticCaveat: string
}

/**
 * Unequal-family cascade calculator from cascades.md Section 5:
 *   N = sum_a m_a
 *   P = N*(N - 1)/2
 *   V = D * sum_{a<b} (5*m_a*m_b - 4) * |u_a - u_b|
 *   T = D * sum_{a<b} (4*m_a*m_b - 2*m_a - 2*m_b) * |u_a - u_b|
 */
export function computeUnequalFamilyCascade(params: {
  families: UnequalFamilyInput[]
  capitalPerPool: Rational
  kappa: Rational
  feeRate: Rational
}): UnequalFamilyCascadeResult {
  const M = params.families.length
  if (M < 2) throw new Error(`Need at least 2 families, got ${M}`)
  let N = 0n
  for (const f of params.families) {
    if (!Number.isInteger(f.m) || f.m < 1) {
      throw new Error(`Family size m must be integer >= 1, got ${f.m}`)
    }
    N += BigInt(f.m)
  }
  const P = (N * (N - 1n)) / 2n
  const D = ratMul(params.kappa, params.capitalPerPool)
  const K_pool = ratMul(params.capitalPerPool, rat(P))

  let S_M = rat(0n)
  let vCoefSum = rat(0n)
  let tCoefSum = rat(0n)

  for (let a = 0; a < M; a++) {
    for (let b = a + 1; b < M; b++) {
      const ma = BigInt(params.families[a].m)
      const mb = BigInt(params.families[b].m)
      const gap = ratAbs(ratSub(params.families[a].u, params.families[b].u))
      S_M = ratAdd(S_M, gap)
      vCoefSum = ratAdd(vCoefSum, ratMul(rat(5n * ma * mb - 4n), gap))
      tCoefSum = ratAdd(tCoefSum, ratMul(rat(4n * ma * mb - 2n * ma - 2n * mb), gap))
    }
  }

  const V = ratMul(D, vCoefSum)
  const T = ratMul(D, tCoefSum)
  const B_leading = ratMul(params.feeRate, T)
  const Y = ratDiv(B_leading, K_pool)

  return {
    M,
    N,
    P,
    S_M,
    K_pool,
    V,
    T,
    B_leading,
    Y,
    netLedgerCaveat: NET_LEDGER_CAVEAT,
    asymptoticCaveat: ASYMPTOTIC_CAVEAT,
  }
}

export interface LiteralAdditionGateResult {
  pass: boolean
  M: number
  n: number
  m: number
  candidateShockV: Rational
  S_M: Rational
  G_v: Rational
  threshold: Rational
  margin: Rational
  oldPools: bigint
  newPools: bigint
  deltaPools: bigint
  medianShockApprox: number
  warning: string | null
  rentBudget: MeshRentBudget | null
  netLedgerCaveat: string
}

export interface MeshRentBudget {
  totalAssets: bigint
  totalPools: bigint
  estPoolAndTickRentSol: number
  estTotalRentSol: number
  note: string
}

/**
 * Budget helper for Orca CLMM complete-graph pool expansion (quadratic P = N(N-1)/2).
 * Default per-pool estimate (pool account + 3 dynamic tick arrays + position NFT) is ~0.015 SOL
 * and must be re-quoted live via getMinimumBalanceForRentExemption before any broadcast.
 */
export function computeMeshRentBudget(
  totalAssets: bigint,
  estRentSolPerPool = 0.015,
): MeshRentBudget {
  const totalPools = (totalAssets * (totalAssets - 1n)) / 2n
  const estTotalRentSol = Number(totalPools) * estRentSolPerPool
  return {
    totalAssets,
    totalPools,
    estPoolAndTickRentSol: estRentSolPerPool,
    estTotalRentSol: Number(estTotalRentSol.toFixed(4)),
    note: 'Estimate only (excludes LP seed capital). Re-quote live rent exemption on RPC prior to each Stage 2 family add.',
  }
}

/**
 * Exact literal-addition gate from cascades.md Section 4:
 *   G(v) = sum_{a=1..M} |v - u_a|
 *   PASS iff G(v) > S_M * (2*m*M + m - 1) / (M * (m*M - 1))
 */
export function evaluateLiteralAdditionGate(params: {
  shocks: Rational[]
  wrappersPerFamily: number
  candidateShockV: Rational
  estRentSolPerPool?: number
}): LiteralAdditionGateResult {
  const M = params.shocks.length
  const n = params.wrappersPerFamily
  if (!Number.isInteger(M) || M < 2) throw new Error(`M must be an integer >= 2, got ${M}`)
  if (!Number.isInteger(n) || n < 0) throw new Error(`n must be an integer >= 0, got ${n}`)

  const m = n + 1
  const Mb = BigInt(M)
  const mb = BigInt(m)
  const S_M = sumPairwiseShocks(params.shocks)

  let G_v = rat(0n)
  for (const u of params.shocks) {
    G_v = ratAdd(G_v, ratAbs(ratSub(params.candidateShockV, u)))
  }

  const multiplier = rat(2n * mb * Mb + mb - 1n, Mb * (mb * Mb - 1n))
  const threshold = ratMul(S_M, multiplier)
  const margin = ratSub(G_v, threshold)
  const pass = ratCmp(G_v, threshold) > 0

  const oldPools = (Mb * mb * (Mb * mb - 1n)) / 2n
  const nextM = Mb + 1n
  const newPools = (nextM * mb * (nextM * mb - 1n)) / 2n
  const deltaPools = newPools - oldPools

  const sorted = params.shocks.map(ratToNumber).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const medianShockApprox = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2

  const warning = pass
    ? null
    : `Candidate shock v=${ratToFixed(params.candidateShockV, 4)} sits too close to existing shocks (median ~${medianShockApprox.toFixed(4)}) and dilutes leading gross burn yield.`

  return {
    pass,
    M,
    n,
    m,
    candidateShockV: params.candidateShockV,
    S_M,
    G_v,
    threshold,
    margin,
    oldPools,
    newPools,
    deltaPools,
    medianShockApprox,
    warning,
    rentBudget: computeMeshRentBudget(nextM * mb, params.estRentSolPerPool ?? 0.015),
    netLedgerCaveat: NET_LEDGER_CAVEAT,
  }
}

export interface FixedMeanVsSpreadComparison {
  M: number
  n: number
  fixedMean: {
    widthW_M: Rational
    Y_M_over_fKappaMu: Rational
    Y_Mplus1_over_fKappaMu: Rational
    delta_over_fKappaMu: Rational
    limit_over_fKappaMu: Rational
    direction: 'INCREASING'
  }
  fixedSpread: {
    S_M_over_eps: Rational
    Y_M_over_fKappaEps: Rational
    Y_Mplus1_over_fKappaEps: Rational
    delta_over_fKappaEps: Rational
    direction: 'DECREASING'
  }
  netLedgerCaveat: string
}

/**
 * Side-by-side cascades.md Section 3 vs Section 4 comparison:
 *   Fixed mean mu:     Y_M/(f*kappa*mu)  = 4*n*(M-1)/(M*(n+1)-1)   [strictly increasing -> 4*n/(n+1)]
 *   Fixed spread eps:  Y_M/(f*kappa*eps) = 4*n*(M+1)/(3*(M*(n+1)-1)) [strictly decreasing]
 */
export function compareFixedMeanVsSpread(M: number, n: number): FixedMeanVsSpreadComparison {
  if (!Number.isInteger(M) || M < 2) throw new Error(`M must be an integer >= 2, got ${M}`)
  if (!Number.isInteger(n) || n < 1) throw new Error(`n must be an integer >= 1, got ${n}`)

  const Mb = BigInt(M)
  const nb = BigInt(n)
  const M1 = Mb + 1n

  const yMeanM = rat(4n * nb * (Mb - 1n), Mb * (nb + 1n) - 1n)
  const yMeanM1 = rat(4n * nb * (M1 - 1n), M1 * (nb + 1n) - 1n)
  const deltaMean = ratSub(yMeanM1, yMeanM)
  const limitMean = rat(4n * nb, nb + 1n)
  const widthW_M = rat(3n * (Mb - 1n), Mb + 1n)

  const sOverEps = rat(Mb * (Mb + 1n), 6n)
  const ySpreadM = rat(4n * nb * (Mb + 1n), 3n * (Mb * (nb + 1n) - 1n))
  const ySpreadM1 = rat(4n * nb * (M1 + 1n), 3n * (M1 * (nb + 1n) - 1n))
  const deltaSpread = ratSub(ySpreadM1, ySpreadM)

  return {
    M,
    n,
    fixedMean: {
      widthW_M,
      Y_M_over_fKappaMu: yMeanM,
      Y_Mplus1_over_fKappaMu: yMeanM1,
      delta_over_fKappaMu: deltaMean,
      limit_over_fKappaMu: limitMean,
      direction: 'INCREASING',
    },
    fixedSpread: {
      S_M_over_eps: sOverEps,
      Y_M_over_fKappaEps: ySpreadM,
      Y_Mplus1_over_fKappaEps: ySpreadM1,
      delta_over_fKappaEps: deltaSpread,
      direction: 'DECREASING',
    },
    netLedgerCaveat: NET_LEDGER_CAVEAT,
  }
}

export type TokenStandard = 'classic_spl' | 'token_2022'
export type VenueId = 'orca-clmm' | 'lean-amm-v2' | 'meteora-damm-v2' | 'raydium-cpmm'

export interface VenueCompatibility {
  venue: VenueId
  programId: string | null
  t22Supported: boolean
  classicSplSupported: boolean
  launchFeeBps: number
  supportsTransferFee: boolean
  supportsTransferHook: boolean
  recommendedForCoreT22Lst: boolean
  notes: string
}

export const VENUE_MATRIX: Record<VenueId, VenueCompatibility> = {
  'orca-clmm': {
    venue: 'orca-clmm',
    programId: ORCA_WHIRLPOOL_PROGRAM_ID,
    t22Supported: true,
    classicSplSupported: true,
    launchFeeBps: 0,
    supportsTransferFee: true,
    supportsTransferHook: false,
    recommendedForCoreT22Lst: true,
    notes: 'Direct CLMM seed, 0 bps launch fee, supports T22 TransferFeeConfig + MetadataPointer.',
  },
  'lean-amm-v2': {
    venue: 'lean-amm-v2',
    programId: null,
    t22Supported: true,
    classicSplSupported: true,
    launchFeeBps: 500,
    supportsTransferFee: true,
    supportsTransferHook: false,
    recommendedForCoreT22Lst: false,
    notes: 'Accepts T22 raises on Lean Fair Launch; carries disclosed 5% (500 bps) launch fee on accepted contributions.',
  },
  'meteora-damm-v2': {
    venue: 'meteora-damm-v2',
    programId: METEORA_DAMM_V2_PROGRAM_ID,
    t22Supported: true,
    classicSplSupported: true,
    launchFeeBps: 0,
    supportsTransferFee: true,
    supportsTransferHook: false,
    recommendedForCoreT22Lst: false,
    notes: 'Direct damm-v2 natively supports T22 TransferFeeConfig permissionlessly (utils/token.rs:72-156,223-260; active TransferHook CPI gap noted); only Lean Client Fair Launch Quote.lean:25-28,450-453 restricts raise mints to classic SPL.',
  },
  'raydium-cpmm': {
    venue: 'raydium-cpmm',
    programId: 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C',
    t22Supported: true,
    classicSplSupported: true,
    launchFeeBps: 0,
    supportsTransferFee: true,
    supportsTransferHook: false,
    recommendedForCoreT22Lst: false,
    notes: 'Direct raydium-cp-swap natively supports T22 TransferFeeConfig permissionlessly (utils/token.rs:254-359); only Lean Client Fair Launch Quote.lean:25-28,450-453 restricts raise mints to classic SPL.',
  },
}

export interface VenueRouteResult {
  allowed: boolean
  requestedVenue: VenueId
  tokenStandard: TokenStandard
  recommendedVenue: VenueId
  fallbackVenues: VenueId[]
  reasons: string[]
}

export function routeVenueCompatibility(params: {
  tokenStandard: TokenStandard
  requestedVenue?: VenueId
  hasTransferFee?: boolean
  hasTransferHook?: boolean
  avoidLaunchFee?: boolean
  isLeanFairLaunchRaise?: boolean
}): VenueRouteResult {
  const reasons: string[] = []
  const req = params.requestedVenue ?? 'orca-clmm'
  const spec = VENUE_MATRIX[req]
  const launchFeeApplies = params.isLeanFairLaunchRaise ? Math.max(spec.launchFeeBps, 500) : spec.launchFeeBps
  let allowed = true

  if (params.isLeanFairLaunchRaise && params.tokenStandard === 'token_2022' && (req === 'raydium-cpmm' || req === 'meteora-damm-v2')) {
    allowed = false
    reasons.push(
      `Lean Client Fair Launch Quote.lean:25-28,450-453 hardcodes native=false on ${req} raise mints (direct ${req} pools support native Token-2022 TransferFeeConfig permissionlessly).`,
    )
  } else if (params.tokenStandard === 'token_2022' && !spec.t22Supported) {
    allowed = false
    reasons.push(`${req} accepts classic SPL mints only and rejects Token-2022 mints.`)
  }
  if (params.hasTransferFee && !spec.supportsTransferFee) {
    allowed = false
    reasons.push(`${req} does not support Token-2022 TransferFeeConfig.`)
  }
  if (params.hasTransferHook && !spec.supportsTransferHook) {
    allowed = false
    reasons.push(`${req} is blocked when non-nil TransferHook extension is attached.`)
  }
  if (params.avoidLaunchFee && launchFeeApplies > 0) {
    reasons.push(`${req} applies a disclosed ${launchFeeApplies} bps launch fee; direct orca-clmm, raydium-cpmm, and meteora-damm-v2 pool seeds charge 0 bps.`)
  }

  const eligible = (Object.values(VENUE_MATRIX) as VenueCompatibility[])
    .filter((v) => {
      if (params.isLeanFairLaunchRaise && params.tokenStandard === 'token_2022' && (v.venue === 'raydium-cpmm' || v.venue === 'meteora-damm-v2')) {
        return false
      }
      if (params.tokenStandard === 'token_2022' && !v.t22Supported) return false
      if (params.hasTransferFee && !v.supportsTransferFee) return false
      if (params.hasTransferHook && !v.supportsTransferHook) return false
      return true
    })
    .sort((a, b) => {
      if (a.launchFeeBps !== b.launchFeeBps) return a.launchFeeBps - b.launchFeeBps
      return a.recommendedForCoreT22Lst === b.recommendedForCoreT22Lst ? 0 : a.recommendedForCoreT22Lst ? -1 : 1
    })

  const recommendedVenue: VenueId = eligible[0]?.venue ?? 'orca-clmm'
  const fallbackVenues = eligible.map((v) => v.venue).filter((v) => v !== recommendedVenue)

  if (allowed && reasons.length === 0) {
    reasons.push(`${req} is compatible with ${params.tokenStandard} (${launchFeeApplies} bps launch fee).`)
  }

  return {
    allowed,
    requestedVenue: req,
    tokenStandard: params.tokenStandard,
    recommendedVenue,
    fallbackVenues,
    reasons,
  }
}

function parseArg(argv: string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag)
  return idx >= 0 ? argv[idx + 1] : undefined
}

function runCli(argv: string[]): void {
  const cmd = argv[0] ?? 'help'

  if (cmd === 'gate') {
    const shocksRaw = parseArg(argv, '--shocks')
    const nRaw = parseArg(argv, '--wrappers') ?? '2'
    const vRaw = parseArg(argv, '--candidate')
    if (!shocksRaw || !vRaw) {
      throw new Error('Usage: longtail_gate.ts gate --shocks 0,0.1,0.2 --wrappers 2 --candidate 0.35')
    }
    const shocks = shocksRaw.split(',').map(parseRational)
    const res = evaluateLiteralAdditionGate({
      shocks,
      wrappersPerFamily: Number(nRaw),
      candidateShockV: parseRational(vRaw),
    })
    console.log(
      JSON.stringify(
        {
          verdict: res.pass ? 'PASS' : 'FAIL',
          M: res.M,
          n: res.n,
          m: res.m,
          G_v: ratToFixed(res.G_v, 6),
          threshold: ratToFixed(res.threshold, 6),
          margin: ratToFixed(res.margin, 6),
          deltaPools: res.deltaPools.toString(),
          newTotalPools: res.newPools.toString(),
          rentBudget: res.rentBudget ? { ...res.rentBudget, totalAssets: res.rentBudget.totalAssets.toString(), totalPools: res.rentBudget.totalPools.toString() } : null,
          warning: res.warning,
          netLedgerCaveat: res.netLedgerCaveat,
        },
        null,
        2,
      ),
    )
    if (!res.pass) process.exitCode = 1
    return
  }

  if (cmd === 'unequal') {
    const famRaw = parseArg(argv, '--families')
    const L = parseRational(parseArg(argv, '--capital') ?? '1')
    const kappa = parseRational(parseArg(argv, '--kappa') ?? '1')
    const f = parseRational(parseArg(argv, '--fee') ?? '0.000001')
    if (!famRaw) {
      throw new Error('Usage: longtail_gate.ts unequal --families "3:0,2:0.1,4:0.25" [--capital 1 --kappa 1 --fee 1e-6]')
    }
    const families: UnequalFamilyInput[] = famRaw.split(',').map((item, i) => {
      const [mStr, uStr] = item.split(':')
      if (!mStr || !uStr) throw new Error(`Invalid family spec "${item}", expected m:u`)
      return { label: `F${i + 1}`, m: Number(mStr), u: parseRational(uStr) }
    })
    const res = computeUnequalFamilyCascade({ families, capitalPerPool: L, kappa, feeRate: f })
    console.log(
      JSON.stringify(
        {
          M: res.M,
          N: res.N.toString(),
          P: res.P.toString(),
          S_M: ratToFixed(res.S_M, 6),
          K_pool: ratToFixed(res.K_pool, 6),
          V: ratToFixed(res.V, 6),
          T: ratToFixed(res.T, 6),
          B_leading: ratToFixed(res.B_leading, 9),
          Y: ratToFixed(res.Y, 9),
          netLedgerCaveat: res.netLedgerCaveat,
          asymptoticCaveat: res.asymptoticCaveat,
        },
        null,
        2,
      ),
    )
    return
  }

  if (cmd === 'compare') {
    const M = Number(parseArg(argv, '--M') ?? '2')
    const n = Number(parseArg(argv, '--wrappers') ?? '2')
    const c = compareFixedMeanVsSpread(M, n)
    console.log(
      JSON.stringify(
        {
          M: c.M,
          n: c.n,
          fixedMean: {
            direction: c.fixedMean.direction,
            widthW_M: ratToFixed(c.fixedMean.widthW_M, 4),
            Y_M_over_fKappaMu: ratToFixed(c.fixedMean.Y_M_over_fKappaMu, 3),
            Y_Mplus1_over_fKappaMu: ratToFixed(c.fixedMean.Y_Mplus1_over_fKappaMu, 3),
            limit_over_fKappaMu: ratToFixed(c.fixedMean.limit_over_fKappaMu, 3),
          },
          fixedSpread: {
            direction: c.fixedSpread.direction,
            Y_M_over_fKappaEps: ratToFixed(c.fixedSpread.Y_M_over_fKappaEps, 3),
            Y_Mplus1_over_fKappaEps: ratToFixed(c.fixedSpread.Y_Mplus1_over_fKappaEps, 3),
          },
          netLedgerCaveat: c.netLedgerCaveat,
        },
        null,
        2,
      ),
    )
    return
  }

  if (cmd === 'route') {
    const standard = (parseArg(argv, '--standard') ?? 'token_2022') as TokenStandard
    const venue = parseArg(argv, '--venue') as VenueId | undefined
    const hasTransferFee = argv.includes('--transfer-fee')
    const hasTransferHook = argv.includes('--transfer-hook')
    const avoidLaunchFee = argv.includes('--avoid-launch-fee')
    const isLeanFairLaunchRaise = argv.includes('--lean-fair-launch-raise')
    const r = routeVenueCompatibility({
      tokenStandard: standard,
      requestedVenue: venue,
      hasTransferFee,
      hasTransferHook,
      avoidLaunchFee,
      isLeanFairLaunchRaise,
    })
    console.log(JSON.stringify(r, null, 2))
    if (!r.allowed) process.exitCode = 1
    return
  }

  console.log(`Usage: longtail_gate.ts <command> [options]
Commands:
  gate    --shocks <csv> --wrappers <n> --candidate <v>
  unequal --families <m:u,m:u,...> [--capital <L> --kappa <k> --fee <f>]
  compare --M <families> --wrappers <n>
  route   --standard token_2022|classic_spl [--venue orca-clmm|lean-amm-v2|meteora-damm-v2|raydium-cpmm] [--transfer-fee] [--transfer-hook] [--avoid-launch-fee] [--lean-fair-launch-raise]`)
}

const isMain = import.meta.url === `file://${process.argv[1]}`
if (isMain) {
  try {
    runCli(process.argv.slice(2))
  } catch (e) {
    console.error(`[longtail_gate] error: ${(e as Error).message}`)
    process.exit(2)
  }
}
