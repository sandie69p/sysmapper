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
