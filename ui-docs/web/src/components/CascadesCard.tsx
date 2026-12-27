import { useMemo, useState } from 'react'
import {
  computeEqualCascade,
  computeUnequalCascade,
  evalLiteralAddition,
  parseSizesCsv,
  type ComparisonMode,
} from '../lib/cascades'
import { VENUE_COMPAT } from '../lib/constants'

const M_PRESETS = [2, 3, 4, 8, 16] as const

export function CascadesCard() {
  const [M, setM] = useState(3)
  const [n, setN] = useState(2)
  const [L, setL] = useState(1000)
  const [kappa, setKappa] = useState(4)
  const [fPpm, setFPpm] = useState(1) // 1e-6 stipulated default in cascades.md
  const [shockPct, setShockPct] = useState(5) // 0.05 log-price scale
  const [mode, setMode] = useState<ComparisonMode>('fixed_mean')
  const [newShockPct, setNewShockPct] = useState(10)
  const [unequalOn, setUnequalOn] = useState(false)
  const [sizesCsv, setSizesCsv] = useState('3, 3, 2')

  const f = fPpm * 1e-6
  const shockParam = shockPct / 100
  const v = newShockPct / 100

  const eq = useMemo(
    () => computeEqualCascade({ M, n, L, kappa, f, shockParam, mode }),
    [M, n, L, kappa, f, shockParam, mode],
  )

  const gate = useMemo(
    () => evalLiteralAddition({ shocks: eq.shocks, v, n, L, kappa, f }),
    [eq.shocks, v, n, L, kappa, f],
  )

  const unequalSizes = useMemo(
    () => parseSizesCsv(sizesCsv, M, n + 1),
    [sizesCsv, M, n],
  )
  const uneq = useMemo(
    () =>
      computeUnequalCascade({
        sizes: unequalSizes,
        shocks: unequalSizes.map((_, i) =>
          unequalSizes.length > 1 ? -eq.width / 2 + (eq.width * i) / (unequalSizes.length - 1) : 0,
        ),
        L,
        kappa,
        f,
      }),
    [unequalSizes, eq.width, L, kappa, f],
  )

  const curveMean = useMemo(
    () =>
      M_PRESETS.map((mVal) =>
        computeEqualCascade({ M: mVal, n, L, kappa, f, shockParam, mode: 'fixed_mean' }).normYield,
      ),
    [n, L, kappa, f, shockParam],
  )
  const curveSpread = useMemo(
    () =>
      M_PRESETS.map((mVal) =>
        computeEqualCascade({ M: mVal, n, L, kappa, f, shockParam, mode: 'fixed_spread' }).normYield,
      ),
    [n, L, kappa, f, shockParam],
  )

  const maxY = Math.max(...curveMean, ...curveSpread, (4 * n) / (n + 1), 0.1) * 1.1
  const toPts = (vals: number[]) =>
    vals
      .map((val, idx) => {
        const x = 18 + (idx * 244) / (vals.length - 1)
        const y = 78 - (val / maxY) * 66
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  const active = unequalOn ? uneq : eq
  const yieldBps = active.Kpool > 0 ? (active.B / active.Kpool) * 10_000 : 0

  return (
    <section className="panel cascades-panel" aria-label="Stage 1 and 2 cascades yield and longtail gate">
      <div className="panel-head">
        <div className="head-stack">
          <h2>Stage 1/2 Cascade Yield &amp; Longtail Gate (cascades.md)</h2>
          <span className="pill pill-muted">Gross burn yield != net profit | Model proof only</span>
        </div>
        <div className="seg" role="tablist" aria-label="Shock comparison mode">
          <button
            type="button"
            className={mode === 'fixed_mean' ? 'seg-btn active up-accent' : 'seg-btn'}
            onClick={() => setMode('fixed_mean')}
          >
            Fixed Mean (UP)
          </button>
          <button
            type="button"
            className={mode === 'fixed_spread' ? 'seg-btn active down-accent' : 'seg-btn'}
            onClick={() => setMode('fixed_spread')}
          >
            Fixed Spread (DOWN)
          </button>
        </div>
      </div>

      <div className="cascade-top">
        <div className="preset-bar">
          <span className="field-label">Families M:</span>
          {M_PRESETS.map((val) => (
            <button
              key={val}
              type="button"
              className={M === val ? 'chip active' : 'chip'}
              onClick={() => setM(val)}
            >
              {val}
            </button>
          ))}
          <label className="inline-opt unequal-toggle">
            <input
              type="checkbox"
              checked={unequalOn}
              onChange={(e) => setUnequalOn(e.target.checked)}
            />
            Unequal sizes
          </label>
        </div>

        <div className="dual-readout">
          <span className={`pill ${mode === 'fixed_mean' ? 'pill-green' : 'pill-muted'}`}>
            Fixed mean: {curveMean[M_PRESETS.indexOf(M as typeof M_PRESETS[number])]?.toFixed(3) ?? eq.normYield.toFixed(3)} to {((4 * n) / (n + 1)).toFixed(3)}
          </span>
          <span className={`pill ${mode === 'fixed_spread' ? 'pill-red' : 'pill-muted'}`}>
            Fixed spread: {curveSpread[0]?.toFixed(3)} down to {curveSpread[curveSpread.length - 1]?.toFixed(3)}
          </span>
        </div>
      </div>

      <div className="cascade-grid">
        <div className="sliders-col">
          <label className="slider-box">
            <span>Families M: <strong className="mono">{M}</strong></span>
            <input type="range" min={2} max={16} value={M} onChange={(e) => setM(Number(e.target.value))} />
          </label>
          <label className="slider-box">
            <span>Wrappers/family n (m={n + 1}): <strong className="mono">{n}</strong></span>
            <input type="range" min={1} max={6} value={n} onChange={(e) => setN(Number(e.target.value))} />
          </label>
          <label className="slider-box">
            <span>Pool capital L: <strong className="mono">${L.toLocaleString('en-US')}</strong></span>
            <input type="range" min={100} max={25000} step={100} value={L} onChange={(e) => setL(Number(e.target.value))} />
          </label>
          <label className="slider-box">
            <span>CLMM depth kappa (D/L): <strong className="mono">{kappa}x</strong></span>
            <input type="range" min={1} max={20} step={0.5} value={kappa} onChange={(e) => setKappa(Number(e.target.value))} />
          </label>
          <label className="slider-box">
            <span>Burn rate f: <strong className="mono">{fPpm} ppm ({(f * 10000).toFixed(2)} bps)</strong></span>
            <input type="range" min={1} max={500} value={fPpm} onChange={(e) => setFPpm(Number(e.target.value))} />
          </label>
          <label className="slider-box">
            <span>{mode === 'fixed_mean' ? 'Mean shock mu' : 'Outer spread eps'}: <strong className="mono">{shockPct}%</strong></span>
            <input type="range" min={1} max={30} value={shockPct} onChange={(e) => setShockPct(Number(e.target.value))} />
          </label>
          {unequalOn && (
            <label className="slider-box full-span">
              <span>Family asset counts m_a (incl. original):</span>
              <input
                type="text"
                value={sizesCsv}
                onChange={(e) => setSizesCsv(e.target.value)}
                className="text-input mono"
                placeholder="e.g. 3, 3, 2"
              />
            </label>
          )}
        </div>

        <div className="cascade-visual">
          <svg viewBox="0 0 280 96" className="spark-svg" role="img" aria-label="Normalized gross yield comparison curve">
            <line x1="18" y1="78" x2="262" y2="78" stroke="#2a2620" strokeWidth="1" />
            <polyline fill="none" stroke="#22c55e" strokeWidth="2.5" points={toPts(curveMean)} />
            <polyline fill="none" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="4 3" points={toPts(curveSpread)} />
            {M_PRESETS.map((lbl, i) => {
              const x = 18 + (i * 244) / (M_PRESETS.length - 1)
              return (
                <text key={lbl} x={x} y={91} textAnchor="middle" fill="#8f8879" fontSize="9">
                  M={lbl}
                </text>
              )
            })}
            <text x="20" y="13" fill="#22c55e" fontSize="9">Fixed mean UP</text>
            <text x="168" y="13" fill="#ef4444" fontSize="9">Fixed spread DOWN</text>
          </svg>

          <div className="kpi-mini-grid mono">
            <div>
              <span>Pools P</span>
              <strong>{active.P.toLocaleString('en-US')}</strong>
            </div>
            <div>
              <span>K_pool</span>
              <strong>${active.Kpool.toLocaleString('en-US', { maximumFractionDigits: 0 })}</strong>
            </div>
            <div>
              <span>Turnover V</span>
              <strong>${active.V.toLocaleString('en-US', { maximumFractionDigits: 1 })}</strong>
            </div>
            <div>
              <span>Taxable T</span>
              <strong>${active.T.toLocaleString('en-US', { maximumFractionDigits: 1 })}</strong>
            </div>
            <div>
              <span>Linear B</span>
              <strong>${active.B.toExponential(2)}</strong>
            </div>
            <div>
              <span>Gross Y</span>
              <strong>{yieldBps.toFixed(4)} bps</strong>
            </div>
            <div>
              <span>Est. Rent</span>
              <strong>{active.estimatedPoolRentSol.toFixed(2)} SOL</strong>
            </div>
            <div>
              <span>Norm Y</span>
              <strong>{unequalOn ? 'custom' : eq.normYield.toFixed(3)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="gate-box" data-testid="literal-gate">
        <div className="gate-head">
          <div className="head-stack">
            <span className="field-label">Literal-Addition Test: G(v) &gt; S_M * (2mM + m - 1) / (M * (mM - 1))</span>
            <span className="mono disc-sub">
              G(v)={gate.G_v.toFixed(4)} vs threshold={gate.threshold.toFixed(4)} ({(gate.ratio * 100).toFixed(1)}%) | +{gate.deltaPools} pools | +${gate.deltaCapital.toLocaleString('en-US')} cap | +{gate.deltaRentSol.toFixed(2)} SOL rent
            </span>
          </div>
          <span className={`gate-badge ${gate.passes ? 'gate-pass' : 'gate-fail'}`} data-testid="gate-badge">
            {gate.passes ? 'GREEN: PASS' : 'RED: FAIL'}
          </span>
        </div>
        <label className="slider-box gate-slider">
          <span>
            Candidate family shock v: <strong className="mono">{newShockPct}%</strong> (far from median passes; near median dilutes)
          </span>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={newShockPct}
            onChange={(e) => setNewShockPct(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="caveat-row">
        <div className="head-stack">
          <span
            className="pill pill-amber-outline"
            data-testid="sidepool-detector"
            title="Honest market-structure defense per Kingmakers.md (gist d188f1d24a0265c2ed533347cbcae47a): recurring 79% to 99% fee-tier side-pool LP doubled graduation odds (5.6% to 12.0%, N=181,768 launches) with unbounded retail loss on graduated charts."
          >
            Side-Pool / Rig Detector: unverified (awaiting keeper indexer | flags &gt;=50% and 79 to 99% fee tiers)
          </span>
          <span className="pill pill-muted">
            Attribution: organic LP vs recurring high-fee side-pool LP | Ref: Kingmakers.md (d188f1d2) + cascades.md (6979b7e4)
          </span>
        </div>
        <span className="caveat-text">
          Net-ledger caveat: B = f*T + O(f^2) is first-order gross burn yield on pool capital only (not consolidated net profit). Excludes backing funding, external price drift, LVR/arb extraction, full shock/return cycle, and range exhaustion. Feasible schedule, not proven global arb optimality. Native Token-2022 stays primary; no classic-SPL downgrade.
        </span>
        <div className="venue-pills">
          {VENUE_COMPAT.map((v) => (
            <span key={v.venue} className={`pill ${v.token2022 ? 'pill-green' : 'pill-muted'}`}>
              {v.venue}: {v.token2022 ? 'T22 OK' : 'SPL only'}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
