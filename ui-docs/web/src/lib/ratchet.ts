// Deterministic slot-time ratchet & decay fee schedule (SlotReferenceFee / EpochFeeMath).
// Preserves real-time slot ratchet/decay mechanics rather than a static fee.

export type PresetKey = 'Chill' | 'Balanced' | 'MostAggro'

export interface RatchetPreset {
  key: PresetKey
  title: string
  t22MinBps: number
  t22MaxBps: number
  t22HardCapBps: number
  maxStepBps: number
  twapWindowSecs: number
  slotRefFastFloorBps: number
  slotRefSlowFloorBps: number
  slotRefFreeFast: number
  slotRefFreeSlow: number
  slotRefCapBps: number
}

export const RATCHET_PRESETS: Record<PresetKey, RatchetPreset> = {
  Chill: {
    key: 'Chill',
    title: 'Chill',
    t22MinBps: 25,
    t22MaxBps: 100,
    t22HardCapBps: 1000,
    maxStepBps: 15,
    twapWindowSecs: 900,
    slotRefFastFloorBps: 2,
    slotRefSlowFloorBps: 1,
    slotRefFreeFast: 1,
    slotRefFreeSlow: 16,
    slotRefCapBps: 500,
  },
  Balanced: {
    key: 'Balanced',
    title: 'Balanced',
    t22MinBps: 50,
    t22MaxBps: 250,
    t22HardCapBps: 1000,
    maxStepBps: 35,
    twapWindowSecs: 300,
    slotRefFastFloorBps: 5,
    slotRefSlowFloorBps: 2,
    slotRefFreeFast: 1,
    slotRefFreeSlow: 16,
    slotRefCapBps: 1500,
  },
  MostAggro: {
    key: 'MostAggro',
    title: 'MostAggro',
    t22MinBps: 150,
    t22MaxBps: 500,
    t22HardCapBps: 1000,
    maxStepBps: 75,
    twapWindowSecs: 120,
    slotRefFastFloorBps: 15,
    slotRefSlowFloorBps: 5,
    slotRefFreeFast: 1,
    slotRefFreeSlow: 16,
    slotRefCapBps: 5000,
  },
}

export const FAST_OWN_MIN = 3
export const MAX_BPS = 10_000

export function quadraticScheduleBps(
  floorBps: number,
  capBps: number,
  freeRefs: number,
  ordinal: number,
): number {
  if (ordinal <= freeRefs) return 0
  const raw = floorBps * ordinal * ordinal
  return Math.min(raw, Math.min(capBps, MAX_BPS))
}

export function evalSlotRatchet(args: {
  preset: RatchetPreset
  globalSlotOrdinal: number
  actorOwnSlotOrdinal: number
  vaultSlotOrdinal: number
  actorSlowWindowOrdinal: number
  quietSlotsElapsed: number
}): {
  fastBps: number
  slowBps: number
  decayedBps: number
  effectiveBps: number
  humanProtected: boolean
} {
  const quieterOwnSlot = Math.min(args.actorOwnSlotOrdinal, args.vaultSlotOrdinal)
  const fastBps =
    quieterOwnSlot >= FAST_OWN_MIN
      ? quadraticScheduleBps(
          args.preset.slotRefFastFloorBps,
          args.preset.slotRefCapBps,
          args.preset.slotRefFreeFast,
          args.globalSlotOrdinal,
        )
      : 0
  const slowBps = quadraticScheduleBps(
    args.preset.slotRefSlowFloorBps,
    args.preset.slotRefCapBps,
    args.preset.slotRefFreeSlow,
    args.actorSlowWindowOrdinal,
  )
  const rawPeak = Math.max(fastBps, slowBps)
  // Illustrative linear time decay over quiet slots (floor at t22MinBps only for epoch T22 lever, 0 for slot-ref toll).
  const decayFactor = Math.max(0, 1 - args.quietSlotsElapsed / 32)
  const decayedBps = Math.round(rawPeak * decayFactor)
  return {
    fastBps,
    slowBps,
    decayedBps,
    effectiveBps: Math.min(args.preset.slotRefCapBps, decayedBps),
    humanProtected: quieterOwnSlot < FAST_OWN_MIN,
  }
}
