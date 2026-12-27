import { MAINNET_V1, fmtSol, shortKey } from '../lib/constants'
import type { LiveTelemetrySnapshot } from '../lib/rpc'

interface HeroMetricsProps {
  telemetry: LiveTelemetrySnapshot
}

export function HeroMetrics({ telemetry }: HeroMetricsProps) {
  const nav = telemetry.stakePool?.navSolPerToken ?? null
  const totalSol = telemetry.stakePool ? fmtSol(telemetry.stakePool.totalLamports, 4) : null
  const withdrawableLamports = telemetry.reserveWithdrawableLamports
  const withdrawableSol = withdrawableLamports !== null ? fmtSol(withdrawableLamports, 4) : null
  const grossSol = telemetry.reserveGrossLamports !== null ? fmtSol(telemetry.reserveGrossLamports, 4) : null
  const supply = telemetry.mint ? fmtSol(telemetry.mint.supply, 4) : null
  const withdrawAuthUnset = telemetry.stakePool ? !telemetry.stakePool.solWithdrawAuthoritySet : null
  const feeAuth = telemetry.mint?.transferFeeConfigAuthority ?? null

  return (
    <section className="hero-grid" aria-label="Live reserve and NAV metrics">
      <div className="metric-card metric-primary">
        <div className="metric-label">Live NAV (SOL / toroSOL)</div>
        <div className="metric-big" data-testid="hero-nav">
          {nav !== null ? nav.toFixed(6) : 'offline'}
        </div>
        <div className="metric-sub">
          {telemetry.status === 'live'
            ? `Backing ${totalSol} SOL / Supply ${supply}`
            : `RPC offline: ${telemetry.error ?? 'unverified'}`}
        </div>
      </div>

      <div className="metric-card">
        <div className="metric-label">Withdrawable Reserve</div>
        <div className="metric-val" data-testid="hero-reserve">
          {withdrawableSol !== null ? `${withdrawableSol} SOL` : 'offline'}
        </div>
        <div className="metric-sub mono">
          {withdrawableLamports !== null
            ? `${withdrawableLamports.toLocaleString('en-US')} lamports (gross ${grossSol})`
            : 'Exact rent-adjusted reserve unavailable'}
        </div>
      </div>

      <div className="metric-card">
        <div className="metric-label">Authority Truth</div>
        <div className="metric-val metric-val-sm">
          {telemetry.status === 'live'
            ? feeAuth === MAINNET_V1.operatorEoa
              ? 'v1: EOA 331n | v2: PDA'
              : `on-chain: ${shortKey(feeAuth)}`
            : 'unverified'}
        </div>
        <div className="metric-sub">
          freezeAuth: {telemetry.mint ? (telemetry.mint.freezeAuthority ? shortKey(telemetry.mint.freezeAuthority) : 'None') : 'offline'} | solWithdrawAuth: {withdrawAuthUnset === null ? 'offline' : withdrawAuthUnset ? 'None' : 'SET'} | v2: immutable (None)
        </div>
      </div>
    </section>
  )
}
