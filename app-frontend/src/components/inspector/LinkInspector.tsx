import { useState } from 'react'
import type { RopeConnection, SystemNodeData, WhLifetime, WhMass } from '../../types/mapper'
import { estimateRemainingMass, formatTonnes } from '../../utils/whShowInfo'

interface LinkInspectorProps {
  edge: RopeConnection
  nodes: SystemNodeData[]
  canMap: boolean
  onUpdateEdge: (edgeId: string, patch: Partial<RopeConnection>) => void
  onApplyShowInfo: (edgeId: string, rawText: string) => void
  onDisconnectEdge: (edgeId: string) => void
  onClose: () => void
}

export function LinkInspector({
  edge,
  nodes,
  canMap,
  onUpdateEdge,
  onApplyShowInfo,
  onDisconnectEdge,
  onClose,
}: LinkInspectorProps) {
  const [showInfoDraft, setShowInfoDraft] = useState<{ edgeId: string; text: string }>({ edgeId: '', text: '' })

  const nodeA = nodes.find((n) => n.id === edge.a)
  const nodeB = nodes.find((n) => n.id === edge.b)
  const currentMass: WhMass = edge.mass ?? 'fresh'
  const currentLife: WhLifetime = edge.lifetime ?? 'normal'
  const massEstimate = estimateRemainingMass(edge.whCode, currentMass)
  const showInfoText = showInfoDraft.edgeId === edge.id ? showInfoDraft.text : ''

  return (
    <>
      <div className="inspector-panel__header">
        <div className="inspector-panel__title-wrap">
          <span className="inspector-panel__title">
            {nodeA?.name ?? edge.a} ↔ {nodeB?.name ?? edge.b}
          </span>
          <span className="inspector-panel__badge">{edge.whCode || 'WH'}</span>
        </div>
        <button type="button" className="inspector-panel__close" onClick={onClose} title="Chiudi">
          ×
        </button>
      </div>

      <div className="inspector-panel__body">
        <div className="inspector-section">
          <label className="inspector-section__label">Codice Wormhole</label>
          <input
            type="text"
            className="inspector-input"
            value={edge.whCode ?? ''}
            disabled={!canMap}
            onChange={(e) => onUpdateEdge(edge.id, { whCode: e.target.value.toUpperCase() })}
            placeholder="es. U210, B274, K162"
            maxLength={8}
          />
        </div>

        <div className="inspector-section">
          <span className="inspector-section__label">Stato Massa</span>
          <div className="inspector-btn-group">
            <button
              type="button"
              disabled={!canMap}
              className={`inspector-choice${currentMass === 'fresh' ? ' inspector-choice--active' : ''}`}
              onClick={() => onUpdateEdge(edge.id, { mass: 'fresh' })}
            >
              Stable
            </button>
            <button
              type="button"
              disabled={!canMap}
              className={`inspector-choice inspector-choice--warn${currentMass === 'reduced' ? ' inspector-choice--active' : ''}`}
              onClick={() => onUpdateEdge(edge.id, { mass: 'reduced' })}
            >
              Destab
            </button>
            <button
              type="button"
              disabled={!canMap}
              className={`inspector-choice inspector-choice--danger${currentMass === 'critical' ? ' inspector-choice--active' : ''}`}
              onClick={() => onUpdateEdge(edge.id, { mass: 'critical' })}
            >
              Critical
            </button>
          </div>
          <div className="inspector-mass-meta">
            <div className="inspector-mass-meta__row">
              <span>Massa residua ({massEstimate.qualitativePct})</span>
              <strong>
                {massEstimate.minTonnes !== null && massEstimate.maxTonnes !== null
                  ? `${formatTonnes(massEstimate.minTonnes)} – ${formatTonnes(massEstimate.maxTonnes)}`
                  : 'K162 / Codice sconosciuto'}
              </strong>
            </div>
            {massEstimate.maxJumpTonnes !== null && (
              <div className="inspector-mass-meta__row">
                <span>Max Jump</span>
                <strong>{formatTonnes(massEstimate.maxJumpTonnes)}</strong>
              </div>
            )}
          </div>
        </div>

        <div className="inspector-section">
          <span className="inspector-section__label">Stato Vita / EOL</span>
          <div className="inspector-btn-group inspector-btn-group--two">
            <button
              type="button"
              disabled={!canMap}
              className={`inspector-choice${currentLife === 'normal' ? ' inspector-choice--active' : ''}`}
              onClick={() => onUpdateEdge(edge.id, { lifetime: 'normal', observedState: 'fresh' })}
            >
              Normal
            </button>
            <button
              type="button"
              disabled={!canMap}
              className={`inspector-choice inspector-choice--eol${currentLife === 'eol' ? ' inspector-choice--active' : ''}`}
              onClick={() =>
                onUpdateEdge(edge.id, {
                  lifetime: 'eol',
                  observedState: 'eol',
                  maxExpiresAt: Date.now() + 4 * 3_600_000,
                })
              }
            >
              EOL (&lt; 4h)
            </button>
          </div>
        </div>

        {canMap && (
          <div className="inspector-section">
            <label className="inspector-section__label">Incolla Show Info EVE (opzionale)</label>
            <textarea
              className="inspector-textarea"
              value={showInfoText}
              onChange={(e) => setShowInfoDraft({ edgeId: edge.id, text: e.target.value })}
              placeholder="Incolla qui il testo Show Info del wormhole..."
            />
            <div className="inspector-actions">
              <button
                type="button"
                className="inspector-btn-primary"
                disabled={!showInfoText.trim()}
                onClick={() => {
                  onApplyShowInfo(edge.id, showInfoText)
                  setShowInfoDraft({ edgeId: edge.id, text: '' })
                }}
              >
                Applica Show Info
              </button>
              <button
                type="button"
                className="inspector-btn-danger"
                onClick={() => {
                  onDisconnectEdge(edge.id)
                  onClose()
                }}
              >
                Scollega
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
