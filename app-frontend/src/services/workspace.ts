export type MapScopeType = 'PERSONAL' | 'CORP' | 'ALLIANCE' | 'CUSTOM'

export interface MapWorkspace {
  id: string
  name: string
  ownerCharacterId: number
  scopeType: MapScopeType
  scopeId: string
  createdAt?: number
}

export interface CustomGroup {
  id: string
  name: string
  ownerCharacterId: number
  inviteCode: string
  createdAt?: number
}

export async function fetchAccessibleMaps(characterId: number): Promise<MapWorkspace[]> {
  const res = await fetch(`/api/maps?characterId=${encodeURIComponent(characterId)}`)
  if (!res.ok) throw new Error(`Errore caricamento mappe (${res.status})`)
  return (await res.json()) as MapWorkspace[]
}

export async function createMapWorkspace(params: {
  name: string
  ownerCharacterId: number
  scopeType: MapScopeType
  scopeId?: string
}): Promise<MapWorkspace> {
  const res = await fetch('/api/maps', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore creazione mappa (${res.status})`)
  }
  return (await res.json()) as MapWorkspace
}

export async function fetchCharacterGroups(characterId: number): Promise<CustomGroup[]> {
  const res = await fetch(`/api/groups?characterId=${encodeURIComponent(characterId)}`)
  if (!res.ok) throw new Error(`Errore caricamento gruppi (${res.status})`)
  return (await res.json()) as CustomGroup[]
}

export async function createCustomGroup(params: {
  name: string
  ownerCharacterId: number
}): Promise<CustomGroup> {
  const res = await fetch('/api/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore creazione gruppo (${res.status})`)
  }
  return (await res.json()) as CustomGroup
}

export async function joinCustomGroup(params: {
  inviteCode: string
  characterId: number
}): Promise<CustomGroup> {
  const res = await fetch('/api/groups/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Codice invito non valido (${res.status})`)
  }
  return (await res.json()) as CustomGroup
}

export async function setCharacterActiveMap(characterId: number, activeMapId: string): Promise<void> {
  const res = await fetch(`/api/tracker/characters/${encodeURIComponent(characterId)}/active-map`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activeMapId }),
  })
  if (!res.ok) throw new Error(`Errore aggiornamento mappa attiva (${res.status})`)
}
