import type { SystemNodeData } from '../types/mapper'

export type SignatureGroupType =
  | 'WORMHOLE'
  | 'RELIC'
  | 'DATA'
  | 'GAS'
  | 'COMBAT'
  | 'ORE'
  | 'UNKNOWN'

export type StructureCategory = 'CITADEL' | 'REFINERY' | 'ENGINEERING' | 'POS' | 'OTHER'

export interface SystemSignature {
  id: string
  mapId: string
  systemId: number
  sigCode: string
  groupType: SignatureGroupType
  siteName?: string | null
  signalStrength?: string | null
  linkedNodeId?: string | null
  scannedAt: number
  updatedAt: number
}

export interface SystemStructure {
  id: string
  mapId: string
  systemId: number
  typeName: string
  structureName: string
  category: StructureCategory
  corporationTicker?: string | null
  lastSeenAt: number
}

export interface SystemIntelResponse {
  signatures: SystemSignature[]
  structures: SystemStructure[]
}

function charQuery(characterId: number | null): string {
  return characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''
}

export async function fetchSystemIntel(
  mapId: string,
  systemId: number,
  characterId: number | null,
): Promise<SystemIntelResponse> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/intel${charQuery(characterId)}`,
  )
  if (!res.ok) return { signatures: [], structures: [] }
  return (await res.json()) as SystemIntelResponse
}

export async function pasteSystemSignatures(
  mapId: string,
  systemId: number,
  characterId: number | null,
  rawText: string,
  pruneMissing: boolean,
): Promise<SystemSignature[]> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/signatures/paste${charQuery(characterId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText, pruneMissing }),
    },
  )
  if (!res.ok) throw new Error(`Failed to parse signatures (${res.status})`)
  const data = (await res.json()) as { signatures: SystemSignature[] }
  return data.signatures ?? []
}

export async function deleteSystemSignature(
  mapId: string,
  systemId: number,
  sigId: string,
  characterId: number | null,
): Promise<void> {
  await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/signatures/${encodeURIComponent(sigId)}${charQuery(characterId)}`,
    { method: 'DELETE' },
  )
}

export async function createWhPlaceholder(
  mapId: string,
  systemId: number,
  characterId: number | null,
  sigCode?: string,
): Promise<SystemNodeData> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/placeholders${charQuery(characterId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sigCode ? { sigCode } : {}),
    },
  )
  if (!res.ok) throw new Error(`Failed to create placeholder (${res.status})`)
  return (await res.json()) as SystemNodeData
}

export async function resolveWhPlaceholder(
  mapId: string,
  nodeId: string,
  solarSystemId: number,
  characterId: number | null,
): Promise<SystemNodeData> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/placeholders/${encodeURIComponent(nodeId)}/resolve${charQuery(characterId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ solarSystemId }),
    },
  )
  if (!res.ok) throw new Error(`Failed to resolve placeholder (${res.status})`)
  return (await res.json()) as SystemNodeData
}

export async function armWhPlaceholder(
  mapId: string,
  nodeId: string,
  characterId: number | null,
): Promise<SystemNodeData> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/placeholders/${encodeURIComponent(nodeId)}/arm${charQuery(characterId)}`,
    { method: 'POST' },
  )
  if (!res.ok) throw new Error(`Failed to arm placeholder (${res.status})`)
  return (await res.json()) as SystemNodeData
}

export async function mergeWhPlaceholder(
  mapId: string,
  nodeId: string,
  targetNodeId: string,
  characterId: number | null,
): Promise<SystemNodeData> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/placeholders/${encodeURIComponent(nodeId)}/merge/${encodeURIComponent(targetNodeId)}${charQuery(characterId)}`,
    { method: 'POST' },
  )
  if (!res.ok) throw new Error(`Failed to merge placeholder (${res.status})`)
  return (await res.json()) as SystemNodeData
}

export async function pasteSystemDscan(
  mapId: string,
  systemId: number,
  characterId: number | null,
  rawText: string,
): Promise<SystemStructure[]> {
  const res = await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/dscan/paste${charQuery(characterId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawText }),
    },
  )
  if (!res.ok) throw new Error(`Failed to parse D-Scan (${res.status})`)
  const data = (await res.json()) as { structures: SystemStructure[] }
  return data.structures ?? []
}

export async function deleteSystemStructure(
  mapId: string,
  systemId: number,
  structureId: string,
  characterId: number | null,
): Promise<void> {
  await fetch(
    `/api/maps/${encodeURIComponent(mapId)}/systems/${encodeURIComponent(systemId)}/structures/${encodeURIComponent(structureId)}${charQuery(characterId)}`,
    { method: 'DELETE' },
  )
}
