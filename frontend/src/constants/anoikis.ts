import type { NodeStatus, PlanetType, ShatteredState, StaticClass, SystemClass, SystemEffect } from '../types/mapper'

export const STATIC_CLASSES: StaticClass[] = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'hs', 'ls', 'ns']

export const SYSTEM_CLASSES: { value: SystemClass; label: string }[] = [
  { value: 'c1', label: 'C1' },
  { value: 'c2', label: 'C2' },
  { value: 'c3', label: 'C3' },
  { value: 'c4', label: 'C4' },
  { value: 'c5', label: 'C5' },
  { value: 'c6', label: 'C6' },
  { value: 'hs', label: 'HS' },
  { value: 'ls', label: 'LS' },
  { value: 'ns', label: 'NS' },
  { value: 'thera', label: 'Thera' },
  { value: 'c13', label: 'C13' },
  { value: 'sentinel', label: 'Sentinel' },
  { value: 'barbican', label: 'Barbican' },
  { value: 'vidette', label: 'Vidette' },
  { value: 'conflux', label: 'Conflux' },
  { value: 'redoubt', label: 'Redoubt' },
]

export const PLANET_TYPES: PlanetType[] = [
  'Barren', 'Gas', 'Ice', 'Lava', 'Oceanic', 'Plasma', 'Shattered', 'Storm', 'Temperate',
]

export const SYSTEM_EFFECTS: SystemEffect[] = [
  'No Effect',
  'Black Hole',
  'Cataclysmic Variable',
  'Magnetar',
  'Pulsar',
  'Red Giant',
  'Wolf-Rayet Star',
]

export const SHATTERED_STATES: { value: ShatteredState; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'partial', label: 'Partial' },
  { value: 'full', label: 'All Shattered' },
]

export const NODE_STATUSES: { value: NodeStatus; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'selected', label: 'Selected (Amber)' },
  { value: 'danger', label: 'Danger (Red)' },
]
