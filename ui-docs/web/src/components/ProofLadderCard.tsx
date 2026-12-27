import { useEffect, useState } from 'react'
import { FALLBACK_PROOF_LADDER, parseProofIndex, type ProofLadderData } from '../lib/proofLadder'

export function ProofLadderCard() {
  const [data, setData] = useState<ProofLadderData>(FALLBACK_PROOF_LADDER)
  const [activeLayer, setActiveLayer] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetch('/proof_index.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled) return
        const parsed = parseProofIndex(json)
        if (parsed) {
          setData(parsed)
          setActiveLayer(parsed.layers[0]?.layer ?? 0)
        }
      })
      .catch(() => {
        // Keep honest static fallback summary cleanly.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const selected = data.layers.find((l) => l.layer === activeLayer) ?? data.layers[0]!

  return (
    <section className="panel ladder-panel" aria-label="Five-layer recursive Proof Ladder">
      <div className="panel-head">
        <div className="head-stack">
          <h2>5-Layer Recursive Proof Ladder (Lean 4.36.0)</h2>
          <span className="pill pill-amber-outline">
            {data.source === 'proof_index.json' ? 'live proof_index.json' : 'fallback summary (staged/pending)'}
          </span>
        </div>
        <span className="pill pill-muted">Model proofs only (not bytecode)</span>
      </div>

      <div className="ladder-track" role="tablist" aria-label="Proof dependency layers">
        {data.layers.map((layer, idx) => (
          <div key={layer.layer} className="ladder-step">
            <button
              type="button"
              role="tab"
              aria-selected={selected.layer === layer.layer}
              className={selected.layer === layer.layer ? 'ladder-btn active' : 'ladder-btn'}
              onClick={() => setActiveLayer(layer.layer)}
            >
              <span className="mono ladder-tag">{layer.shortLabel}</span>
              <span className="ladder-title">{layer.title}</span>
              <span className="ladder-status">{layer.status}</span>
            </button>
            {idx < data.layers.length - 1 && (
              <span className="ladder-arrow" aria-hidden="true">
                -&gt;
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="ladder-detail" data-testid="proof-ladder-detail">
        <div className="ladder-detail-head">
          <strong>
            L{selected.layer}: {selected.title}
          </strong>
          <span className="pill pill-muted">Depends on: {selected.dependsOn}</span>
          <span className="pill pill-amber-outline">{selected.status}</span>
        </div>
        <div className="ladder-guarantee">{selected.guarantee}</div>
        <div className="ladder-meta mono">
          <span>
            Bundles: {selected.bundles.length > 0 ? selected.bundles.join(', ') : 'pending'}
          </span>
          <span>Omission: {selected.omission}</span>
        </div>
        {selected.rows.length > 0 && (
          <div className="ladder-rows">
            {selected.rows.slice(0, 6).map((row) => (
              <div key={`${row.bundle}-${row.theorem}`} className="ladder-row">
                <span className="mono ladder-thm">{row.theorem}</span>
                <span className="ladder-sum">{row.summary}</span>
                <span className="mono ladder-omit">{row.omission}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
