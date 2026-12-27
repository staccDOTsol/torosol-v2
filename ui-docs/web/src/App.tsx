import { useCallback, useEffect, useState } from 'react'
import { CascadesCard } from './components/CascadesCard'
import { HeroMetrics } from './components/HeroMetrics'
import { MintRedeemPanel } from './components/MintRedeemPanel'
import { ProofLadderCard } from './components/ProofLadderCard'
import { RatchetStrip } from './components/RatchetStrip'
import { StatusBar } from './components/StatusBar'
import { CLOSED_PROGRAMS_WARNING, DEFAULT_RPC_FALLBACK_URLS, DEFAULT_RPC_URL, MAINNET_V1, shortKey } from './lib/constants'
import { fetchLiveTelemetryWithFallback, offlineSnapshot, type LiveTelemetrySnapshot } from './lib/rpc'

const RPC_CHAIN = import.meta.env.VITE_RPC_URL
  ? [import.meta.env.VITE_RPC_URL, ...DEFAULT_RPC_FALLBACK_URLS.filter((u) => u !== import.meta.env.VITE_RPC_URL)]
  : [...DEFAULT_RPC_FALLBACK_URLS]

export default function App() {
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot>(() =>
    offlineSnapshot(DEFAULT_RPC_URL, 'initial RPC sync pending'),
  )
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    // On torosol.fun, read server-side /v1/v2-status first (uses live prod RPC pool without 429/403).
    if (window.location.hostname.endsWith('torosol.fun')) {
      try {
        const res = await fetch('/v1/v2-status', { cache: 'no-store' })
        if (res.ok) {
          const j = (await res.json()) as {
            status?: string
            slot?: number | null
            epoch?: number | null
            stakePool?: {
              manager: string
              staker: string
              validatorList: string
              reserveStake: string
              poolMint: string
              managerFeeAccount: string
              totalLamports: string
              poolTokenSupply: string
              lastUpdateEpoch: string
              epochFee: { denominator: string; numerator: string }
              solDepositFee: { denominator: string; numerator: string }
              solWithdrawalFee: { denominator: string; numerator: string }
              solWithdrawAuthoritySet: boolean
              navSolPerToken: number | null
            } | null
            mint?: {
              supply: string
              decimals: number
              mintAuthority: string | null
              freezeAuthority: string | null
              transferFeeConfigAuthority: string | null
              withdrawWithheldAuthority: string | null
              withheldInMint: string
              olderEpoch: string
              olderBps: number
              olderMaxFee: string
              newerEpoch: string
              newerBps: number
              newerMaxFee: string
              activeBps: number
            } | null
            reserveGrossLamports?: string | null
            reserveWithdrawableLamports?: string | null
            reserveRentFloorLamports?: string | null
            depositFeeBps?: number | null
            withdrawalFeeBps?: number | null
            epochFeeBps?: number | null
            roundTripBreakEvenBps?: number | null
          }
          if (j.status === 'live' && j.stakePool && j.mint) {
            setTelemetry({
              status: 'live',
              source: 'mainnet-v1-readonly',
              rpcUrl: window.location.origin + '/v1/v2-status',
              fetchedAtMs: Date.now(),
              slot: j.slot ?? null,
              epoch: j.epoch ?? null,
              stakePool: {
                ...j.stakePool,
                totalLamports: BigInt(j.stakePool.totalLamports),
                poolTokenSupply: BigInt(j.stakePool.poolTokenSupply),
                lastUpdateEpoch: BigInt(j.stakePool.lastUpdateEpoch),
                epochFee: {
                  denominator: BigInt(j.stakePool.epochFee.denominator),
                  numerator: BigInt(j.stakePool.epochFee.numerator),
                },
                solDepositFee: {
                  denominator: BigInt(j.stakePool.solDepositFee.denominator),
                  numerator: BigInt(j.stakePool.solDepositFee.numerator),
                },
                solWithdrawalFee: {
                  denominator: BigInt(j.stakePool.solWithdrawalFee.denominator),
                  numerator: BigInt(j.stakePool.solWithdrawalFee.numerator),
                },
              },
              mint: {
                ...j.mint,
                supply: BigInt(j.mint.supply),
                withheldInMint: BigInt(j.mint.withheldInMint),
                olderEpoch: BigInt(j.mint.olderEpoch),
                olderMaxFee: BigInt(j.mint.olderMaxFee),
                newerEpoch: BigInt(j.mint.newerEpoch),
                newerMaxFee: BigInt(j.mint.newerMaxFee),
              },
              reserveGrossLamports: j.reserveGrossLamports ? BigInt(j.reserveGrossLamports) : null,
              reserveWithdrawableLamports: j.reserveWithdrawableLamports ? BigInt(j.reserveWithdrawableLamports) : null,
              reserveRentFloorLamports: j.reserveRentFloorLamports ? BigInt(j.reserveRentFloorLamports) : null,
              depositFeeBps: j.depositFeeBps ?? null,
              withdrawalFeeBps: j.withdrawalFeeBps ?? null,
              epochFeeBps: j.epochFeeBps ?? null,
              roundTripBreakEvenBps: j.roundTripBreakEvenBps ?? null,
              operatorVsOrganicSharePct: null,
              error: null,
            })
            setLoading(false)
            return
          }
        }
      } catch {
        // Fall through cleanly to direct browser RPC fallback chain.
      }
    }
    const snap = await fetchLiveTelemetryWithFallback(RPC_CHAIN)
    setTelemetry(snap)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  return (
    <div className="shell">
      <StatusBar telemetry={telemetry} loading={loading} onRefresh={() => void refresh()} />
      <main className="main-stack">
        <HeroMetrics telemetry={telemetry} />
        <MintRedeemPanel telemetry={telemetry} />
        <RatchetStrip />
        <CascadesCard />
        <ProofLadderCard />
      </main>
      <footer className="foot">
        <span>audits: 0 | Legacy v1 {shortKey(MAINNET_V1.legacyProtocol62sN, 6)} untouched | Closed: {CLOSED_PROGRAMS_WARNING.map((p) => shortKey(p.id, 6)).join(', ')}</span>
        <div className="foot-links">
          <a href="/llms.txt">llms.txt</a>
          <a href="/DISCLOSURES.md">DISCLOSURES.md</a>
        </div>
      </footer>
    </div>
  )
}
