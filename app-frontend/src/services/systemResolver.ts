import type { ResolvedSystem } from '../types/eve'
import type { SystemClass } from '../types/mapper'

const ESI_BASE = 'https://esi.evetech.net/latest'
const systemCache = new Map<number, ResolvedSystem>()

function inferClassFromEsi(solarSystemId: number, name: string, securityStatus: number): SystemClass {
  if (name.toLowerCase() === 'thera') return 'thera'
  if (solarSystemId >= 31_000_000 && solarSystemId < 32_000_000) return 'c3'
  if (securityStatus >= 0.45) return 'hs'
  if (securityStatus > 0.0) return 'ls'
  return 'ns'
}

export async function resolveSystemById(solarSystemId: number): Promise<ResolvedSystem> {
  const cached = systemCache.get(solarSystemId)
  if (cached) return cached

  try {
    const dbRes = await fetch(`/api/systems/by-id?id=${solarSystemId}`)
    if (dbRes.ok) {
      const fromDb = (await dbRes.json()) as ResolvedSystem | null
      if (fromDb) {
        systemCache.set(solarSystemId, fromDb)
        return fromDb
      }
    }
  } catch {
    // Fallback to ESI if local DB endpoint is unavailable
  }

  const res = await fetch(`${ESI_BASE}/universe/systems/${solarSystemId}/`)
  if (!res.ok) throw new Error(`ESI universe system error (${res.status})`)
  const data = (await res.json()) as { name: string; security_status: number }

  const resolved: ResolvedSystem = {
    solarSystemId,
    name: data.name,
    systemClass: inferClassFromEsi(solarSystemId, data.name, data.security_status),
    securityStatus: data.security_status,
  }
  systemCache.set(solarSystemId, resolved)
  return resolved
}

export async function resolveSystemByName(name: string): Promise<ResolvedSystem | null> {
  const clean = name.trim()
  if (!clean) return null
  try {
    const res = await fetch(`/api/systems/by-name?name=${encodeURIComponent(clean)}`)
    if (!res.ok) return null
    return (await res.json()) as ResolvedSystem | null
  } catch {
    return null
  }
}

export async function checkStargateLink(sysIdA?: number, sysIdB?: number): Promise<boolean> {
  if (!sysIdA || !sysIdB || sysIdA === sysIdB) return false
  try {
    const res = await fetch(`/api/systems/has-gate?a=${sysIdA}&b=${sysIdB}`)
    if (!res.ok) return false
    const data = (await res.json()) as { isStargate?: boolean }
    return Boolean(data.isStargate)
  } catch {
    return false
  }
}

export async function searchSystemsByName(query: string): Promise<ResolvedSystem[]> {
  const clean = query.trim()
  if (clean.length < 2) return []
  try {
    const res = await fetch(`/api/systems/search?q=${encodeURIComponent(clean)}`)
    if (!res.ok) return []
    return (await res.json()) as ResolvedSystem[]
  } catch {
    return []
  }
}
