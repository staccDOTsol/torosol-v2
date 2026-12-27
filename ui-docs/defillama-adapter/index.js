/**
 * ToroSOL v2 honest DefiLlama TVL adapter (native SOL custody only).
 *
 * Counts:
 *   1. Sanctum SPL StakePool ReserveStake lamports minus stake-account rent floor
 *   2. Active and transient validator stake lamports in ValidatorList
 *   3. Optional v2 farm/vault SOL custody accounts (configured via env) minus rent-exemption
 *
 * Excludes strictly (zero double-counting, zero inflation):
 *   - Rent-exempt reserve floors on all stake/vault/program accounts
 *   - Treasury / managerFeeAccount / operator EOA balances (331n...)
 *   - External DEX LP positions (Orca Whirlpools, Lean AMM v2, Raydium, Meteora)
 *   - Permanently closed programs (toroWtvp..., 62c8kgj1...)
 *
 * Compatible with DefiLlama ChainApi (`api.add`) and standalone execution.
 */

const WSOL_MINT = 'So11111111111111111111111111111111111111112'
const STAKE_POOL_PROGRAM = 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY'
const STAKE_PROGRAM = 'Stake11111111111111111111111111111111111111'
const DEFAULT_STAKE_POOL = '3X1zrKG6mkWPrbKNuBckNEwUKeQkEB3FEcbSAUdzzAfp'
const DEFAULT_RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
const STAKE_ACCOUNT_SIZE = 200
const VALIDATOR_LIST_HEADER_SIZE = 9
const VALIDATOR_STAKE_INFO_SIZE = 73

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function encodeBase58(bytes) {
  let num = 0n
  for (let i = 0; i < bytes.length; i++) num = (num << 8n) + BigInt(bytes[i])
  let out = ''
  while (num > 0n) {
    out = B58[Number(num % 58n)] + out
    num /= 58n
  }
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out = '1' + out
  return out
}

function parseStakePoolHeader(buf) {
  if (buf.length < 282) throw new Error(`StakePool too short: ${buf.length}`)
  return {
    validatorList: encodeBase58(buf.subarray(98, 130)),
    reserveStake: encodeBase58(buf.subarray(130, 162)),
    managerFeeAccount: encodeBase58(buf.subarray(194, 226)),
    totalLamports: buf.readBigUInt64LE(258),
  }
}

function parseValidatorListStake(buf) {
  if (buf.length < VALIDATOR_LIST_HEADER_SIZE) {
    throw new Error(`ValidatorList too short: ${buf.length}`)
  }
  const count = buf.readUInt32LE(5)
  let activeLamports = 0n
  let transientLamports = 0n
  for (let i = 0; i < count; i++) {
    const off = VALIDATOR_LIST_HEADER_SIZE + i * VALIDATOR_STAKE_INFO_SIZE
    if (off + VALIDATOR_STAKE_INFO_SIZE > buf.length) {
      throw new Error(`ValidatorList truncated at index ${i}`)
    }
    activeLamports += buf.readBigUInt64LE(off)
    transientLamports += buf.readBigUInt64LE(off + 8)
  }
  return { count, activeLamports, transientLamports }
}

function parseReserveRentFloor(buf, currentRent) {
  if (buf.length !== STAKE_ACCOUNT_SIZE || buf.readUInt32LE(0) !== 1) {
    throw new Error('ReserveStake account invalid or not initialized')
  }
  const recorded = buf.readBigUInt64LE(4)
  return recorded > currentRent ? recorded : currentRent
}

/**
 * Pure TVL calculator for deterministic unit testing and RPC reuse.
 * Returns exact lamports as BigInt excluding rent, treasury, and external LP.
 */
function computeHonestSolTvlLamports({
  poolBuf,
  validatorListBuf,
  reserveBuf,
  reserveGrossLamports,
  stakeRentExemptionLamports,
  extraVaultAccounts = [],
}) {
  const pool = parseStakePoolHeader(poolBuf)
  const vl = parseValidatorListStake(validatorListBuf)
  const rentFloor = parseReserveRentFloor(reserveBuf, BigInt(stakeRentExemptionLamports))

  const liquidReserveLamports =
    BigInt(reserveGrossLamports) > rentFloor ? BigInt(reserveGrossLamports) - rentFloor : 0n
  const summedCustodyLamports = liquidReserveLamports + vl.activeLamports + vl.transientLamports

  // Conservative cross-check: never exceed StakePool.totalLamports minus reserve rent floor.
  const poolReportedExRent = pool.totalLamports > rentFloor ? pool.totalLamports - rentFloor : 0n
  const stakePoolTvlLamports =
    summedCustodyLamports < poolReportedExRent ? summedCustodyLamports : poolReportedExRent

  let extraVaultTvlLamports = 0n
  for (const vault of extraVaultAccounts) {
    if (!vault || vault.address === pool.managerFeeAccount) continue
    if (vault.isExternalLp || vault.isTreasury) continue
    const gross = BigInt(vault.lamports)
    const rent = BigInt(vault.rentExemptionLamports)
    if (gross > rent) extraVaultTvlLamports += gross - rent
  }

  return {
    stakePoolTvlLamports,
    extraVaultTvlLamports,
    totalLamports: stakePoolTvlLamports + extraVaultTvlLamports,
    excluded: {
      reserveRentFloorLamports: rentFloor,
      managerFeeAccount: pool.managerFeeAccount,
    },
    validatorCount: vl.count,
  }
}

async function rpc(rpcUrl, method, params) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`)
  const json = await res.json()
  if (json.error) throw new Error(json.error.message || 'RPC error')
  return json.result
}

async function fetchAccountBuffer(rpcUrl, address) {
  const out = await rpc(rpcUrl, 'getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }])
  if (!out || !out.value) throw new Error(`Account not found: ${address}`)
  return {
    owner: out.value.owner,
    lamports: BigInt(out.value.lamports),
    data: Buffer.from(out.value.data[0], 'base64'),
  }
}

async function computeLiveTvl({
  rpcUrl = DEFAULT_RPC_URL,
  stakePoolAddress = process.env.TOROSOL_STAKE_POOL || DEFAULT_STAKE_POOL,
  extraVaultAddresses = (process.env.TOROSOL_V2_VAULTS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
} = {}) {
  const poolAcc = await fetchAccountBuffer(rpcUrl, stakePoolAddress)
  if (poolAcc.owner !== STAKE_POOL_PROGRAM) {
    throw new Error(`Unexpected StakePool owner: ${poolAcc.owner}`)
  }
  const pool = parseStakePoolHeader(poolAcc.data)

  const [vlAcc, resAcc, stakeRent] = await Promise.all([
    fetchAccountBuffer(rpcUrl, pool.validatorList),
    fetchAccountBuffer(rpcUrl, pool.reserveStake),
    rpc(rpcUrl, 'getMinimumBalanceForRentExemption', [STAKE_ACCOUNT_SIZE]),
  ])
  if (resAcc.owner !== STAKE_PROGRAM) {
    throw new Error(`Unexpected ReserveStake owner: ${resAcc.owner}`)
  }

  const extraVaultAccounts = []
  for (const addr of extraVaultAddresses) {
    if (addr === pool.managerFeeAccount) continue
    const vAcc = await fetchAccountBuffer(rpcUrl, addr)
    const vRent = await rpc(rpcUrl, 'getMinimumBalanceForRentExemption', [vAcc.data.length])
    extraVaultAccounts.push({
      address: addr,
      lamports: vAcc.lamports,
      rentExemptionLamports: BigInt(vRent),
    })
  }

  return computeHonestSolTvlLamports({
    poolBuf: poolAcc.data,
    validatorListBuf: vlAcc.data,
    reserveBuf: resAcc.data,
    reserveGrossLamports: resAcc.lamports,
    stakeRentExemptionLamports: BigInt(stakeRent),
    extraVaultAccounts,
  })
}

async function tvl(api) {
  const result = await computeLiveTvl()
  if (api && typeof api.add === 'function') {
    api.add(WSOL_MINT, result.totalLamports.toString())
    return api.getBalances ? api.getBalances() : { [WSOL_MINT]: result.totalLamports.toString() }
  }
  return { [WSOL_MINT]: result.totalLamports.toString() }
}

module.exports = {
  timetravel: false,
  methodology:
    'Sums native SOL in Sanctum SP12tWFx StakePool custody (ReserveStake minus rent floor plus active and transient validator stake) and optional v2 vault custody minus rent. Strictly excludes rent reserves, treasury/managerFeeAccount, operator EOA, program rent, and external DEX LP positions.',
  solana: { tvl },
  _internal: {
    WSOL_MINT,
    parseStakePoolHeader,
    parseValidatorListStake,
    parseReserveRentFloor,
    computeHonestSolTvlLamports,
    computeLiveTvl,
  },
}
