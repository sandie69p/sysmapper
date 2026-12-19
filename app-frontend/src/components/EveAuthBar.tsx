import type { ReactNode } from 'react'
import type { BetaStatus } from '../hooks/useEveTracker'
import type { EveCharacterSession } from '../types/eve'
import { DarkDropdown } from './DarkDropdown'
import './EveAuthBar.css'

interface EveAuthBarProps {
  characters: EveCharacterSession[]
  activeCharacter: EveCharacterSession | null
  connecting: boolean
  error: string | null
  betaStatus?: BetaStatus | null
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
  betaStatus,
  onSelectCharacter,
  onConnect,
  onDisconnect,
  children,
}: EveAuthBarProps) {
  return (
    <div className="eve-auth-bar">
      <div className="eve-auth-brand" title="SysMapper">
        <img
          src="/icon-96x96.png"
          alt="SysMapper"
          width={22}
          height={22}
          style={{ display: 'block', borderRadius: 4 }}
        />
      </div>
      {activeCharacter ? (
        <div className="eve-auth-pill">
          <span
            className={`eve-auth-dot ${activeCharacter.online ? 'eve-auth-dot--online' : 'eve-auth-dot--offline'}`}
            title={activeCharacter.online ? 'Online in EVE' : 'Offline'}
          />
          {characters.length > 1 ? (
            <DarkDropdown
              ariaLabel="Seleziona personaggio"
              value={String(activeCharacter.characterId)}
              options={characters.map((c) => ({
                value: String(c.characterId),
                label: c.characterName,
              }))}
              onChange={(val) => onSelectCharacter(Number(val))}
            />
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
      {!activeCharacter && betaStatus && (
        <span
          className={`eve-beta-badge${betaStatus.spotsRemaining === 0 ? ' eve-beta-badge--full' : ''}`}
          title={`${betaStatus.spotsRemaining} spots remaining`}
        >
          Closed Beta: {betaStatus.activeUsers} / {betaStatus.maxUsers} pilots
        </span>
      )}
      {children}
      {error && <span className="eve-auth-error" title={error}>{error}</span>}
    </div>
  )
}
