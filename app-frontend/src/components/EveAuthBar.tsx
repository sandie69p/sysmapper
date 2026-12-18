import type { ReactNode } from 'react'
import type { EveCharacterSession } from '../types/eve'
import './EveAuthBar.css'

interface EveAuthBarProps {
  characters: EveCharacterSession[]
  activeCharacter: EveCharacterSession | null
  connecting: boolean
  error: string | null
  onSelectCharacter: (id: number) => void
  onConnect: () => void
  onDisconnect: (id: number) => void
  children?: ReactNode
}

export function EveAuthBar({
  characters,
  activeCharacter,
  connecting,
  error,
  onSelectCharacter,
  onConnect,
  onDisconnect,
  children,
}: EveAuthBarProps) {
  return (
    <div className="eve-auth-bar">
      {activeCharacter ? (
        <div className="eve-auth-pill">
          <span
            className={`eve-auth-dot ${activeCharacter.online ? 'eve-auth-dot--online' : 'eve-auth-dot--offline'}`}
            title={activeCharacter.online ? 'Online in EVE' : 'Offline'}
          />
          {characters.length > 1 ? (
            <select
              className="eve-auth-select"
              value={activeCharacter.characterId}
              onChange={(e) => onSelectCharacter(Number(e.target.value))}
            >
              {characters.map((c) => (
                <option key={c.characterId} value={c.characterId}>
                  {c.characterName}
                </option>
              ))}
            </select>
          ) : (
            <span className="eve-auth-name">{activeCharacter.characterName}</span>
          )}
          <button
            type="button"
            className="eve-auth-add"
            onClick={onConnect}
            disabled={connecting}
            title="Aggiungi altro personaggio"
          >
            +
          </button>
          <button
            type="button"
            className="eve-auth-disconnect"
            onClick={() => onDisconnect(activeCharacter.characterId)}
            title="Disconnetti personaggio"
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="eve-auth-connect"
          onClick={onConnect}
          disabled={connecting}
        >
          {connecting ? 'Waiting SSO...' : 'Connect EVE'}
        </button>
      )}
      {children}
      {error && <span className="eve-auth-error" title={error}>{error}</span>}
    </div>
  )
}
