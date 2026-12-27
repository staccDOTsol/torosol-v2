import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeEqualCascade,
  computeUnequalCascade,
  evalLiteralAddition,
} from '../src/lib/cascades.ts'
import { RATCHET_PRESETS, evalSlotRatchet } from '../src/lib/ratchet.ts'
import {
  offlineSnapshot,
  parseReserveWithdrawable,
  parseStakePoolBytes,
  parseToken2022MintBytes,
} from '../src/lib/rpc.ts'
import {
  buildStakePoolTxBytes,
  computeRouteSummary,
  deriveAssociatedTokenAddress2022,
  deriveWithdrawAuthority,
} from '../src/lib/txBuilder.ts'
import { PublicKey } from '../src/lib/sol.ts'
import { MAINNET_V1 } from '../src/lib/constants.ts'
import { FALLBACK_PROOF_LADDER, parseProofIndex } from '../src/lib/proofLadder.ts'

test('cascades.md Section 3 fixed-mean table matches exactly (n=2)', () => {
  const expected = [
    [2, 15, 1.6],
    [3, 36, 2.0],
    [4, 66, 2.182],
    [8, 276, 2.435],
    [16, 1128, 2.553],
  ] as const
  let prev = 0
  for (const [M, P, norm] of expected) {
    const r = computeEqualCascade({ M, n: 2, L: 100, kappa: 4, f: 1e-6, shockParam: 0.05, mode: 'fixed_mean' })
    assert.equal(r.P, P)
    assert.ok(Math.abs(r.normYield - norm) < 0.001, `M=${M}: got ${r.normYield}, want ${norm}`)
    assert.ok(r.normYield > prev, 'fixed-mean must strictly increase with M')
    assert.ok(r.normYield < 8 / 3, 'fixed-mean must stay below 4n/(n+1)=8/3')
    prev = r.normYield
  }
})

test('cascades.md Section 4 fixed-spread table matches exactly (n=2)', () => {
  const expected = [
    [2, 1.6],
    [3, 1.333],
    [4, 1.212],
    [8, 1.043],
    [16, 0.965],
  ] as const
  let prev = Infinity
  for (const [M, norm] of expected) {
    const r = computeEqualCascade({ M, n: 2, L: 100, kappa: 4, f: 1e-6, shockParam: 0.05, mode: 'fixed_spread' })
    assert.ok(Math.abs(r.normYield - norm) < 0.001, `M=${M}: got ${r.normYield}, want ${norm}`)
    assert.ok(r.normYield < prev, 'fixed-spread must strictly decrease with M')
    prev = r.normYield
  }
})

test('unequal-family formula equals equal-family formula when all m_a = n+1', () => {
  const eq = computeEqualCascade({ M: 4, n: 2, L: 500, kappa: 3, f: 1e-5, shockParam: 0.08, mode: 'fixed_mean' })
  const un = computeUnequalCascade({ sizes: [3, 3, 3, 3], shocks: eq.shocks, L: 500, kappa: 3, f: 1e-5 })
  assert.equal(un.P, eq.P)
  assert.ok(Math.abs(un.V - eq.V) < 1e-6)
  assert.ok(Math.abs(un.T - eq.T) < 1e-6)
  assert.ok(Math.abs(un.B - eq.B) < 1e-10)
})

test('literal-addition gate passes far from median and fails at median', () => {
  const eq = computeEqualCascade({ M: 3, n: 2, L: 1000, kappa: 4, f: 1e-6, shockParam: 0.05, mode: 'fixed_mean' })
  const far = evalLiteralAddition({ shocks: eq.shocks, v: 0.2, n: 2, L: 1000, kappa: 4, f: 1e-6 })
  const mid = evalLiteralAddition({ shocks: eq.shocks, v: 0, n: 2, L: 1000, kappa: 4, f: 1e-6 })
  assert.equal(far.passes, true)
  assert.ok(far.yieldAfter > far.yieldBefore)
  assert.equal(mid.passes, false)
  assert.ok(mid.yieldAfter < mid.yieldBefore)
})

test('slot ratchet protects casual humans (<3 own hits) and decays over quiet slots', () => {
  const preset = RATCHET_PRESETS.Balanced
  const human = evalSlotRatchet({
    preset,
    globalSlotOrdinal: 10,
    actorOwnSlotOrdinal: 2,
    vaultSlotOrdinal: 2,
    actorSlowWindowOrdinal: 10,
    quietSlotsElapsed: 0,
  })
  assert.equal(human.humanProtected, true)
  assert.equal(human.effectiveBps, 0)

  const hot = evalSlotRatchet({
    preset,
    globalSlotOrdinal: 10,
    actorOwnSlotOrdinal: 4,
    vaultSlotOrdinal: 4,
    actorSlowWindowOrdinal: 10,
    quietSlotsElapsed: 0,
  })
  const cooled = evalSlotRatchet({
    preset,
    globalSlotOrdinal: 10,
    actorOwnSlotOrdinal: 4,
    vaultSlotOrdinal: 4,
    actorSlowWindowOrdinal: 10,
    quietSlotsElapsed: 32,
  })
  assert.ok(hot.effectiveBps > 0)
  assert.equal(cooled.effectiveBps, 0)
})

test('binary parsers decode StakePool, ReserveStake, and Token-2022 older/newer fees', () => {
  const pool = new Uint8Array(611)
  const pv = new DataView(pool.buffer)
  pv.setBigUint64(258, 23_000_000_000n, true) // totalLamports
  pv.setBigUint64(266, 10_000_000_000n, true) // supply
  pv.setBigUint64(330, 100n, true) // epochFee den
  pv.setBigUint64(338, 0n, true) // epochFee num
  // Offset 346: next_epoch_fee(0), pref_dep(0), pref_wd(0), stake_dep(16), stake_wd(16), next_stake_wd(0), stake_ref(1), sol_dep_auth(0)
  const solDepOff = 346 + 1 + 1 + 1 + 16 + 16 + 1 + 1 + 1
  pv.setBigUint64(solDepOff, 10_000n, true)
  pv.setBigUint64(solDepOff + 8, 0n, true)
  const solWdAuthOff = solDepOff + 16 + 1
  pool[solWdAuthOff] = 0 // solWithdrawAuthority = None
  pv.setBigUint64(solWdAuthOff + 1, 10_000n, true)
  pv.setBigUint64(solWdAuthOff + 9, 50n, true)

  const parsedPool = parseStakePoolBytes(pool)
  assert.equal(parsedPool.navSolPerToken, 2.3)
  assert.equal(parsedPool.solWithdrawAuthoritySet, false)
  assert.equal(parsedPool.solDepositFee.numerator, 0n)
  assert.equal(parsedPool.solWithdrawalFee.numerator, 50n)

  const mint = new Uint8Array(278)
  const mv = new DataView(mint.buffer)
  mv.setUint32(0, 1, true)
  mv.setBigUint64(36, 7_000_000_000n, true)
  mint[44] = 9
  mv.setUint32(46, 0, true) // freezeAuth = None
  mint[165] = 1 // AccountType::Mint
  mv.setUint16(166, 1, true) // TransferFeeConfig
  mv.setUint16(168, 108, true)
  const base = 170
  mv.setBigUint64(base + 72, 1117n, true) // olderEpoch
  mv.setUint16(base + 88, 100, true) // olderBps
  mv.setBigUint64(base + 90, 1120n, true) // newerEpoch
  mv.setUint16(base + 106, 300, true) // newerBps

  assert.equal(parseToken2022MintBytes(mint, 1119).activeBps, 100)
  assert.equal(parseToken2022MintBytes(mint, 1120).activeBps, 300)

  const reserve = new Uint8Array(200)
  const rv = new DataView(reserve.buffer)
  rv.setUint32(0, 1, true)
  rv.setBigUint64(4, 2_282_880n, true)
  const { withdrawableLamports } = parseReserveWithdrawable(reserve, 3_000_000_000n, 2_282_880n)
  assert.equal(withdrawableLamports, 2_997_717_120n)
})

test('builds real SP12tWFx DepositSol and WithdrawSol legacy tx bytes with exact PDAs', () => {
  const withdrawAuth = deriveWithdrawAuthority(new PublicKey(MAINNET_V1.stakePool))
  assert.equal(withdrawAuth.toBase58(), MAINNET_V1.withdrawAuth)

  const ata = deriveAssociatedTokenAddress2022(
    new PublicKey(MAINNET_V1.operatorEoa),
    new PublicKey(MAINNET_V1.toroMint),
  )
  assert.equal(ata.toBase58(), MAINNET_V1.managerFeeAccount)

  const blockhash = '11111111111111111111111111111111'
  const mintTx = buildStakePoolTxBytes({
    direction: 'mint',
    ownerAddress: MAINNET_V1.operatorEoa,
    amountAtoms: 100_000_000n,
    recentBlockhash: blockhash,
  })
  assert.equal(mintTx.txBytes[0], 1) // 1 compact-u16 signature slot
  assert.equal(mintTx.withdrawAuth, MAINNET_V1.withdrawAuth)
  assert.ok(mintTx.txBytes.length > 250)

  const redeemTx = buildStakePoolTxBytes({
    direction: 'redeem',
    ownerAddress: MAINNET_V1.operatorEoa,
    amountAtoms: 10_000_000n,
    recentBlockhash: blockhash,
  })
  assert.equal(redeemTx.txBytes[0], 1)
  assert.ok(redeemTx.txBytes.length > 250)

  const snap = offlineSnapshot('https://example.invalid', 'offline')
  const summary = computeRouteSummary({
    direction: 'mint',
    amountInput: 0.1,
    slippageBps: 50,
    needsNewAta: true,
    telemetry: snap,
  })
  assert.equal(summary.instructionDiscriminator, 14)
  assert.equal(summary.ataRentLamports, 2_039_280)
})

test('proof ladder fallback has 5 honest staged layers and parser validates proof_index.json', () => {
  assert.equal(FALLBACK_PROOF_LADDER.layers.length, 5)
  assert.deepEqual(FALLBACK_PROOF_LADDER.layers.map((l) => l.layer), [0, 1, 2, 3, 4])
  assert.ok(FALLBACK_PROOF_LADDER.layers.every((l) => l.status === 'staged/pending'))
  assert.equal(parseProofIndex(null), null)
  assert.equal(parseProofIndex({ layers: [] }), null)
  const parsed = parseProofIndex({
    leanVersion: 'leanprover/lean4:v4.36.0',
    layers: [
      {
        layer: 4,
        title: 'Graph Induction',
        guarantee: 'G(v) strict gate',
        rows: [{ theorem: 'gate_strict', summary: 'Strict inequality', bundle: 'proofs/stage1_cascades_model', omission: 'Model only' }],
      },
      { layer: 0, title: 'Arithmetic', guarantee: 'No overflow at u64::MAX' },
    ],
  })
  assert.ok(parsed)
  assert.equal(parsed.source, 'proof_index.json')
  assert.deepEqual(parsed.layers.map((l) => l.layer), [0, 4])
  assert.equal(parsed.layers[1]?.rows[0]?.theorem, 'gate_strict')
})
