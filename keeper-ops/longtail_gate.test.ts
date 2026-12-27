import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  compareFixedMeanVsSpread,
  computeEqualFamilyCascade,
  computeMeshRentBudget,
  computeUnequalFamilyCascade,
  evaluateLiteralAdditionGate,
  parseRational,
  rat,
  ratToFixed,
  routeVenueCompatibility,
} from './longtail_gate.ts'

describe('cascades.md exact table verification', () => {
  it('matches fixed-mean Y/(f*kappa*mu) table for n=2, M=2,3,4,8,16', () => {
    const cases: [number, bigint, string][] = [
      [2, 15n, '1.600'],
      [3, 36n, '2.000'],
      [4, 66n, '2.182'],
      [8, 276n, '2.435'],
      [16, 1128n, '2.553'],
    ]
    for (const [M, expectedP, expectedYield] of cases) {
      const shocks = Array.from({ length: M }, (_, i) => rat(BigInt(i), BigInt(M)))
      const res = computeEqualFamilyCascade({
        shocks,
        wrappersPerFamily: 2,
        capitalPerPool: rat(1n),
        kappa: rat(1n),
        feeRate: parseRational('0.000001'),
      })
      assert.equal(res.P, expectedP)
      assert.equal(ratToFixed(res.yieldPerFkappaMu, 3), expectedYield)
      assert.equal(ratToFixed(rat(8n, 3n), 3), '2.667')
    }
  })

  it('matches fixed-spread Y/(f*kappa*eps) strictly decreasing table for n=2, M=2,3,4,8,16', () => {
    const cases: [number, string][] = [
      [2, '1.600'],
      [3, '1.333'],
      [4, '1.212'],
      [8, '1.043'],
      [16, '0.965'],
    ]
    for (const [M, expectedSpreadYield] of cases) {
      const c = compareFixedMeanVsSpread(M, 2)
      assert.equal(c.fixedMean.direction, 'INCREASING')
      assert.equal(c.fixedSpread.direction, 'DECREASING')
      assert.equal(ratToFixed(c.fixedSpread.Y_M_over_fKappaEps, 3), expectedSpreadYield)
    }
  })

  it('matches cascades.md doubling of direct correction volume (V and T)', () => {
    // M=2, n=2 => m=3, u=[0, 1], S_M=1, D=1:
    // V = (5*9 - 4) = 41, T = 4*2*3 = 24
    const res = computeEqualFamilyCascade({
      shocks: [rat(0n), rat(1n)],
      wrappersPerFamily: 2,
      capitalPerPool: rat(1n),
      kappa: rat(1n),
      feeRate: parseRational('0.000001'),
    })
    assert.equal(res.V.num / res.V.den, 41n)
    assert.equal(res.T.num / res.T.den, 24n)
  })
})

describe('literal-addition yield gate G(v)', () => {
  it('fails at exact boundary and near median, passes far outlier shock', () => {
    const shocks = [rat(0n), parseRational('0.1'), parseRational('0.2')]
    // M=3, n=2, m=3 => S_M = 0.1 + 0.2 + 0.1 = 0.4
    // multiplier = (2*3*3 + 3 - 1) / (3*(9 - 1)) = 20/24 = 5/6
    // threshold = 0.4 * 5/6 = 1/3
    const median = evaluateLiteralAdditionGate({
      shocks,
      wrappersPerFamily: 2,
      candidateShockV: parseRational('0.1'),
    })
    assert.equal(median.pass, false)
    assert.ok(median.warning !== null)
    assert.equal(median.deltaPools, 30n) // 66 - 36

    const outlier = evaluateLiteralAdditionGate({
      shocks,
      wrappersPerFamily: 2,
      candidateShockV: parseRational('0.4'),
    })
    assert.equal(outlier.pass, true)
    assert.equal(outlier.warning, null)

    // Exact equality: for v > 0.2, G(v) = 3v - 0.3 = 1/3 => 3v = 19/30 => v = 19/90
    const boundary = evaluateLiteralAdditionGate({
      shocks,
      wrappersPerFamily: 2,
      candidateShockV: rat(19n, 90n),
    })
    assert.equal(boundary.pass, false)
    assert.equal(boundary.margin.num, 0n)
  })
})

describe('unequal-family P/V/T/B calculator', () => {
  it('reduces identically to equal-family formula when all m_a = m', () => {
    const shocks = [rat(0n), parseRational('0.15'), parseRational('0.4')]
    const eq = computeEqualFamilyCascade({
      shocks,
      wrappersPerFamily: 2,
      capitalPerPool: rat(10n),
      kappa: rat(3n),
      feeRate: parseRational('0.000001'),
    })
    const uneq = computeUnequalFamilyCascade({
      families: shocks.map((u) => ({ m: 3, u })),
      capitalPerPool: rat(10n),
      kappa: rat(3n),
      feeRate: parseRational('0.000001'),
    })
    assert.equal(uneq.P, eq.P)
    assert.deepEqual(uneq.V, eq.V)
    assert.deepEqual(uneq.T, eq.T)
    assert.deepEqual(uneq.B_leading, eq.B_leading)
    assert.deepEqual(uneq.Y, eq.Y_M)
  })

  it('computes genuine unequal-size example accurately', () => {
    // m1=2 (1+1w), m2=4 (1+3w), u=[0, 1], D=1:
    // N=6, P=15, V=(5*8-4)=36, T=(4*8-4-8)=20
    const res = computeUnequalFamilyCascade({
      families: [
        { label: 'A', m: 2, u: rat(0n) },
        { label: 'B', m: 4, u: rat(1n) },
      ],
      capitalPerPool: rat(1n),
      kappa: rat(1n),
      feeRate: parseRational('0.000001'),
    })
    assert.equal(res.N, 6n)
    assert.equal(res.P, 15n)
    assert.equal(res.V.num / res.V.den, 36n)
    assert.equal(res.T.num / res.T.den, 20n)
  })
})

describe('venue compatibility router and quadratic rent budget', () => {
  it('supports native Token-2022 on all 3 direct DEXs and blocks Lean Fair Launch raise mints on CPMM/DAMM v2', () => {
    const dammDirect = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'meteora-damm-v2',
      hasTransferFee: true,
    })
    assert.equal(dammDirect.allowed, true)
    assert.equal(dammDirect.recommendedVenue, 'orca-clmm')
    assert.ok(dammDirect.fallbackVenues.includes('meteora-damm-v2'))

    const dammLeanRaise = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'meteora-damm-v2',
      isLeanFairLaunchRaise: true,
    })
    assert.equal(dammLeanRaise.allowed, false)
    assert.ok(dammLeanRaise.reasons.some((r) => r.includes('Quote.lean')))

    const cpmmDirect = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'raydium-cpmm',
      hasTransferFee: true,
    })
    assert.equal(cpmmDirect.allowed, true)
    assert.equal(cpmmDirect.recommendedVenue, 'orca-clmm')
    assert.ok(cpmmDirect.fallbackVenues.includes('raydium-cpmm'))

    const cpmmLeanRaise = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'raydium-cpmm',
      isLeanFairLaunchRaise: true,
    })
    assert.equal(cpmmLeanRaise.allowed, false)
    assert.equal(cpmmLeanRaise.recommendedVenue, 'orca-clmm')
    assert.ok(cpmmLeanRaise.reasons.some((r) => r.includes('Quote.lean')))

    const orca = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'orca-clmm',
      hasTransferFee: true,
    })
    assert.equal(orca.allowed, true)
    assert.equal(orca.recommendedVenue, 'orca-clmm')

    const lean = routeVenueCompatibility({
      tokenStandard: 'token_2022',
      requestedVenue: 'lean-amm-v2',
      hasTransferFee: true,
      avoidLaunchFee: true,
    })
    assert.equal(lean.allowed, true)
    assert.ok(lean.reasons.some((r) => r.includes('500 bps')))
  })

  it('budgets quadratic complete-graph pools honestly', () => {
    assert.equal(computeMeshRentBudget(4n).totalPools, 6n) // M=2, n=1
    assert.equal(computeMeshRentBudget(6n).totalPools, 15n) // M=2, n=2
    assert.equal(computeMeshRentBudget(9n).totalPools, 36n) // M=3, n=2
  })
})
