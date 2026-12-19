import { useEffect, useState } from 'react'
import { WH_EFFECT_DETAILS } from '../constants/whEffects'
import { resolveSystemById } from '../services/systemResolver'
import type { RopeConnection, SystemNodeData, WhLifetime, WhMass } from '../types/mapper'
import { roundSecurity } from '../utils/security'
import { estimateRemainingMass, formatTonnes } from '../utils/whShowInfo'
import './InspectorPanel.css'

interface InspectorPanelProps {
  node: SystemNodeData | null
  edge: RopeConnection | null
  nodes: SystemNodeData[]
  canMap: boolean
  onUpdateEdge: (edgeId: string, patch: Partial<RopeConnection>) => void
  onApplyShowInfo: (edgeId: string, rawText: string) => void
  onDisconnectEdge: (edgeId: string) => void
  onClose: () => void
}

export function InspectorPanel({
  node,
  edge,
  nodes,
  canMap,
  onUpdateEdge,
  onApplyShowInfo,
  onDisconnectEdge,
  onClose,
}: InspectorPanelProps) {
  const [regionInfo, setRegionInfo] = useState<{ systemId: number; name: string } | null>(null)
  const [showInfoDraft, setShowInfoDraft] = useState<{ edgeId: string; text: string }>({ edgeId: '', text: '' })

  useEffect(() => {
    const sysId = node?.solarSystemId
    if (!sysId) return
    let cancelled = false
    void resolveSystemById(sysId)
      .then((res) => {
        if (!cancelled && res.regionName) {
          setRegionInfo({ systemId: sysId, name: res.regionName })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [node?.solarSystemId])

  const regionName = regionInfo && regionInfo.systemId === node?.solarSystemId ? regionInfo.name : null
  const showInfoText = edge && showInfoDraft.edgeId === edge.id ? showInfoDraft.text : ''

  if (!node && !edge) return null

  return (
    <aside
      className="inspector-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {node && (() => {
        const pilotCount = node.pilotCount ?? 0
        const effectKey = node.effect && node.effect !== 'No Effect' ? node.effect : null
        const effectDetail = effectKey ? WH_EFFECT_DETAILS[effectKey] : null

        return (
          <>
            <div className="inspector-panel__header">
              <div className="inspector-panel__title-wrap">
                <span className="inspector-panel__title">{node.alias || node.name}</span>
                <span className="inspector-panel__badge">{node.systemClass.toUpperCase()}</span>
              </div>
              <button type="button" className="inspector-panel__close" onClick={onClose} title="Chiudi">
                ×
              </button>
            </div>

            <div className="inspector-panel__body">
              <div className="inspector-kv-grid">
                <div className="inspector-kv">
                  <div className="inspector-kv__k">Sistema</div>
                  <div className="inspector-kv__v">{node.name}</div>
                </div>
                <div className="inspector-kv">
                  <div className="inspector-kv__k">Sicurezza</div>
                  <div className="inspector-kv__v">
                    {node.securityStatus !== undefined ? roundSecurity(node.securityStatus).toFixed(1) : '—'}
                  </div>
                </div>
                <div className="inspector-kv">
                  <div className="inspector-kv__k">Regione</div>
                  <div className="inspector-kv__v">{regionName || '—'}</div>
                </div>
                <div className="inspector-kv">
                  <div className="inspector-kv__k">Shattered</div>
                  <div className="inspector-kv__v">{node.shattered && node.shattered !== 'none' ? node.shattered : 'No'}</div>
                </div>
              </div>

              {effectKey && (
                <div className="inspector-section">
                  <span className="inspector-section__label">Effetto Wormhole</span>
                  <div className="inspector-effect-card">
                    <div className="inspector-effect-card__name">{effectKey}</div>
                    {effectDetail && (
                      <>
                        <div className="inspector-effect-card__summary">{effectDetail.summary}</div>
                        <ul className="inspector-effect-card__list">
                          {effectDetail.modifiers.map((m) => (
                            <li key={m}>{m}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              )}

              {node.statics && node.statics.length > 0 && (
                <div className="inspector-section">
                  <span className="inspector-section__label">Statici</span>
                  <div className="inspector-pills">
                    {node.statics.map((s, idx) => (
                      <span key={`${s.code}-${idx}`} className="inspector-pill">
                        {s.code} → {s.dest.toUpperCase()}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="inspector-section">
                <span className="inspector-section__label">Presenza anonima</span>
                <div className="inspector-kv">
                  <div className="inspector-kv__k">Piloti nel sistema</div>
                  <div className="inspector-kv__v">{pilotCount}</div>
                </div>
              </div>
            </div>
          </>
        )
      })()}

      {edge && (() => {
        const nodeA = nodes.find((n) => n.id === edge.a)
        const nodeB = nodes.find((n) => n.id === edge.b)
        const currentMass: WhMass = edge.mass ?? 'fresh'
        const currentLife: WhLifetime = edge.lifetime ?? 'normal'
        const massEstimate = estimateRemainingMass(edge.whCode, currentMass)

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
      })()}
    </aside>
  )
}
