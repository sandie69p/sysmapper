export type StaticClass =
  | 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6'
  | 'hs' | 'ls' | 'ns'

export type SystemClass =
  | StaticClass
  | 'thera' | 'c13' | 'sentinel' | 'barbican' | 'vidette' | 'conflux' | 'redoubt'

export type PlanetType =
  | 'Barren' | 'Gas' | 'Ice' | 'Lava' | 'Oceanic'
  | 'Plasma' | 'Shattered' | 'Storm' | 'Temperate'

export type SystemEffect =
  | 'No Effect'
  | 'Black Hole'
  | 'Cataclysmic Variable'
  | 'Magnetar'
  | 'Pulsar'
  | 'Red Giant'
  | 'Wolf-Rayet Star'

export type ShatteredState = 'none' | 'partial' | 'full'

export type NodeStatus = 'default' | 'selected' | 'danger'
export type PortSide = 'left' | 'right' | 'top' | 'bottom'

export interface WormholeExit {
  code: string
  dest: StaticClass
}

export interface SystemNodeData {
  id: string
  solarSystemId?: number
  x: number
  y: number
  systemClass: SystemClass
  securityStatus?: number
  alias?: string
  name: string
  statics?: WormholeExit[]
  wandering?: WormholeExit[]
  planets?: Partial<Record<PlanetType, number>>
  effect?: SystemEffect
  shattered?: ShatteredState
  status?: NodeStatus
  pilotCount?: number
  signatureCount?: number
  unscannedWhCount?: number
  structureCount?: number
  placeholder?: boolean
  armedForJump?: boolean
  placeholderLabel?: string
  sourceSignatureCode?: string
  isHome?: boolean
  hasStructure?: boolean
  isDanger?: boolean
  badge?: string
}

export type ConnectionType = 'stargate' | 'wormhole'
export type WhLifetime = 'normal' | 'eol'
export type WhMass = 'fresh' | 'reduced' | 'critical'
export type WhObservedState = 'fresh' | 'decay' | 'eol' | 'verge'

export interface RopeConnection {
  id: string
  a: string
  b: string
  connectionType?: ConnectionType
  whCode?: string
  lifetime?: WhLifetime
  mass?: WhMass
  minExpiresAt?: number
  maxExpiresAt?: number
  lastObsAt?: number
  observedState?: WhObservedState
  sourceSignatureCode?: string
}

export interface DynamicPort {
  id: string
  otherId: string
  side: PortSide
  offsetPct: number
  x: number
  y: number
}

export function canonicalEdgeId(id1: string, id2: string): string {
  return [id1, id2].sort().join('--')
}
