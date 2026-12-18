import { useEffect, useState } from 'react'
import {
  NODE_STATUSES,
  PLANET_TYPES,
  SHATTERED_STATES,
  STATIC_CLASSES,
  SYSTEM_CLASSES,
  SYSTEM_EFFECTS,
} from '../constants/anoikis'
import { searchSystemsByName } from '../services/systemResolver'
import type { ResolvedSystem } from '../types/eve'
import type {
  NodeStatus,
  PlanetType,
  ShatteredState,
  StaticClass,
  SystemClass,
  SystemEffect,
  SystemNodeData,
  WormholeExit,
} from '../types/mapper'
import './SystemBuilder.css'

interface SystemBuilderProps {
  onAdd: (node: Omit<SystemNodeData, 'id' | 'x' | 'y'>) => void
}

export function SystemBuilder({ onAdd }: SystemBuilderProps) {
  const [open, setOpen] = useState(false)
  const [systemClass, setSystemClass] = useState<SystemClass>('c3')
  const [name, setName] = useState('J123456')
  const [alias, setAlias] = useState('')
  const [status, setStatus] = useState<NodeStatus>('default')
  const [effect, setEffect] = useState<SystemEffect>('No Effect')
  const [shattered, setShattered] = useState<ShatteredState>('none')
  const [isHome, setIsHome] = useState(false)
  const [hasStructure, setHasStructure] = useState(false)
  const [isDanger, setIsDanger] = useState(false)
  const [badge, setBadge] = useState('')
  const [statics, setStatics] = useState<WormholeExit[]>([])
  const [wandering, setWandering] = useState<WormholeExit[]>([])
  const [whCode, setWhCode] = useState('U210')
  const [whDest, setWhDest] = useState<StaticClass>('ls')
  const [planets, setPlanets] = useState<Partial<Record<PlanetType, number>>>({})
  const [solarSystemId, setSolarSystemId] = useState<number | undefined>(undefined)
  const [securityStatus, setSecurityStatus] = useState<number | undefined>(undefined)
  const [suggestions, setSuggestions] = useState<ResolvedSystem[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)

  useEffect(() => {
    if (!showSuggestions || name.trim().length < 2) return
    const timer = window.setTimeout(async () => {
      const results = await searchSystemsByName(name)
      setSuggestions(results)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [name, showSuggestions])

  const applyResolved = (sys: ResolvedSystem) => {
    setSolarSystemId(sys.solarSystemId)
    setSecurityStatus(sys.securityStatus)
    setName(sys.name)
    setSystemClass(sys.systemClass)
    setEffect(sys.effect ?? 'No Effect')
    setShattered(sys.shattered ?? 'none')
    setStatics(sys.statics ?? [])
    setPlanets(sys.planets ?? {})
    setShowSuggestions(false)
    setSuggestions([])
  }

  const addExit = (kind: 'static' | 'wandering') => {
    const code = whCode.trim().toUpperCase()
    if (!code) return
    const exit: WormholeExit = { code, dest: whDest }
    if (kind === 'static') setStatics((prev) => [...prev, exit])
    else setWandering((prev) => [...prev, exit])
    setWhCode('')
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    if (!cleanName) return

    const cleanPlanets = Object.fromEntries(
      Object.entries(planets).filter(([, v]) => (v ?? 0) > 0),
    ) as Partial<Record<PlanetType, number>>

    onAdd({
      solarSystemId,
      securityStatus,
      systemClass,
      name: cleanName,
      alias: alias.trim() || undefined,
      status,
      effect,
      shattered,
      isHome: isHome || undefined,
      hasStructure: hasStructure || undefined,
      isDanger: isDanger || undefined,
      badge: badge.trim().slice(0, 2) || undefined,
      statics: statics.length ? statics : undefined,
      wandering: wandering.length ? wandering : undefined,
      planets: Object.keys(cleanPlanets).length ? cleanPlanets : undefined,
    })
  }

  const reset = () => {
    setSolarSystemId(undefined)
    setSecurityStatus(undefined)
    setSuggestions([])
    setShowSuggestions(false)
    setSystemClass('c3')
    setName('J123456')
    setAlias('')
    setStatus('default')
    setEffect('No Effect')
    setShattered('none')
    setIsHome(false)
    setHasStructure(false)
    setIsDanger(false)
    setBadge('')
    setStatics([])
    setWandering([])
    setPlanets({})
  }

  if (!open) {
    return (
      <button type="button" className="sys-builder-toggle" onClick={() => setOpen(true)}>
        + Add System
      </button>
    )
  }

  return (
    <aside className="sys-builder">
      <div className="sys-builder__head">
        <span>Custom System Card</span>
        <button type="button" className="sys-builder__close" onClick={() => setOpen(false)} aria-label="Close">
          ×
        </button>
      </div>

      <form className="sys-builder__form" onSubmit={handleSubmit}>
        <div className="sys-builder__row sys-builder__row--3">
          <label>
            Class
            <select value={systemClass} onChange={(e) => setSystemClass(e.target.value as SystemClass)}>
              {SYSTEM_CLASSES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </label>
          <label className="sys-builder__name-field">
            Name
            <input
              value={name}
              onChange={(e) => {
                const val = e.target.value
                setName(val)
                setSolarSystemId(undefined)
                if (val.trim().length < 2) setSuggestions([])
                setShowSuggestions(true)
              }}
              onFocus={() => setShowSuggestions(true)}
              placeholder="J141848 / Ibani"
              required
            />
            {showSuggestions && suggestions.length > 0 && (
              <div className="sys-builder__dropdown">
                {suggestions.map((s) => (
                  <button
                    key={s.solarSystemId}
                    type="button"
                    className="sys-builder__option"
                    onClick={() => applyResolved(s)}
                  >
                    <span className={`sys-color--${s.systemClass}`}>{s.systemClass.toUpperCase()}</span>
                    <span>{s.name}</span>
                    {s.regionName && <span className="sys-builder__option-region">{s.regionName}</span>}
                  </button>
                ))}
              </div>
            )}
          </label>
          <label>
            Alias
            <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="Home" />
          </label>
        </div>

        <div className="sys-builder__row sys-builder__row--3">
          <label>
            Border
            <select value={status} onChange={(e) => setStatus(e.target.value as NodeStatus)}>
              {NODE_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
          <label>
            Effect
            <select value={effect} onChange={(e) => setEffect(e.target.value as SystemEffect)}>
              {SYSTEM_EFFECTS.map((ef) => (
                <option key={ef} value={ef}>{ef}</option>
              ))}
            </select>
          </label>
          <label>
            Shattered
            <select value={shattered} onChange={(e) => setShattered(e.target.value as ShatteredState)}>
              {SHATTERED_STATES.map((sh) => (
                <option key={sh.value} value={sh.value}>{sh.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="sys-builder__checks">
          <label className="sys-builder__check">
            <input type="checkbox" checked={isHome} onChange={(e) => setIsHome(e.target.checked)} /> Home
          </label>
          <label className="sys-builder__check">
            <input type="checkbox" checked={hasStructure} onChange={(e) => setHasStructure(e.target.checked)} /> Structure
          </label>
          <label className="sys-builder__check">
            <input type="checkbox" checked={isDanger} onChange={(e) => setIsDanger(e.target.checked)} /> Danger
          </label>
          <label className="sys-builder__badge-input">
            Tag
            <input value={badge} onChange={(e) => setBadge(e.target.value)} maxLength={2} placeholder="B" />
          </label>
        </div>

        <div className="sys-builder__section">
          <span className="sys-builder__label">Wormholes (Static / Wandering)</span>
          <div className="sys-builder__wh-add">
            <input value={whCode} onChange={(e) => setWhCode(e.target.value)} placeholder="Code" maxLength={6} />
            <select value={whDest} onChange={(e) => setWhDest(e.target.value as StaticClass)}>
              {STATIC_CLASSES.map((d) => (
                <option key={d} value={d}>{d.toUpperCase()}</option>
              ))}
            </select>
            <button type="button" onClick={() => addExit('static')}>+ Static</button>
            <button type="button" onClick={() => addExit('wandering')}>+ Wand.</button>
          </div>
          {(statics.length > 0 || wandering.length > 0) && (
            <div className="sys-builder__chips">
              {statics.map((wh, i) => (
                <button
                  key={`s-${i}`}
                  type="button"
                  className={`sys-builder__chip sys-color--${wh.dest}`}
                  onClick={() => setStatics((p) => p.filter((_, idx) => idx !== i))}
                  title="Click to remove static"
                >
                  S: {wh.code} ({wh.dest.toUpperCase()}) ×
                </button>
              ))}
              {wandering.map((wh, i) => (
                <button
                  key={`w-${i}`}
                  type="button"
                  className={`sys-builder__chip sys-color--${wh.dest}`}
                  onClick={() => setWandering((p) => p.filter((_, idx) => idx !== i))}
                  title="Click to remove wandering"
                >
                  W: {wh.code} ({wh.dest.toUpperCase()}) ×
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sys-builder__section">
          <span className="sys-builder__label">Planets</span>
          <div className="sys-builder__planets">
            {PLANET_TYPES.map((p) => (
              <label key={p} className={`sys-builder__planet planet-color--${p}`}>
                <span>{p}</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={planets[p] ?? 0}
                  onChange={(e) => setPlanets((prev) => ({ ...prev, [p]: Math.max(0, Number(e.target.value) || 0) }))}
                />
              </label>
            ))}
          </div>
        </div>

        <div className="sys-builder__actions">
          <button type="button" className="sys-builder__btn-muted" onClick={reset}>Reset</button>
          <button type="submit" className="sys-builder__btn-primary">Add Card</button>
        </div>
      </form>
    </aside>
  )
}
