export type MapScopeType = 'PERSONAL' | 'CORP' | 'ALLIANCE' | 'CUSTOM'

export interface MapWorkspace {
  id: string
  name: string
  ownerCharacterId: number
  scopeType: MapScopeType
  scopeId: string
  groupName?: string
  trackKSpaceGates?: boolean
  canDelete?: boolean
  createdAt?: number
}

export interface CustomGroup {
  id: string
  name: string
  ownerCharacterId: number
  inviteCode: string
  canCreateMaps?: boolean
  createdAt?: number
}

export interface MapCreationScopes {
  personal: boolean
  corp: boolean
  alliance: boolean
}

export interface MapCleaner {
  mapId: string
  characterId: number
  characterName: string
  grantedByCharacterId: number
}

export interface MapPermissionEntry {
  mapId: string
  characterId: number
  characterName: string
  canView: boolean
  canMap: boolean
  canClear: boolean
  grantedByCharacterId: number
}

export interface MapPermissions {
  canView: boolean
  canMap: boolean
  canClear: boolean
  canDelete?: boolean
  canManagePermissions: boolean
  permissions: MapPermissionEntry[]
  cleaners: MapCleaner[]
}

export async function fetchAccessibleMaps(characterId: number | null): Promise<MapWorkspace[]> {
  const qs = characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''
  const res = await fetch(`/api/maps${qs}`)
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

export async function fetchMapPermissions(mapId: string, characterId: number | null): Promise<MapPermissions> {
  const qs = characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''
  const res = await fetch(`/api/maps/${encodeURIComponent(mapId)}/permissions${qs}`)
  if (!res.ok) {
    const isPersonal = mapId === 'default' || mapId.startsWith('personal:')
    return {
      canView: isPersonal,
      canMap: isPersonal,
      canClear: isPersonal,
      canManagePermissions: false,
      permissions: [],
      cleaners: [],
    }
  }
  return (await res.json()) as MapPermissions
}

export async function upsertMapPermission(
  mapId: string,
  params: {
    grantedByCharacterId: number
    characterName?: string
    characterId?: number
    canView: boolean
    canMap: boolean
    canClear: boolean
  },
): Promise<MapPermissionEntry> {
  const res = await fetch(`/api/maps/${encodeURIComponent(mapId)}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore salvataggio permessi (${res.status})`)
  }
  return (await res.json()) as MapPermissionEntry
}

export async function deleteMapPermission(
  mapId: string,
  characterId: number,
  requesterCharacterId: number,
): Promise<void> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/permissions/${encodeURIComponent(characterId)}?requesterCharacterId=${encodeURIComponent(requesterCharacterId)}`,
    { method: 'DELETE' },
  )
  if (!res.ok) {
    throw new Error(`Errore rimozione permesso (${res.status})`)
  }
}

export async function addMapCleaner(
  mapId: string,
  params: { grantedByCharacterId: number; characterName?: string; characterId?: number },
): Promise<MapCleaner> {
  const res = await fetch(`/api/maps/${encodeURIComponent(mapId)}/cleaners`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore aggiunta permesso (${res.status})`)
  }
  return (await res.json()) as MapCleaner
}

export async function removeMapCleaner(
  mapId: string,
  characterId: number,
  requesterCharacterId: number,
): Promise<void> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/cleaners/${encodeURIComponent(characterId)}?requesterCharacterId=${encodeURIComponent(requesterCharacterId)}`,
    { method: 'DELETE' },
  )
  if (!res.ok) {
    throw new Error(`Errore rimozione permesso (${res.status})`)
  }
}

export async function deleteMapWorkspace(mapId: string, characterId: number): Promise<void> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}?characterId=${encodeURIComponent(characterId)}`,
    { method: 'DELETE' },
  )
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore eliminazione mappa (${res.status})`)
  }
}

export async function fetchCreationScopes(characterId: number): Promise<MapCreationScopes> {
  const res = await fetch(`/api/maps/creation-scopes?characterId=${encodeURIComponent(characterId)}`)
  if (!res.ok) {
    return { personal: true, corp: false, alliance: false }
  }
  return (await res.json()) as MapCreationScopes
}

export async function updateMapSettings(
  mapId: string,
  characterId: number | null,
  trackKSpaceGates: boolean,
): Promise<{ mapId: string; trackKSpaceGates: boolean }> {
  const qs = characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''
  const res = await fetch(`/api/maps/${encodeURIComponent(mapId)}/settings${qs}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackKSpaceGates, characterId }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `Errore aggiornamento impostazioni mappa (${res.status})`)
  }
  return (await res.json()) as { mapId: string; trackKSpaceGates: boolean }
}
