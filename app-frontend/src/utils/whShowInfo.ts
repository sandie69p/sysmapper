import type { RopeConnection, WhMass, WhObservedState } from '../types/mapper'

const HOUR = 3_600_000

const TIME_RULES: { pattern: RegExp; state: WhObservedState; minMs: number; maxMs: number }[] = [
  { pattern: /at least another day/i, state: 'fresh', minMs: 24 * HOUR, maxMs: 48 * HOUR },
  { pattern: /beginning to decay|won't last another day|will not last another day/i, state: 'decay', minMs: 4 * HOUR, maxMs: 24 * HOUR },
  { pattern: /end of its natural lifetime/i, state: 'eol', minMs: 1 * HOUR, maxMs: 4 * HOUR },
  { pattern: /verge of dissipation/i, state: 'verge', minMs: 0, maxMs: 1 * HOUR },
]

const MASS_RULES: { pattern: RegExp; mass: WhMass }[] = [
  { pattern: /not yet had its stability significantly disrupted/i, mass: 'fresh' },
  { pattern: /stability reduced/i, mass: 'reduced' },
  { pattern: /verge of collapse/i, mass: 'critical' },
]

export interface ParsedWhShowInfo {
  observedState?: WhObservedState
  minMs?: number
  maxMs?: number
  mass?: WhMass
  whCode?: string
}

export function parseWhShowInfo(rawText: string): ParsedWhShowInfo {
  const result: ParsedWhShowInfo = {}

  for (const rule of TIME_RULES) {
    if (rule.pattern.test(rawText)) {
      result.observedState = rule.state
      result.minMs = rule.minMs
      result.maxMs = rule.maxMs
      break
    }
  }

  for (const rule of MASS_RULES) {
    if (rule.pattern.test(rawText)) {
      result.mass = rule.mass
      break
    }
  }

  const codeMatch = rawText.match(/\b([A-Z]\d{3})\b/)
  if (codeMatch) result.whCode = codeMatch[1]

  return result
}

export function applyWhShowInfo(edge: RopeConnection, rawText: string, now = Date.now()): RopeConnection {
  const parsed = parseWhShowInfo(rawText)
  let minExpiresAt = edge.minExpiresAt
  let maxExpiresAt = edge.maxExpiresAt
  let observedState = edge.observedState
  let lifetime = edge.lifetime

  if (parsed.observedState && parsed.minMs !== undefined && parsed.maxMs !== undefined) {
    const obsA = now + parsed.minMs
    const obsB = now + parsed.maxMs
    const nextA = Math.max(edge.minExpiresAt ?? 0, obsA)
    const nextB = Math.min(edge.maxExpiresAt ?? Infinity, obsB)

    if (nextA > nextB) {
      minExpiresAt = obsA
      maxExpiresAt = obsB
    } else {
      minExpiresAt = nextA
      maxExpiresAt = nextB
    }

    observedState = parsed.observedState
    lifetime = parsed.observedState === 'eol' || parsed.observedState === 'verge' ? 'eol' : 'normal'
  }

  return {
    ...edge,
    minExpiresAt,
    maxExpiresAt,
    lastObsAt: now,
    observedState,
    lifetime,
    mass: parsed.mass ?? edge.mass,
    whCode: parsed.whCode ?? edge.whCode,
  }
}

export function formatRemainingMs(ms: number): string {
  if (ms <= 0) return '0m'
  const totalMin = Math.floor(ms / 60_000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export interface WhMassSpec {
  totalTonnes: number
  maxJumpTonnes: number
}

export const WH_MASS_CATALOG: Record<string, WhMassSpec> = {
  A009: { totalTonnes: 1_000_000, maxJumpTonnes: 5_000 },
  A239: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  B041: { totalTonnes: 3_000_000, maxJumpTonnes: 1_000_000 },
  B274: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  B449: { totalTonnes: 2_000_000, maxJumpTonnes: 1_000_000 },
  B520: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  C140: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  C247: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  C248: { totalTonnes: 3_000_000, maxJumpTonnes: 1_800_000 },
  C391: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  D382: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  D792: { totalTonnes: 3_000_000, maxJumpTonnes: 1_000_000 },
  D845: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  E004: { totalTonnes: 500_000, maxJumpTonnes: 5_000 },
  E175: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  E545: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  F135: { totalTonnes: 750_000, maxJumpTonnes: 300_000 },
  H296: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  H900: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  J244: { totalTonnes: 1_000_000, maxJumpTonnes: 62_000 },
  K346: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  L005: { totalTonnes: 500_000, maxJumpTonnes: 5_000 },
  M001: { totalTonnes: 500_000, maxJumpTonnes: 5_000 },
  M555: { totalTonnes: 3_000_000, maxJumpTonnes: 1_000_000 },
  N062: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  N110: { totalTonnes: 1_000_000, maxJumpTonnes: 62_000 },
  N432: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  N766: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  N944: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  O477: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  Q003: { totalTonnes: 500_000, maxJumpTonnes: 5_000 },
  R474: { totalTonnes: 3_000_000, maxJumpTonnes: 300_000 },
  S047: { totalTonnes: 500_000, maxJumpTonnes: 62_000 },
  S199: { totalTonnes: 3_000_000, maxJumpTonnes: 1_000_000 },
  U210: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  V301: { totalTonnes: 500_000, maxJumpTonnes: 62_000 },
  V753: { totalTonnes: 3_000_000, maxJumpTonnes: 1_800_000 },
  X877: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  Y683: { totalTonnes: 2_000_000, maxJumpTonnes: 300_000 },
  Z142: { totalTonnes: 3_000_000, maxJumpTonnes: 1_350_000 },
  Z647: { totalTonnes: 500_000, maxJumpTonnes: 62_000 },
  Z971: { totalTonnes: 500_000, maxJumpTonnes: 62_000 },
}

export interface RemainingMassEstimate {
  minTonnes: number | null
  maxTonnes: number | null
  maxJumpTonnes: number | null
  qualitativePct: string
}

const QUALITATIVE_PCT: Record<WhMass, string> = {
  fresh: '> 50%',
  reduced: '10% – 50%',
  critical: '< 10%',
}

const MASS_BOUNDS: Record<WhMass, [number, number]> = {
  fresh: [0.5, 1.1],
  reduced: [0.1, 0.5],
  critical: [0, 0.1],
}

export function estimateRemainingMass(
  whCode: string | null | undefined,
  massState: WhMass,
): RemainingMassEstimate {
  const qualitativePct = QUALITATIVE_PCT[massState]
  const code = whCode?.trim().toUpperCase()
  if (!code || code === 'K162') {
    return { minTonnes: null, maxTonnes: null, maxJumpTonnes: null, qualitativePct }
  }
  const spec = WH_MASS_CATALOG[code]
  if (!spec) {
    return { minTonnes: null, maxTonnes: null, maxJumpTonnes: null, qualitativePct }
  }
  const [lowFactor, highFactor] = MASS_BOUNDS[massState]
  return {
    minTonnes: Math.round(spec.totalTonnes * lowFactor),
    maxTonnes: Math.round(spec.totalTonnes * highFactor),
    maxJumpTonnes: spec.maxJumpTonnes,
    qualitativePct,
  }
}

export function formatTonnes(tonnes: number): string {
  return `${tonnes.toLocaleString('en-US')} t`
}
