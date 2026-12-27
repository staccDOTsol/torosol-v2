import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const adapter = require('./index.js')
const { computeHonestSolTvlLamports } = adapter._internal

function makeStakePoolBuf({ totalLamports, managerFeeByte = 0xaa }) {
  const buf = Buffer.alloc(611)
  buf.fill(0x11, 98, 130) // validatorList
  buf.fill(0x22, 130, 162) // reserveStake
  buf.fill(managerFeeByte, 194, 226) // managerFeeAccount
  buf.writeBigUInt64LE(totalLamports, 258)
  return buf
}

function makeValidatorListBuf(entries) {
  const buf = Buffer.alloc(9 + 73 * entries.length)
  buf.writeUInt8(1, 0)
  buf.writeUInt32LE(entries.length, 1)
  buf.writeUInt32LE(entries.length, 5)
  entries.forEach((e, i) => {
    const off = 9 + i * 73
    buf.writeBigUInt64LE(e.active, off)
    buf.writeBigUInt64LE(e.transient, off + 8)
  })
  return buf
}

function makeReserveBuf(recordedRent) {
  const buf = Buffer.alloc(200)
  buf.writeUInt32LE(1, 0) // StakeStateV2::Initialized
  buf.writeBigUInt64LE(recordedRent, 4)
  return buf
}

test('excludes reserve rent floor, treasury, and external LP strictly', () => {
  const rent = 2_282_880n
  const reserveGross = 3_000_000_000n
  const active = 10_000_000_000n
  const transient = 5_000_000_000n
  const poolBuf = makeStakePoolBuf({ totalLamports: reserveGross + active + transient })
  const header = adapter._internal.parseStakePoolHeader(poolBuf)

  const res = computeHonestSolTvlLamports({
    poolBuf,
    validatorListBuf: makeValidatorListBuf([{ active, transient }]),
    reserveBuf: makeReserveBuf(rent),
    reserveGrossLamports: reserveGross,
    stakeRentExemptionLamports: rent,
    extraVaultAccounts: [
      { address: header.managerFeeAccount, lamports: 9_000_000_000n, rentExemptionLamports: rent },
      { address: 'external-lp-pool', lamports: 50_000_000_000n, rentExemptionLamports: rent, isExternalLp: true },
      { address: 'treasury-331n', lamports: 1_000_000_000n, rentExemptionLamports: rent, isTreasury: true },
      { address: 'v2-custody-vault', lamports: 1_000_000_000n + rent, rentExemptionLamports: rent },
    ],
  })

  // StakePool custody ex-rent = (3e9 - rent) + 10e9 + 5e9
  assert.equal(res.stakePoolTvlLamports, 18_000_000_000n - rent)
  // Only non-treasury, non-LP v2 vault added (ex-rent)
  assert.equal(res.extraVaultTvlLamports, 1_000_000_000n)
  assert.equal(res.totalLamports, 19_000_000_000n - rent)
})

test('uses conservative min when validator list exceeds pool totalLamports', () => {
  const rent = 2_282_880n
  const poolBuf = makeStakePoolBuf({ totalLamports: 5_000_000_000n })
  const res = computeHonestSolTvlLamports({
    poolBuf,
    validatorListBuf: makeValidatorListBuf([{ active: 8_000_000_000n, transient: 0n }]),
    reserveBuf: makeReserveBuf(rent),
    reserveGrossLamports: 1_000_000_000n,
    stakeRentExemptionLamports: rent,
  })
  assert.equal(res.totalLamports, 5_000_000_000n - rent)
})

test('handles reserve below rent floor without underflow', () => {
  const rent = 2_282_880n
  const poolBuf = makeStakePoolBuf({ totalLamports: 100_000_000n })
  const res = computeHonestSolTvlLamports({
    poolBuf,
    validatorListBuf: makeValidatorListBuf([{ active: 50_000_000n, transient: 0n }]),
    reserveBuf: makeReserveBuf(rent),
    reserveGrossLamports: 1_000_000n,
    stakeRentExemptionLamports: rent,
  })
  assert.equal(res.stakePoolTvlLamports, 50_000_000n)
})
