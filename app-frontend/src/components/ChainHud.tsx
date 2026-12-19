import type { ConnectedPilot } from '../types/eve'
import type { RopeConnection, SystemNodeData } from '../types/mapper'
import './ChainHud.css'

interface ChainHudProps {
  nodes: SystemNodeData[]
  connections: RopeConnection[]
  connectedPilots: ConnectedPilot[]
  hasSession: boolean
}

export function ChainHud({
  nodes,
  connections,
  connectedPilots,
  hasSession,
}: ChainHudProps) {
  const whCount = connections.filter((c) => (c.connectionType ?? 'wormhole') === 'wormhole').length

  return (
    <div
      className="chain-hud"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="chain-hud__top">
        <span className="chain-hud__status">
          <span className={`chain-hud__dot ${hasSession ? 'chain-hud__dot--live' : 'chain-hud__dot--idle'}`} />
          {hasSession ? 'ESI Live' : 'Sync Standby'}
        </span>
        <span className="chain-hud__counts">
          {nodes.length} {nodes.length === 1 ? 'Sistema' : 'Sistemi'} · {whCount} WH
        </span>
      </div>

      {connectedPilots.length > 0 && (
        <div className="chain-hud__pilots">
          {connectedPilots.map((pilot) => (
            <span
              key={pilot.characterName}
              className="chain-hud__pilot"
              style={{ cursor: 'default' }}
              title={pilot.online ? 'Connesso e online in EVE' : 'Connesso (offline in EVE)'}
            >
              <span
                className={`chain-hud__dot ${pilot.online ? 'chain-hud__dot--live' : 'chain-hud__dot--idle'}`}
                style={{ width: 6, height: 6 }}
              />
              <span>{pilot.characterName}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
