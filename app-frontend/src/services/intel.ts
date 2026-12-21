import type { SystemNodeData } from '../types/mapper'
import { apiDelete, apiJson, apiPostJson, charQuery } from './apiClient'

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

const mapPath = (mapId: string) => `/api/maps/${encodeURIComponent(mapId)}`
const sysPath = (mapId: string, systemId: number) => `${mapPath(mapId)}/systems/${encodeURIComponent(systemId)}`

export async function fetchSystemIntel(
  mapId: string,
  systemId: number,
  characterId: number | null,
): Promise<SystemIntelResponse> {
  try {
    return await apiJson<SystemIntelResponse>(
      `${sysPath(mapId, systemId)}/intel${charQuery(characterId)}`,
      undefined,
      'Failed to load intel',
    )
  } catch {
    return { signatures: [], structures: [] }
  }
}

export async function pasteSystemSignatures(
  mapId: string,
  systemId: number,
  characterId: number | null,
  rawText: string,
  pruneMissing: boolean,
): Promise<SystemSignature[]> {
  const data = await apiPostJson<{ signatures: SystemSignature[] }>(
    `${sysPath(mapId, systemId)}/signatures/paste${charQuery(characterId)}`,
    { rawText, pruneMissing },
    'Failed to parse signatures',
  )
  return data.signatures ?? []
}

export function deleteSystemSignature(
  mapId: string,
  systemId: number,
  sigId: string,
  characterId: number | null,
): Promise<void> {
  return apiDelete(`${sysPath(mapId, systemId)}/signatures/${encodeURIComponent(sigId)}${charQuery(characterId)}`)
}

export function createWhPlaceholder(
  mapId: string,
  systemId: number,
  characterId: number | null,
  sigCode?: string,
): Promise<SystemNodeData> {
  return apiPostJson<SystemNodeData>(
    `${sysPath(mapId, systemId)}/placeholders${charQuery(characterId)}`,
    sigCode ? { sigCode } : {},
    'Failed to create placeholder',
  )
}

export function resolveWhPlaceholder(
  mapId: string,
  nodeId: string,
  solarSystemId: number,
  characterId: number | null,
): Promise<SystemNodeData> {
  return apiPostJson<SystemNodeData>(
    `${mapPath(mapId)}/placeholders/${encodeURIComponent(nodeId)}/resolve${charQuery(characterId)}`,
    { solarSystemId },
    'Failed to resolve placeholder',
  )
}

export function armWhPlaceholder(
  mapId: string,
  nodeId: string,
  characterId: number | null,
): Promise<SystemNodeData> {
  return apiJson<SystemNodeData>(
    `${mapPath(mapId)}/placeholders/${encodeURIComponent(nodeId)}/arm${charQuery(characterId)}`,
    { method: 'POST' },
    'Failed to arm placeholder',
  )
}

export function mergeWhPlaceholder(
  mapId: string,
  nodeId: string,
  targetNodeId: string,
  characterId: number | null,
): Promise<SystemNodeData> {
  return apiJson<SystemNodeData>(
    `${mapPath(mapId)}/placeholders/${encodeURIComponent(nodeId)}/merge/${encodeURIComponent(targetNodeId)}${charQuery(characterId)}`,
    { method: 'POST' },
    'Failed to merge placeholder',
  )
}

export async function pasteSystemDscan(
  mapId: string,
  systemId: number,
  characterId: number | null,
  rawText: string,
): Promise<SystemStructure[]> {
  const data = await apiPostJson<{ structures: SystemStructure[] }>(
    `${sysPath(mapId, systemId)}/dscan/paste${charQuery(characterId)}`,
    { rawText },
    'Failed to parse D-Scan',
  )
  return data.structures ?? []
}

export function deleteSystemStructure(
  mapId: string,
  systemId: number,
  structureId: string,
  characterId: number | null,
): Promise<void> {
  return apiDelete(`${sysPath(mapId, systemId)}/structures/${encodeURIComponent(structureId)}${charQuery(characterId)}`)
}
