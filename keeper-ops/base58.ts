import { createHash } from 'node:crypto'

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const BASE58_INDEX = new Int8Array(128).fill(-1)
for (let i = 0; i < BASE58_ALPHABET.length; i++) {
  BASE58_INDEX[BASE58_ALPHABET.charCodeAt(i)] = i
}

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  let zeros = 0
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++
  const size = Math.ceil(((bytes.length - zeros) * 138) / 100) + 1
  const b58 = new Uint8Array(size)
  let length = 0
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i]
    let j = 0
    for (let k = size - 1; (carry !== 0 || j < length) && k >= 0; k--, j++) {
      carry += 256 * b58[k]
      b58[k] = carry % 58
      carry = Math.floor(carry / 58)
    }
    length = j
  }
  let start = size - length
  while (start < size && b58[start] === 0) start++
  let out = '1'.repeat(zeros)
  for (let i = start; i < size; i++) out += BASE58_ALPHABET[b58[i]]
  return out
}

export function decodeBase58(input: string): Uint8Array {
  const s = input.trim()
  if (s.length === 0) return new Uint8Array(0)
  let zeros = 0
  while (zeros < s.length && s[zeros] === '1') zeros++
  const size = Math.ceil(((s.length - zeros) * 733) / 1000) + 1
  const b256 = new Uint8Array(size)
  let length = 0
  for (let i = zeros; i < s.length; i++) {
    const code = s.charCodeAt(i)
    if (code >= 128 || BASE58_INDEX[code] === -1) {
      throw new Error(`Invalid base58 character at index ${i}: ${s[i]}`)
    }
    let carry = BASE58_INDEX[code]
    let j = 0
    for (let k = size - 1; (carry !== 0 || j < length) && k >= 0; k--, j++) {
      carry += 58 * b256[k]
      b256[k] = carry % 256
      carry = Math.floor(carry / 256)
    }
    length = j
  }
  let start = size - length
  while (start < size && b256[start] === 0) start++
  const out = new Uint8Array(zeros + (size - start))
  out.set(b256.subarray(start), zeros)
  return out
}

export function isValidPubkey(value: string): boolean {
  try {
    return decodeBase58(value).length === 32
  } catch {
    return false
  }
}

export function sha256Hex(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export function formatLamportsAsSol(lamports: bigint, decimals = 6): string {
  const neg = lamports < 0n
  const abs = neg ? -lamports : lamports
  const whole = abs / 1_000_000_000n
  const frac = (abs % 1_000_000_000n).toString().padStart(9, '0').slice(0, decimals)
  return `${neg ? '-' : ''}${whole.toString()}.${frac}`
}
