import { useMemo, useState } from 'react'
import { RATCHET_PRESETS, evalSlotRatchet, type PresetKey } from '../lib/ratchet'

export function RatchetStrip() {
  const [presetKey, setPresetKey] = useState<PresetKey>('Balanced')
  const [globalOrd, setGlobalOrd] = useState(5)
  const [ownOrd, setOwnOrd] = useState(3)
  const [quietSlots, setQuietSlots] = useState(4)

  const preset = RATCHET_PRESETS[presetKey]
  const res = useMemo(
    () =>
      evalSlotRatchet({
        preset,
        globalSlotOrdinal: globalOrd,
        actorOwnSlotOrdinal: ownOrd,
        vaultSlotOrdinal: ownOrd,
        actorSlowWindowOrdinal: globalOrd + 12,
        quietSlotsElapsed: quietSlots,
      }),
    [preset, globalOrd, ownOrd, quietSlots],
  )

  return (
    <section className="panel ratchet-panel" aria-label="Slot-time toll ratchet and decay">
      <div className="panel-head">
        <h2>Deterministic Slot Ratchet &amp; Decay (SlotReferenceFee / EpochFeeMath)</h2>
        <div className="seg">
          {(['Chill', 'Balanced', 'MostAggro'] as PresetKey[]).map((k) => (
            <button
              key={k}
              type="button"
              className={presetKey === k ? 'seg-btn active' : 'seg-btn'}
              onClick={() => setPresetKey(k)}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="ratchet-grid">
        <div className="ratchet-stat">
          <span className="metric-label">Effective Ratchet Toll</span>
          <span className="metric-val mono">{res.effectiveBps} bps</span>
          <span className="metric-sub">
            {res.humanProtected ? 'human protected (<3 own-slot hits)' : `fast ${res.fastBps} / slow ${res.slowBps} bps`}
          </span>
        </div>

        <label className="slider-box">
          <span>Slot hits: <strong className="mono">{globalOrd}</strong></span>
          <input type="range" min={1} max={18} value={globalOrd} onChange={(e) => setGlobalOrd(Number(e.target.value))} />
        </label>

        <label className="slider-box">
          <span>Actor own-slot: <strong className="mono">{ownOrd}</strong></span>
          <input type="range" min={1} max={8} value={ownOrd} onChange={(e) => setOwnOrd(Number(e.target.value))} />
        </label>

        <label className="slider-box">
          <span>Quiet slots decay: <strong className="mono">{quietSlots}</strong></span>
          <input type="range" min={0} max={32} value={quietSlots} onChange={(e) => setQuietSlots(Number(e.target.value))} />
        </label>

        <div className="ratchet-bounds mono">
          <span>T22 band: {preset.t22MinBps} to {preset.t22MaxBps} bps (cap {preset.t22HardCapBps})</span>
          <span>Slot-ref cap: {preset.slotRefCapBps} bps | Step: {preset.maxStepBps}/{preset.twapWindowSecs}s</span>
          <span>Orca Adaptive: 0 to 600 bps | Proto: 0 to 25% (PDA)</span>
        </div>
      </div>
    </section>
  )
}
