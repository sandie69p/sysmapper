import type { DynamicPort, PlanetType, ShatteredState, SystemClass, SystemNodeData } from '../types/mapper'
import { getSecColor, roundSecurity } from '../utils/security'
import './SystemNode.css'

interface SystemNodeProps {
  data: SystemNodeData
  ports: DynamicPort[]
  isLinkingTarget?: boolean
  onNodePointerDown: (e: React.PointerEvent, id: string) => void
  onNodePointerUp: (e: React.PointerEvent, id: string) => void
  onNodeDoubleClick?: (e: React.MouseEvent, id: string) => void
  onStartLink: (e: React.PointerEvent, id: string) => void
  setNodeRef: (id: string, el: HTMLDivElement | null) => void
}

const CLASS_LABEL: Record<SystemClass, string> = {
  c1: 'C1', c2: 'C2', c3: 'C3', c4: 'C4', c5: 'C5', c6: 'C6',
  hs: 'HS', ls: 'LS', ns: 'NS',
  thera: 'Thera', c13: 'C13', sentinel: 'Sentinel', barbican: 'Barbican',
  vidette: 'Vidette', conflux: 'Conflux', redoubt: 'Redoubt',
}

const PLANET_SHORT: Record<PlanetType, string> = {
  Barren: 'Bar', Gas: 'Gas', Ice: 'Ice', Lava: 'Lav', Oceanic: 'Oce',
  Plasma: 'Pla', Shattered: 'Sha', Storm: 'Sto', Temperate: 'Tem',
}

const SHATTERED_LABEL: Record<Exclude<ShatteredState, 'none'>, string> = {
  partial: 'Partial Shattered',
  full: 'All Shattered',
}

const SHIELD_PATH = 'M12 2.5L4.5 5.5v5.8c0 4.8 3.2 9.1 7.5 10.2 4.3-1.1 7.5-5.4 7.5-10.2V5.5L12 2.5z'

const SPACE_META: Record<'hs' | 'ls' | 'ns' | 'wh', { title: string; icon: React.ReactNode }> = {
  hs: {
    title: 'High Security',
    icon: <path fill="currentColor" d={SHIELD_PATH} />,
  },
  ls: {
    title: 'Low Security',
    icon: (
      <>
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d={SHIELD_PATH} />
        <path fill="currentColor" d="M12 2.5L4.5 5.5v5.8c0 4.8 3.2 9.1 7.5 10.2V2.5z" />
      </>
    ),
  },
  ns: {
    title: 'Null Security',
    icon: <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d={SHIELD_PATH} />,
  },
  wh: {
    title: 'Wormhole Space',
    icon: (
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M12 4.5a7.5 7.5 0 0 1 7.2 5.4" />
        <path d="M19.5 12a7.5 7.5 0 0 1-5.4 7.2" />
        <path d="M12 19.5a7.5 7.5 0 0 1-7.2-5.4" />
        <path d="M4.5 12a7.5 7.5 0 0 1 5.4-7.2" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </g>
    ),
  },
}

const STATUS_ICONS = {
  home: <path fill="currentColor" d="M12 3.2L3.5 10.5H6v9a1 1 0 0 0 1 1h3.5v-5.2h3v5.2H17a1 1 0 0 0 1-1v-9h2.5L12 3.2z" />,
  structure: <path fill="currentColor" d="M12 2l2.4 5.2L20 8l-4 3.9.9 5.6L12 14.9 7.1 17.5l.9-5.6L4 8l5.6-.8L12 2z" />,
  danger: <path fill="currentColor" d="M12 2.8a7.2 7.2 0 0 0-7.2 7.2c0 2.6 1.4 4.8 3.4 6v2.2a1 1 0 0 0 1 1h5.6a1 1 0 0 0 1-1V16c2-1.2 3.4-3.4 3.4-6A7.2 7.2 0 0 0 12 2.8zM9.2 11.4a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm5.6 0a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8z" />,
} as const

function StatusIcon({ name, className, title }: { name: keyof typeof STATUS_ICONS; className: string; title: string }) {
  return (
    <span className={`system-node__icon ${className}`} title={title}>
      <svg viewBox="0 0 24 24" width="15" height="15">{STATUS_ICONS[name]}</svg>
    </span>
  )
}

function WhCodeList({ items, kind }: { items: { code: string; dest: string }[]; kind: 'static' | 'wandering' }) {
  const label = kind === 'static' ? 'Static' : 'Wandering'
  return (
    <span className={`system-node__wh-group system-node__wh-group--${kind}`}>
      {items.map((wh, idx) => (
        <span
          key={`${wh.code}-${idx}`}
          className={`system-node__wh-code sys-color--${wh.dest}`}
          title={`${label} → ${wh.dest.toUpperCase()}`}
        >
          {wh.code}
        </span>
      ))}
    </span>
  )
}

export function SystemNode({
  data,
  ports,
  isLinkingTarget,
  onNodePointerDown,
  onNodePointerUp,
  onNodeDoubleClick,
  onStartLink,
  setNodeRef,
}: SystemNodeProps) {
  const {
    id, x, y, systemClass, securityStatus, alias, name,
    statics = [], wandering = [], planets, effect = 'No Effect', shattered = 'none',
    status = 'default', pilotCount = 0, unscannedWhCount = 0, structureCount = 0,
    placeholder = false, armedForJump = false, placeholderLabel, sourceSignatureCode,
    isHome, hasStructure, isDanger, badge,
  } = data

  const isKSpace = systemClass === 'hs' || systemClass === 'ls' || systemClass === 'ns'
  const fallbackSec = systemClass === 'hs' ? 0.8 : systemClass === 'ls' ? 0.3 : -0.5
  const effectiveSec = securityStatus ?? fallbackSec
  const secColor = isKSpace ? getSecColor(effectiveSec) : undefined
  const classLabel = isKSpace && securityStatus !== undefined ? roundSecurity(effectiveSec).toFixed(1) : CLASS_LABEL[systemClass]
  const showName = classLabel.toLowerCase() !== name.toLowerCase()
  const spaceKey = isKSpace ? systemClass : 'wh'
  const space = SPACE_META[spaceKey]

  const isShattered = shattered !== 'none'
  const hasEffect = effect !== 'No Effect'
  const planetEntries = planets ? (Object.entries(planets) as [PlanetType, number][]).filter(([, n]) => n > 0) : []
  const hasIcons = isHome || hasStructure || isDanger || Boolean(badge) || unscannedWhCount > 0 || structureCount > 0
  const hasWh = statics.length > 0 || wandering.length > 0
  const hasAnoikDetails = !placeholder && (hasEffect || isShattered || planetEntries.length > 0)

  if (placeholder) {
    return (
      <div
        ref={(el) => setNodeRef(id, el)}
        className={`system-node system-node--placeholder${armedForJump ? ' system-node--placeholder-armed' : ''} ${status !== 'default' ? `system-node--${status}` : ''} ${isLinkingTarget ? 'system-node--link-target' : ''}`.trim()}
        style={{ transform: `translate3d(${x}px, ${y}px, 0)` }}
        onPointerDown={(e) => onNodePointerDown(e, id)}
        onPointerUp={(e) => onNodePointerUp(e, id)}
        onDoubleClick={(e) => {
          e.stopPropagation()
          onNodeDoubleClick?.(e, id)
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {ports.map((port) => {
          const posStyle =
            port.side === 'left' || port.side === 'right'
              ? { top: `${port.offsetPct}%` }
              : { left: `${port.offsetPct}%` }
          return (
            <span
              key={port.id}
              data-port-id={port.id}
              className={`system-node__port system-node__port--${port.side}`}
              style={posStyle}
              onPointerDown={(e) => {
                e.stopPropagation()
                onStartLink(e, id)
              }}
              title="Trascina per collegare"
            />
          )
        })}
        <div className="system-node__identity">
          <span className="system-node__ph-icon">?</span>
          <span className="system-node__ph-label">
            {placeholderLabel || 'Unscanned WH'}
          </span>
          {sourceSignatureCode && (
            <span className="system-node__intel-badge system-node__intel-badge--wh">
              {sourceSignatureCode}
            </span>
          )}
          {armedForJump && (
            <span
              className="system-node__intel-badge system-node__intel-badge--armed"
              title="Target attivo per il prossimo salto"
            >
              ARMED
            </span>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      ref={(el) => setNodeRef(id, el)}
      className={`system-node ${status !== 'default' ? `system-node--${status}` : ''} ${isLinkingTarget ? 'system-node--link-target' : ''}`.trim()}
      style={{
        transform: `translate3d(${x}px, ${y}px, 0)`,
        ...(secColor && status === 'default'
          ? { boxShadow: `inset 3px 0 0 ${secColor}, 0 4px 14px rgba(0, 0, 0, 0.45)` }
          : undefined),
      }}
      onPointerDown={(e) => onNodePointerDown(e, id)}
      onPointerUp={(e) => onNodePointerUp(e, id)}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onNodeDoubleClick?.(e, id)
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {ports.map((port) => {
        const posStyle =
          port.side === 'left' || port.side === 'right'
            ? { top: `${port.offsetPct}%` }
            : { left: `${port.offsetPct}%` }
        return (
          <span
            key={port.id}
            data-port-id={port.id}
            className={`system-node__port system-node__port--${port.side}`}
            style={posStyle}
            onPointerDown={(e) => {
              e.stopPropagation()
              onStartLink(e, id)
            }}
            title="Trascina per collegare"
          />
        )
      })}

      {/* Neutral manual-link handle shown only on hover when dragging a new connection */}
      <button
        type="button"
        aria-label="Collega sistema"
        className="system-node__link-trigger"
        title="Trascina per collegare a un altro sistema"
        onPointerDown={(e) => {
          e.stopPropagation()
          onStartLink(e, id)
        }}
      />

      <div className="system-node__body">
        <div className="system-node__identity">
          <span
            className={`system-node__space ${secColor ? '' : `sys-color--${systemClass}`}`}
            style={secColor ? { color: secColor } : undefined}
            title={securityStatus !== undefined && isKSpace ? `${space.title} (${securityStatus.toFixed(2)})` : space.title}
          >
            <svg viewBox="0 0 24 24" width="15" height="15">{space.icon}</svg>
          </span>
          <span
            className={`system-node__class ${secColor ? '' : `sys-color--${systemClass}`}`}
            style={secColor ? { color: secColor } : undefined}
          >
            {classLabel}
          </span>
          {alias && <span className="system-node__alias">{alias}</span>}
          {showName && (
            <span className={`system-node__name${alias ? '' : ' system-node__name--primary'}`}>
              {name}
            </span>
          )}
          {pilotCount > 0 && (
            <span
              className="system-node__pilots"
              title={`${pilotCount} ${pilotCount === 1 ? 'pilota presente' : 'piloti presenti'}`}
            >
              {Array.from({ length: Math.min(pilotCount, 6) }).map((_, i) => (
                <svg
                  key={i}
                  className="system-node__pilot-icon"
                  viewBox="0 0 16 16"
                  width="11"
                  height="11"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="5" r="2.7" fill="currentColor" />
                  <path d="M3.2 13.5c.4-2.5 2.2-3.8 4.8-3.8s4.4 1.3 4.8 3.8" fill="currentColor" />
                </svg>
              ))}
              {pilotCount > 6 && <span className="system-node__pilot-more">+{pilotCount - 6}</span>}
            </span>
          )}
        </div>

        {(hasIcons || hasWh) && (
          <div className="system-node__meta">
            {hasIcons && (
              <div className="system-node__icons">
                {isHome && <StatusIcon name="home" className="system-node__icon--amber" title="Home System" />}
                {hasStructure && <StatusIcon name="structure" className="system-node__icon--amber" title="Friendly Structure" />}
                {isDanger && <StatusIcon name="danger" className="system-node__icon--danger" title="Hostile / Threat" />}
                {badge && <span className="system-node__badge" title={`Tag: ${badge}`}>{badge}</span>}
                {unscannedWhCount > 0 && (
                  <span
                    className="system-node__intel-badge system-node__intel-badge--wh"
                    title={`${unscannedWhCount} signature WH non esplorate`}
                  >
                    WH:{unscannedWhCount}
                  </span>
                )}
                {structureCount > 0 && (
                  <span
                    className="system-node__intel-badge system-node__intel-badge--struct"
                    title={`${structureCount} strutture rilevate via D-Scan`}
                  >
                    ◆{structureCount}
                  </span>
                )}
              </div>
            )}
            {hasWh && (
              <div className="system-node__wh">
                {statics.length > 0 && <WhCodeList items={statics} kind="static" />}
                {statics.length > 0 && wandering.length > 0 && <span className="system-node__wh-sep" aria-hidden="true">|</span>}
                {wandering.length > 0 && <WhCodeList items={wandering} kind="wandering" />}
              </div>
            )}
          </div>
        )}
      </div>

      {hasAnoikDetails && (
        <div className="system-node__anoik">
          {(hasEffect || isShattered) && (
            <div className="system-node__tags">
              {hasEffect && (
                <span className="system-node__effect" title={`System Effect: ${effect}`}>
                  {effect}
                </span>
              )}
              {isShattered && (
                <span
                  className={`system-node__shattered system-node__shattered--${shattered}`}
                  title={SHATTERED_LABEL[shattered]}
                >
                  {SHATTERED_LABEL[shattered]}
                </span>
              )}
            </div>
          )}
          {planetEntries.length > 0 && (
            <div className="system-node__planets">
              {planetEntries.map(([type, count]) => (
                <span key={type} className={`system-node__planet planet-color--${type}`} title={`${type} (${count})`}>
                  {PLANET_SHORT[type]}
                  {count > 1 && <span className="system-node__planet-count">{count}</span>}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default SystemNode
