// Real browser wallet discovery & signing via Wallet Standard + injected Solana fallbacks.
// Passes real serialized legacy Transaction bytes (never raw messageBase64).
// Zero private keys handled; zero external npm dependencies.

import { bs58Encode } from './sol.ts'

export interface WalletAccountLike {
  address: string
  chains?: readonly string[]
  publicKey?: Uint8Array
}

export interface InjectedSolanaLike {
  isPhantom?: boolean
  isSolflare?: boolean
  isBackpack?: boolean
  isOkxWallet?: boolean
  isJupiter?: boolean
  publicKey?: { toBase58?: () => string; toString?: () => string } | null
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toBase58?: () => string; toString?: () => string } } | void>
  disconnect?: () => Promise<void>
  signAndSendTransaction?: (
    tx: { serialize: () => Uint8Array },
    opts?: Record<string, unknown>,
  ) => Promise<string | Uint8Array | { signature?: string | Uint8Array }>
  signTransaction?: (
    tx: { serialize: () => Uint8Array },
  ) => Promise<Uint8Array | { serialize?: () => Uint8Array; signedTransaction?: Uint8Array }>
}

export interface WalletEntry {
  key: string
  name: string
  icon?: string
  standardWallet?: {
    name: string
    icon?: string
    chains?: readonly string[]
    accounts?: readonly WalletAccountLike[]
    features: Record<string, any>
  }
  injected?: InjectedSolanaLike
}

export interface ConnectedWalletSession {
  key: string
  name: string
  address: string
  entry: WalletEntry
  account?: WalletAccountLike
}

function normKey(name: string): string {
  const lower = String(name || '').trim().toLowerCase()
  if (lower.includes('phantom')) return 'phantom'
  if (lower.includes('solflare')) return 'solflare'
  if (lower.includes('backpack')) return 'backpack'
  if (lower.includes('jupiter')) return 'jupiter'
  if (lower.includes('okx')) return 'okx'
  return lower.replace(/\s+(?:wallet|app|extension)$/g, '').replace(/[^a-z0-9]/g, '')
}

function isSolanaStandardWallet(w: any): boolean {
  const f = w?.features
  if (!f || typeof f !== 'object') return false
  if (!('standard:connect' in f)) return false
  if (!('solana:signAndSendTransaction' in f) && !('solana:signTransaction' in f)) return false
  const chains = w?.chains
  if (Array.isArray(chains) && chains.length > 0) {
    return chains.some((c: unknown) => typeof c === 'string' && c.startsWith('solana:'))
  }
  return true
}

function pickSolanaChain(account: WalletAccountLike | undefined, wallet: any): string {
  const pools: unknown[][] = [
    Array.isArray(account?.chains) ? [...account.chains] : [],
    Array.isArray(wallet?.chains) ? [...wallet.chains] : [],
  ]
  for (const list of pools) {
    if (list.includes('solana:mainnet')) return 'solana:mainnet'
    if (list.includes('solana:mainnet-beta')) return 'solana:mainnet-beta'
    const first = list.find((c): c is string => typeof c === 'string' && c.startsWith('solana:'))
    if (first) return first
  }
  return 'solana:mainnet'
}

export function signatureToBase58(out: unknown): string {
  if (typeof out === 'string' && out.length > 30) return out
  if (out instanceof Uint8Array) return bs58Encode(out)
  if (out && typeof out === 'object') {
    const rec = out as { signature?: unknown }
    if (typeof rec.signature === 'string') return rec.signature
    if (rec.signature instanceof Uint8Array) return bs58Encode(rec.signature)
  }
  throw new Error('Wallet returned no transaction signature')
}

function signedBytesFrom(out: unknown): Uint8Array {
  if (out instanceof Uint8Array) return out
  if (out && typeof out === 'object') {
    const rec = out as { signedTransaction?: unknown; serialize?: () => Uint8Array }
    if (rec.signedTransaction instanceof Uint8Array) return rec.signedTransaction
    if (typeof rec.serialize === 'function') return rec.serialize()
  }
  throw new Error('Wallet returned no signed transaction bytes')
}

const standardRegistry = new Map<string, any>()
let listenerAttached = false

function attachStandardDiscovery(onChange?: () => void) {
  if (typeof window === 'undefined') return
  const register = (wallet: any) => {
    if (!isSolanaStandardWallet(wallet)) return
    const key = normKey(wallet.name || 'wallet')
    if (!standardRegistry.has(key)) {
      standardRegistry.set(key, wallet)
      onChange?.()
    }
  }
  if (!listenerAttached) {
    listenerAttached = true
    window.addEventListener('wallet-standard:register-wallet', (event: Event) => {
      const cb = (event as CustomEvent).detail
      if (typeof cb === 'function') {
        cb({ register: (...wallets: any[]) => wallets.forEach(register) })
      }
    })
  }
  window.dispatchEvent(
    new CustomEvent('wallet-standard:app-ready', {
      detail: { register: (...wallets: any[]) => wallets.forEach(register) },
    }),
  )
}

export function discoverWallets(onChange?: () => void): WalletEntry[] {
  if (typeof window === 'undefined') return []
  attachStandardDiscovery(onChange)
  const map = new Map<string, WalletEntry>()

  for (const [key, w] of standardRegistry.entries()) {
    map.set(key, { key, name: w.name || key, icon: w.icon, standardWallet: w })
  }

  const win = window as any
  const injectedList: Array<{ name: string; provider: InjectedSolanaLike | undefined }> = [
    { name: 'Phantom', provider: win.phantom?.solana ?? (win.solana?.isPhantom ? win.solana : undefined) },
    { name: 'Solflare', provider: win.solflare },
    { name: 'Backpack', provider: win.backpack?.solana ?? win.backpack },
    { name: 'OKX Wallet', provider: win.okxwallet?.solana },
    { name: 'Jupiter', provider: win.jupiter?.solana ?? win.jupiter },
  ]
  for (const item of injectedList) {
    if (!item.provider || typeof item.provider.connect !== 'function') continue
    const key = normKey(item.name)
    const existing = map.get(key)
    if (existing) {
      if (!existing.injected) existing.injected = item.provider
    } else {
      map.set(key, { key, name: item.name, injected: item.provider })
    }
  }

  return [...map.values()]
}

export async function connectWalletEntry(entry: WalletEntry): Promise<ConnectedWalletSession> {
  if (entry.standardWallet) {
    const res = await entry.standardWallet.features['standard:connect'].connect()
    const accounts: WalletAccountLike[] = Array.isArray(res?.accounts)
      ? res.accounts
      : Array.isArray(entry.standardWallet.accounts)
        ? [...entry.standardWallet.accounts]
        : []
    const acct =
      accounts.find((a) => Array.isArray(a.chains) && a.chains.some((c) => c.startsWith('solana:'))) ??
      accounts[0]
    if (!acct?.address) throw new Error(`${entry.name} returned no Solana account`)
    return { key: entry.key, name: entry.name, address: acct.address, entry, account: acct }
  }
  if (entry.injected) {
    const res = await entry.injected.connect()
    const pk = (res as any)?.publicKey ?? entry.injected.publicKey
    const addr =
      typeof pk === 'string'
        ? pk
        : typeof pk?.toBase58 === 'function'
          ? pk.toBase58()
          : typeof pk?.toString === 'function'
            ? pk.toString()
            : ''
    if (!addr || addr === '[object Object]') throw new Error(`${entry.name} returned no Solana public key`)
    return { key: entry.key, name: entry.name, address: addr, entry }
  }
  throw new Error('Selected wallet does not support Solana signing')
}

export async function disconnectWalletSession(session: ConnectedWalletSession): Promise<void> {
  try {
    if (session.entry.standardWallet?.features['standard:disconnect']) {
      await session.entry.standardWallet.features['standard:disconnect'].disconnect()
    } else if (session.entry.injected?.disconnect) {
      await session.entry.injected.disconnect()
    }
  } catch {
    // Ignore wallet disconnect errors.
  }
}

export async function signAndSendLegacyTx(args: {
  session: ConnectedWalletSession
  txBytes: Uint8Array
  broadcastSignedBase64: (signedBase64: string) => Promise<string>
}): Promise<string> {
  const { session, txBytes, broadcastSignedBase64 } = args
  const std = session.entry.standardWallet

  if (std && session.account) {
    const chain = pickSolanaChain(session.account, std)
    if ('solana:signAndSendTransaction' in std.features) {
      const [out] = await std.features['solana:signAndSendTransaction'].signAndSendTransaction({
        transaction: txBytes,
        account: session.account,
        chain,
      })
      return signatureToBase58(out)
    }
    if ('solana:signTransaction' in std.features) {
      const out = await std.features['solana:signTransaction'].signTransaction({
        transaction: txBytes,
        account: session.account,
        chain,
      })
      const first = Array.isArray(out) ? out[0] : out
      const signed = signedBytesFrom(first)
      return await broadcastSignedBase64(bytesToBase64(signed))
    }
  }

  const inj = session.entry.injected
  if (inj) {
    const txLike = { serialize: () => new Uint8Array(txBytes) }
    if (typeof inj.signAndSendTransaction === 'function') {
      const out = await inj.signAndSendTransaction(txLike)
      return signatureToBase58(out)
    }
    if (typeof inj.signTransaction === 'function') {
      const out = await inj.signTransaction(txLike)
      const signed = signedBytesFrom(out)
      return await broadcastSignedBase64(bytesToBase64(signed))
    }
  }

  throw new Error(`${session.name} does not support signAndSendTransaction`)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return globalThis.btoa(bin)
}
