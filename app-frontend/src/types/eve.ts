import type { PlanetType, ShatteredState, SystemClass, SystemEffect, WormholeExit } from './mapper'

export interface EveCharacterSession {
  characterId: number
  characterName: string
  accessToken: string
  refreshToken: string
  expiresAt: number
  online: boolean
  currentSystemId: number | null
  previousSystemId: number | null
  corporationId?: number | null
  allianceId?: number | null
  activeMapId?: string | null
  connectedMapId?: string | null
}

export interface ConnectedPilot {
  characterName: string
  online: boolean
}

export interface ResolvedSystem {
  solarSystemId: number
  name: string
  regionName?: string
  systemClass: SystemClass
  securityStatus?: number
  statics?: WormholeExit[]
  effect?: SystemEffect
  shattered?: ShatteredState
  planets?: Partial<Record<PlanetType, number>>
}
