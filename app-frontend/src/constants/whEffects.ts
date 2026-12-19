import type { SystemEffect } from '../types/mapper'

export interface WhEffectDetail {
  summary: string
  modifiers: string[]
}

export const WH_EFFECT_DETAILS: Record<Exclude<SystemEffect, 'No Effect'>, WhEffectDetail> = {
  'Black Hole': {
    summary: 'Velocità alta, lock lungo e penalità all’agilità.',
    modifiers: [
      '+ Missile Velocity & Explosion Velocity',
      '+ Ship Velocity & Targeting Range',
      '- Ship Inertia (agilità ridotta)',
      '- Stasis Webifier Strength',
    ],
  },
  'Cataclysmic Variable': {
    summary: 'Potenzia logistica e capacitor, penalizza local rep.',
    modifiers: [
      '+ Remote Shield Boost & Remote Armor Repair',
      '+ Capacitor Capacity & Shield/Armor Transfer',
      '- Local Shield Boost & Local Armor Repair',
      '- Capacitor Recharge Rate',
    ],
  },
  Magnetar: {
    summary: 'Danno armi aumentato, tracking e signature peggiorati.',
    modifiers: [
      '+ Weapon Damage (Turrets, Missiles, Drones)',
      '+ Missile Explosion Radius',
      '- Tracking Speed & Targeting Range',
      '- Drone Tracking',
    ],
  },
  Pulsar: {
    summary: 'Buffer shield potenziato, signature aumentata.',
    modifiers: [
      '+ Shield HP & Capacitor Recharge',
      '+ NOS / Neutralizer Amount',
      '- Armor Resistances',
      '+ Signature Radius',
    ],
  },
  'Red Giant': {
    summary: 'Overload e smartbomb potenziati, maggiore heat damage.',
    modifiers: [
      '+ Overload Bonus',
      '+ Smartbomb Range & Damage',
      '+ Bomb Damage',
      '- Heat Damage (moduli bruciano più in fretta)',
    ],
  },
  'Wolf-Rayet Star': {
    summary: 'Favorisce navi small/armor, penalizza gli shield.',
    modifiers: [
      '+ Armor HP',
      '+ Small Weapon Damage',
      '+ Signature Radius (ridotta)',
      '- Shield Resistances',
    ],
  },
}
