// Exact math from cascades.md (complete-graph multifamily Token-2022 transfer-burn cascade).
// First-order leading terms only (B = f*T + O(f^2)). Feasible schedule, not global arb optimality.

import { ORCA_POOL_RENT_EST_SOL } from './constants.ts'

export type ComparisonMode = 'fixed_mean' | 'fixed_spread'

export interface EqualCascadeResult {
  M: number
  n: number
  m: number
  P: number
  Kpool: number
  D: number
  S_M: number
  muM: number
  width: number
  shocks: number[]
  V: number
  T: number
  B: number
  /** Y_M = B / K_pool (decimal fraction, e.g. 0.0001 = 1 bp) */
  Y_M: number
  /** Normalized factor Y_M / (f * kappa * param) matching cascades.md tables */
  normYield: number
  nextStepDelta: number
  limitYield: number
  nextLimitFactor: number
  estimatedPoolRentSol: number
}

export function sumPairwiseGaps(shocks: number[]): number {
  let s = 0
  for (let i = 0; i < shocks.length; i++) {
    for (let j = i + 1; j < shocks.length; j++) {
      s += Math.abs(shocks[i]! - shocks[j]!)
    }
  }
  return s
}

export function evenlySpacedShocks(M: number, width: number): number[] {
  if (M <= 1) return [0]
  const out: number[] = []
  for (let i = 0; i < M; i++) {
    out.push(-width / 2 + (width * i) / (M - 1))
  }
  return out
}

export function computeEqualCascade(args: {
  M: number
  n: number
  L: number
  kappa: number
  f: number
  shockParam: number
  mode: ComparisonMode
}): EqualCascadeResult {
  const M = Math.max(2, Math.round(args.M))
  const n = Math.max(1, Math.round(args.n))
  const m = n + 1
  const L = Math.max(0, args.L)
  const kappa = Math.max(0, args.kappa)
  const f = Math.max(0, args.f)
  const param = Math.max(0, args.shockParam)

  const P = (M * m * (M * m - 1)) / 2
  const Kpool = L * P
  const D = kappa * L

  // Fixed mean mu => width w_M = 3*mu*(M-1)/(M+1) < 3*mu
  // Fixed spread eps => width = eps, S_M = eps*M*(M+1)/6
  const width =
    args.mode === 'fixed_mean'
      ? (3 * param * (M - 1)) / (M + 1)
      : param
  const shocks = evenlySpacedShocks(M, width)
  const S_M = sumPairwiseGaps(shocks)
  const muM = (2 * S_M) / (M * (M - 1))

  const V = (5 * m * m - 4) * D * S_M
  const T = 4 * n * (n + 1) * D * S_M
  const B = f * T
  const Y_M = Kpool > 0 ? B / Kpool : 0

  const denom = f * kappa * param
  const normYield = denom > 0 ? Y_M / denom : 0

  const nextStepDelta =
    args.mode === 'fixed_mean'
      ? (4 * f * kappa * n * n * param) / ((M * m - 1) * ((M + 1) * m - 1))
      : 4 * f * kappa * n * param * ((M + 2) / (3 * ((M + 1) * m - 1)) - (M + 1) / (3 * (M * m - 1)))

  const limitYield =
    args.mode === 'fixed_mean'
      ? (4 * f * kappa * n * param) / (n + 1)
      : (4 * f * kappa * n * param) / (3 * (n + 1))

  const nextLimitFactor =
    args.mode === 'fixed_mean'
      ? (4 * n) / (n + 1)
      : (4 * n) / (3 * (n + 1))

  return {
    M,
    n,
    m,
    P,
    Kpool,
    D,
    S_M,
    muM,
    width,
    shocks,
    V,
    T,
    B,
    Y_M,
    normYield,
    nextStepDelta,
    limitYield,
    nextLimitFactor,
    estimatedPoolRentSol: P * ORCA_POOL_RENT_EST_SOL,
  }
}

export interface LiteralAdditionResult {
  G_v: number
  threshold: number
  passes: boolean
  ratio: number
  deltaPools: number
  deltaCapital: number
  deltaRentSol: number
  yieldBefore: number
  yieldAfter: number
  yieldDelta: number
}

export function evalLiteralAddition(args: {
  shocks: number[]
  v: number
  n: number
  L: number
  kappa: number
  f: number
}): LiteralAdditionResult {
  const M = args.shocks.length
  const m = Math.max(1, Math.round(args.n)) + 1
  const S_M = sumPairwiseGaps(args.shocks)
  let G_v = 0
  for (let i = 0; i < M; i++) {
    G_v += Math.abs(args.v - args.shocks[i]!)
  }
  const threshold =
    M >= 2 ? (S_M * (2 * m * M + m - 1)) / (M * (m * M - 1)) : 0
  const passes = G_v > threshold
  const ratio = threshold > 0 ? G_v / threshold : 0

  const P_before = (M * m * (M * m - 1)) / 2
  const P_after = ((M + 1) * m * ((M + 1) * m - 1)) / 2
  const deltaPools = P_after - P_before
  const deltaCapital = deltaPools * args.L
  const deltaRentSol = deltaPools * ORCA_POOL_RENT_EST_SOL

  const coeff = 4 * args.f * args.kappa * (m - 1) * m
  const yieldBefore = P_before > 0 ? (coeff * S_M) / P_before : 0
  const yieldAfter = P_after > 0 ? (coeff * (S_M + G_v)) / P_after : 0

  return {
    G_v,
    threshold,
    passes,
    ratio,
    deltaPools,
    deltaCapital,
    deltaRentSol,
    yieldBefore,
    yieldAfter,
    yieldDelta: yieldAfter - yieldBefore,
  }
}

export interface UnequalCascadeResult {
  sizes: number[]
  N: number
  P: number
  Kpool: number
  V: number
  T: number
  B: number
  Y: number
  estimatedPoolRentSol: number
}

export function computeUnequalCascade(args: {
  sizes: number[]
  shocks: number[]
  L: number
  kappa: number
  f: number
}): UnequalCascadeResult {
  const sizes = args.sizes.map((x) => Math.max(1, Math.round(x)))
  const N = sizes.reduce((acc, x) => acc + x, 0)
  const P = (N * (N - 1)) / 2
  const Kpool = args.L * P
  const D = args.kappa * args.L

  let vSum = 0
  let tSum = 0
  for (let a = 0; a < sizes.length; a++) {
    for (let b = a + 1; b < sizes.length; b++) {
      const ma = sizes[a]!
      const mb = sizes[b]!
      const ua = args.shocks[a] ?? 0
      const ub = args.shocks[b] ?? 0
      const gap = Math.abs(ua - ub)
      vSum += (5 * ma * mb - 4) * gap
      tSum += (4 * ma * mb - 2 * ma - 2 * mb) * gap
    }
  }
  const V = D * vSum
  const T = D * tSum
  const B = args.f * T
  const Y = Kpool > 0 ? B / Kpool : 0
  return {
    sizes,
    N,
    P,
    Kpool,
    V,
    T,
    B,
    Y,
    estimatedPoolRentSol: P * ORCA_POOL_RENT_EST_SOL,
  }
}

export function parseSizesCsv(raw: string, targetLen: number, fallbackM: number): number[] {
  const parsed = raw
    .split(/[\s,;]+/)
    .map((s) => Number(s))
    .filter((x) => Number.isFinite(x) && x >= 1)
    .map((x) => Math.min(12, Math.round(x)))
  if (parsed.length < 2) {
    return Array.from({ length: targetLen }, () => fallbackM)
  }
  return parsed.slice(0, 16)
}
