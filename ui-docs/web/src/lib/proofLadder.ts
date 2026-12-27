// Compact 5-layer recursive Proof Ladder loader + honest static fallback.
// Reads /proof_index.json when present; falls back cleanly to staged/pending summary.
// Never claims signed Lean Client receipts or sBPF bytecode equivalence.

export interface ProofRow {
  theorem: string
  summary: string
  bundle: string
  omission: string
}

export interface ProofLayer {
  layer: number
  title: string
  shortLabel: string
  dependsOn: string
  guarantee: string
  status: 'staged/pending' | 'draft' | 'signed'
  bundles: string[]
  omission: string
  rows: ProofRow[]
}

export interface ProofLadderData {
  source: 'proof_index.json' | 'fallback'
  leanVersion: string
  scopeNote: string
  layers: ProofLayer[]
}

export const FALLBACK_PROOF_LADDER: ProofLadderData = {
  source: 'fallback',
  leanVersion: 'leanprover/lean4:v4.36.0',
  scopeNote: 'Model proofs only (not compiled sBPF bytecode). Lean Client status: staged/pending.',
  layers: [
    {
      layer: 0,
      title: 'Exact Arithmetic & Extremes',
      shortLabel: 'L0 Math',
      dependsOn: 'Lean Std only (no Mathlib)',
      guarantee: 'Integer/rational bounds hold at 0, 1, u64::MAX, u128::MAX, and floor rounding.',
      status: 'staged/pending',
      bundles: ['proofs/stage0_fee_math_and_nav'],
      omission: 'Mathematical model only; excludes sBPF register/CU limits.',
      rows: [
        {
          theorem: 'stage0_fee_math_and_nav',
          summary: 'Fee ceiling, burn/POL conservation, floor-rounding safety, and NAV invariants.',
          bundle: 'proofs/stage0_fee_math_and_nav',
          omission: 'No compiled program.so equivalence claim.',
        },
      ],
    },
    {
      layer: 1,
      title: 'Slot Ratchet & Orca Fee Knobs',
      shortLabel: 'L1 Fees',
      dependsOn: 'L0 Math',
      guarantee: 'Slot ratchet/decay and Orca 0..60,000 / 0..2,500 knobs stay inside hard caps.',
      status: 'staged/pending',
      bundles: ['proofs/stage0_slot_ref_and_fee_levers'],
      omission: 'Does not model external Orca admin feature flags or unix clock drift.',
      rows: [
        {
          theorem: 'stage0_slot_ref_and_fee_levers',
          summary: 'Deterministic SlotReferenceFee ramp/decay, epoch lag, and Orca dynamic caps.',
          bundle: 'proofs/stage0_slot_ref_and_fee_levers',
          omission: 'SetAdaptiveFeeConstants uses unix timestamp and resets volatility.',
        },
      ],
    },
    {
      layer: 2,
      title: 'Sovereign-State & Capacity Extremes',
      shortLabel: 'L2 Bounds',
      dependsOn: 'L0 + L1',
      guarantee: 'Empty vaults, dust, capacity 0/1/u64::MAX, and authority=None stay safe.',
      status: 'staged/pending',
      bundles: ['proofs/stage0_extremes_and_capacity'],
      omission: 'Assumes StakePool/T22 account layouts match runtime decoders.',
      rows: [
        {
          theorem: 'stage0_extremes_and_capacity',
          summary: 'Zero-reserve, last-exit dust, mint_capacity boundaries, and PDA-only lock.',
          bundle: 'proofs/stage0_extremes_and_capacity',
          omission: 'No CPI-level Solana runtime failure modeling.',
        },
      ],
    },
    {
      layer: 3,
      title: 'Inductive State Reachability',
      shortLabel: 'L3 Steps',
      dependsOn: 'L0 + L1 + L2',
      guarantee: 'Conservation and authority locks hold recursively across arbitrary call sequences.',
      status: 'staged/pending',
      bundles: ['proofs/stage0_clmm_and_sanctum', 'proofs/stage0_keeper_inventory'],
      omission: 'Does not prove external DEX price paths or validator slashing events.',
      rows: [
        {
          theorem: 'stage0_clmm_and_sanctum',
          summary: 'CLMM/StakePool reserve and deadzone step invariants.',
          bundle: 'proofs/stage0_clmm_and_sanctum',
          omission: 'Off-chain model; pool ticks idealized.',
        },
        {
          theorem: 'stage0_keeper_inventory',
          summary: 'Permissionless keeper inventory and bounded step transitions.',
          bundle: 'proofs/stage0_keeper_inventory',
          omission: 'Does not guarantee external searcher fills.',
        },
      ],
    },
    {
      layer: 4,
      title: 'Multifamily Complete-Graph Induction',
      shortLabel: 'L4 Graph',
      dependsOn: 'L0..L3',
      guarantee: 'P, V, T, B, fixed-mean UP, fixed-spread DOWN, strict G(v) gate, and NetLedger.',
      status: 'staged/pending',
      bundles: ['proofs/stage1_cascades_model'],
      omission: 'First-order O(f^2) model; gross burn yield is not consolidated net profit.',
      rows: [
        {
          theorem: 'stage1_cascades_model',
          summary: 'Complete-graph cascade scaling, unequal families, literal-addition boundary.',
          bundle: 'proofs/stage1_cascades_model',
          omission: 'Feasible schedule only, not global arb optimality. Full Mathlib repo linked separately.',
        },
      ],
    },
  ],
}

export function parseProofIndex(raw: unknown): ProofLadderData | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const rawLayers = Array.isArray(obj.layers) ? obj.layers : null
  if (!rawLayers || rawLayers.length === 0) return null

  const layers: ProofLayer[] = []
  for (let i = 0; i < rawLayers.length; i++) {
    const item = rawLayers[i]
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const layerNum = typeof rec.layer === 'number' ? rec.layer : i
    const title = typeof rec.title === 'string' ? rec.title : `Layer ${layerNum}`
    const guarantee =
      typeof rec.guarantee === 'string'
        ? rec.guarantee
        : typeof rec.summary === 'string'
          ? rec.summary
          : 'See proof bundle manifest.'
    const omission =
      typeof rec.omission === 'string' ? rec.omission : 'Model proof only; not bytecode equivalence.'
    const rawRows = Array.isArray(rec.rows)
      ? rec.rows
      : Array.isArray(rec.theorems)
        ? rec.theorems
        : []
    const rows: ProofRow[] = rawRows
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => ({
        theorem: typeof r.theorem === 'string' ? r.theorem : typeof r.name === 'string' ? r.name : 'theorem',
        summary: typeof r.summary === 'string' ? r.summary : typeof r.plain === 'string' ? r.plain : '',
        bundle: typeof r.bundle === 'string' ? r.bundle : typeof r.path === 'string' ? r.path : '',
        omission: typeof r.omission === 'string' ? r.omission : omission,
      }))
    const bundles = Array.isArray(rec.bundles)
      ? rec.bundles.filter((b): b is string => typeof b === 'string')
      : [...new Set(rows.map((r) => r.bundle).filter(Boolean))]
    layers.push({
      layer: layerNum,
      title,
      shortLabel: typeof rec.shortLabel === 'string' ? rec.shortLabel : `L${layerNum}`,
      dependsOn: typeof rec.dependsOn === 'string' ? rec.dependsOn : layerNum === 0 ? 'Lean Std' : `L0..L${layerNum - 1}`,
      guarantee,
      status: rec.status === 'signed' ? 'signed' : rec.status === 'draft' ? 'draft' : 'staged/pending',
      bundles,
      omission,
      rows,
    })
  }
  if (layers.length === 0) return null
  return {
    source: 'proof_index.json',
    leanVersion: typeof obj.leanVersion === 'string' ? obj.leanVersion : 'leanprover/lean4:v4.36.0',
    scopeNote:
      typeof obj.scopeNote === 'string'
        ? obj.scopeNote
        : 'Model proofs only (not compiled sBPF bytecode).',
    layers: layers.sort((a, b) => a.layer - b.layer),
  }
}
