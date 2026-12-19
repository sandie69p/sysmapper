import type { EveCharacterSession } from '../types/eve'
import type { RopeConnection, SystemNodeData } from '../types/mapper'
import './ChainHud.css'

interface ChainHudProps {
  nodes: SystemNodeData[]
  connections: RopeConnection[]
  characters: EveCharacterSession[]
  activeMapId: string
  onFocusNode: (nodeId: string) => void
}

export function ChainHud({
  nodes,
  connections,
  characters,
  activeMapId,
  onFocusNode,
}: ChainHudProps) {
  const whCount = connections.filter((c) => (c.connectionType ?? 'wormhole') === 'wormhole').length
  const hasConnected = characters.length > 0

  const onlinePilotsOnMap = characters.filter(
    (c) => c.online && (c.activeMapId || 'default') === activeMapId,
  )

  return (
    <div
      className="chain-hud"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="chain-hud__top">
        <span className="chain-hud__status">
          <span className={`chain-hud__dot ${hasConnected ? 'chain-hud__dot--live' : 'chain-hud__dot--idle'}`} />
          {hasConnected ? 'ESI Live' : 'Sync Standby'}
        </span>
        <span className="chain-hud__counts">
          {nodes.length} {nodes.length === 1 ? 'Sistema' : 'Sistemi'} · {whCount} WH
        </span>
      </div>

      {onlinePilotsOnMap.length > 0 && (
        <div className="chain-hud__pilots">
          {onlinePilotsOnMap.map((pilot) => {
            const node = pilot.currentSystemId
              ? nodes.find((n) => n.solarSystemId === pilot.currentSystemId)
              : undefined
            const sysLabel = node?.alias || node?.name || (pilot.currentSystemId ? `Sys ${pilot.currentSystemId}` : 'In volo')
            return (
              <button
                key={pilot.characterId}
                type="button"
                className="chain-hud__pilot"
                disabled={!node}
                onClick={() => node && onFocusNode(node.id)}
                title={node ? `Centra su ${node.name}` : 'Sistema non presente sulla mappa'}
              >
                <span>{pilot.characterName}</span>
                <span className="chain-hud__pilot-sys">{sysLabel}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
