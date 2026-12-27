import { MAINNET_V1, V2_TARGET, fmtBps, shortKey } from '../lib/constants'
import type { LiveTelemetrySnapshot } from '../lib/rpc'

interface StatusBarProps {
  telemetry: LiveTelemetrySnapshot
  loading: boolean
  onRefresh: () => void
}

export function StatusBar({ telemetry, loading, onRefresh }: StatusBarProps) {
  const isLive = telemetry.status === 'live'
  const activeToll = telemetry.mint ? telemetry.mint.activeBps : null
  const olderBps = telemetry.mint ? telemetry.mint.olderBps : null
  const newerBps = telemetry.mint ? telemetry.mint.newerBps : null
  const newerEpoch = telemetry.mint ? telemetry.mint.newerEpoch.toString() : null

  return (
    <header className="topbar">
      <div className="brand">
        <img src={`${import.meta.env.BASE_URL}toro-logo.png`} alt="toroSOL logo" width={28} height={28} className="brand-logo" />
        <span className="brand-name">toroSOL v2</span>
        <span className="pill pill-stage">Stage 0 mainnet</span>
        <span className="pill pill-muted" title="Active live Mint/Redeem pool is v1 Gmd2K22W while v2 54LiNv pools seed (0% v2 deposit fee).">
          {MAINNET_V1.label} | v2 pools seeding
        </span>
      </div>

      <div className="topbar-right">
        <button type="button" className="btn-ghost" onClick={onRefresh} disabled={loading}>
          {loading ? 'Syncing...' : 'Refresh RPC'}
        </button>
        <span className={`pill ${isLive ? 'pill-live' : 'pill-warn'}`} data-testid="rpc-status">
          <i className={`dot ${isLive ? 'dot-live' : 'dot-warn'}`} />
          {isLive
            ? `LIVE slot ${telemetry.slot?.toLocaleString('en-US') ?? '?'} / ep ${telemetry.epoch ?? '?'}`
            : `unverified / offline`}
        </span>
      </div>

      <div className="pill-strip" aria-label="Protocol truth badges">
        <span className="pill pill-amber">
          {telemetry.depositFeeBps !== null ? `v1 dep ${(telemetry.depositFeeBps / 100).toFixed(2)}% | v2: 0%` : 'v2 target: 0% dep fee'}
        </span>
        <span className="pill" title="Compare against disclosed 5% web deposit fee (0 to 500 bps depositor-selected on-chain) on reBase.">
          vs reBase disclosed 5% web fee
        </span>
        <span className="pill">
          Toll: {activeToll !== null ? `${activeToll} bps` : 'unverified'}
          {olderBps !== null && newerBps !== null ? ` (old ${olderBps} / new ${newerBps} @ep ${newerEpoch})` : ''}
        </span>
        <span className="pill">
          T22 cap: v2 {V2_TARGET.hardCeilingBps} bps (slot-ref up to 5000 bps MostAggro) | v1 EOA uncapped
        </span>
        <span className="pill" title="Orca AdaptiveFeeTier (unix timestamp; SetAdaptiveFeeConstants resets volatility vars) with protocol share routed via CollectProtocolFeesV2 PDA into burn/POL split.">
          Orca dyn: {V2_TARGET.orcaAdaptiveFeeMinBps} to {V2_TARGET.orcaAdaptiveFeeMaxBps} bps (proto {V2_TARGET.orcaProtocolFeeMinPct} to {V2_TARGET.orcaProtocolFeeMaxPct}%)
        </span>
        <span className="pill">
          Break-even RT: {telemetry.roundTripBreakEvenBps !== null ? fmtBps(telemetry.roundTripBreakEvenBps) : 'unverified'}
        </span>
        <span className="pill pill-muted" title="No live flow-attribution indexer connected in Stage 0 preview. Historical v1 operator toll share was ~85.5%.">
          Flow: {telemetry.operatorVsOrganicSharePct !== null ? `${telemetry.operatorVsOrganicSharePct}% organic` : 'op/organic unverified (hist v1: 85.5% op)'}
        </span>
        <span className="pill pill-red-outline">audits: {V2_TARGET.auditsCount}</span>
        <a
          href={V2_TARGET.leanClientUrl}
          target="_blank"
          rel="noreferrer"
          className="pill pill-amber-outline pill-link"
          title={`Lean env: ${V2_TARGET.leanClientEnv} | 0 SOL | 2 off-chain sigs per claim | First accepted proof: ${V2_TARGET.leanClientFirstProofUrl}`}
        >
          Lean Client: {V2_TARGET.leanClientStatus}
        </a>
        <span className="pill pill-live" title={`Slot ${V2_TARGET.deploySlot} | ${V2_TARGET.elfBytes} B ${V2_TARGET.isa} | SHA-256 ${V2_TARGET.elfSha256} | ProtocolConfig ${V2_TARGET.protocolConfig} | Freeze ${V2_TARGET.freezeSig}`}>
          v2: {shortKey(V2_TARGET.programId, 6)} ({V2_TARGET.isa}, immutable)
        </span>
        <span className="pill pill-live" title={`Orca WhirlpoolsConfig ${V2_TARGET.orcaConfig} handed over to PDA ${V2_TARGET.orcaAuthPda}`}>
          Orca cfg: {shortKey(V2_TARGET.orcaConfig, 5)} to {shortKey(V2_TARGET.orcaAuthPda, 5)}
        </span>
      </div>
    </header>
  )
}
