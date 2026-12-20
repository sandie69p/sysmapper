import { useEffect, useState } from 'react'
import { WH_EFFECT_DETAILS } from '../constants/whEffects'
import {
  armWhPlaceholder,
  createWhPlaceholder,
  deleteSystemSignature,
  deleteSystemStructure,
  fetchSystemIntel,
  mergeWhPlaceholder,
  pasteSystemDscan,
  pasteSystemSignatures,
  resolveWhPlaceholder,
  type SignatureGroupType,
  type SystemSignature,
  type SystemStructure,
} from '../services/intel'
import { resolveSystemById, searchSystemsByName } from '../services/systemResolver'
import type { ResolvedSystem } from '../types/eve'
import type { RopeConnection, SystemNodeData, WhLifetime, WhMass } from '../types/mapper'
import { roundSecurity } from '../utils/security'
import { estimateRemainingMass, formatTonnes } from '../utils/whShowInfo'
import './InspectorPanel.css'

interface InspectorPanelProps {
  node: SystemNodeData | null
  edge: RopeConnection | null
  nodes: SystemNodeData[]
  connections: RopeConnection[]
  activeMapId: string
  activeCharacterId: number | null
  canMap: boolean
  onUpdateEdge: (edgeId: string, patch: Partial<RopeConnection>) => void
  onApplyShowInfo: (edgeId: string, rawText: string) => void
  onDisconnectEdge: (edgeId: string) => void
  onDeleteNode: (nodeId: string) => void
  onRefreshMap: () => void
  onClose: () => void
}

type NodeTab = 'overview' | 'signatures' | 'structures'

function formatAge(ts?: number | null): string {
  if (!ts) return '—'
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `${diffH}h ago`
  return `${Math.floor(diffH / 24)}d ago`
}

function buildBookmarkText(sig: SystemSignature): string {
  if (sig.groupType === 'WORMHOLE') return `[${sig.sigCode}] WH${sig.siteName ? ` - ${sig.siteName}` : ''}`
  const label = sig.groupType === 'UNKNOWN' ? 'Sig' : sig.groupType.charAt(0) + sig.groupType.slice(1).toLowerCase()
  return `[${sig.sigCode}] ${label}${sig.siteName ? ` - ${sig.siteName}` : ''}`
}

const SIG_BADGE_CLASS: Record<SignatureGroupType, string> = {
  WORMHOLE: 'intel-badge--wh',
  RELIC: 'intel-badge--relic',
  DATA: 'intel-badge--data',
  GAS: 'intel-badge--gas',
  COMBAT: 'intel-badge--combat',
  ORE: 'intel-badge--ore',
  UNKNOWN: 'intel-badge--unknown',
}

export function InspectorPanel({
  node,
  edge,
  nodes,
  connections,
  activeMapId,
  activeCharacterId,
  canMap,
  onUpdateEdge,
  onApplyShowInfo,
  onDisconnectEdge,
  onDeleteNode,
  onRefreshMap,
  onClose,
}: InspectorPanelProps) {
  const [regionInfo, setRegionInfo] = useState<{ systemId: number; name: string } | null>(null)
  const [showInfoDraft, setShowInfoDraft] = useState<{ edgeId: string; text: string }>({ edgeId: '', text: '' })
  const [nodeTab, setNodeTab] = useState<NodeTab>('overview')
  const [signatures, setSignatures] = useState<SystemSignature[]>([])
  const [structures, setStructures] = useState<SystemStructure[]>([])
  const [sigPasteText, setSigPasteText] = useState('')
  const [pruneMissing, setPruneMissing] = useState(true)
  const [dscanPasteText, setDscanPasteText] = useState('')
  const [copiedSigId, setCopiedSigId] = useState<string | null>(null)
  const [intelBusy, setIntelBusy] = useState(false)
  const [intelError, setIntelError] = useState<string | null>(null)
  const [resolveQuery, setResolveQuery] = useState('')
  const [resolveResults, setResolveResults] = useState<ResolvedSystem[]>([])

  const nodeSystemId = node && !node.placeholder ? node.solarSystemId ?? null : null

  useEffect(() => {
    if (!nodeSystemId) return
    let cancelled = false
    void resolveSystemById(nodeSystemId)
      .then((res) => {
        if (!cancelled && res.regionName) {
          setRegionInfo({ systemId: nodeSystemId, name: res.regionName })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [nodeSystemId])

  useEffect(() => {
    if (!nodeSystemId) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void fetchSystemIntel(activeMapId, nodeSystemId, activeCharacterId).then((intel) => {
        if (!cancelled) {
          setSignatures(intel.signatures ?? [])
          setStructures(intel.structures ?? [])
        }
      })
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [activeMapId, nodeSystemId, activeCharacterId])

  useEffect(() => {
    if (!node?.placeholder || resolveQuery.trim().length < 2) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void searchSystemsByName(resolveQuery).then((res) => {
        if (!cancelled) setResolveResults(res)
      })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [node?.placeholder, resolveQuery])

  const regionName = regionInfo && regionInfo.systemId === nodeSystemId ? regionInfo.name : null
  const showInfoText = edge && showInfoDraft.edgeId === edge.id ? showInfoDraft.text : ''

  if (!node && !edge) return null

  const handleCopyBookmark = async (sig: SystemSignature) => {
    try {
      await navigator.clipboard.writeText(buildBookmarkText(sig))
      setCopiedSigId(sig.id)
      window.setTimeout(() => setCopiedSigId((curr) => (curr === sig.id ? null : curr)), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleParseSignatures = async () => {
    if (!nodeSystemId || !sigPasteText.trim()) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      const updated = await pasteSystemSignatures(activeMapId, nodeSystemId, activeCharacterId, sigPasteText, pruneMissing)
      setSignatures(updated)
      setSigPasteText('')
      onRefreshMap()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore parsing signature')
    } finally {
      setIntelBusy(false)
    }
  }

  const handleDeleteSignature = async (sigId: string) => {
    if (!nodeSystemId) return
    setIntelBusy(true)
    try {
      await deleteSystemSignature(activeMapId, nodeSystemId, sigId, activeCharacterId)
      setSignatures((prev) => prev.filter((s) => s.id !== sigId))
      onRefreshMap()
    } finally {
      setIntelBusy(false)
    }
  }

  const handleCreatePlaceholder = async (sigCode: string) => {
    if (!nodeSystemId) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      const created = await createWhPlaceholder(activeMapId, nodeSystemId, activeCharacterId, sigCode)
      setSignatures((prev) => prev.map((s) => (s.sigCode === sigCode ? { ...s, linkedNodeId: created.id } : s)))
      onRefreshMap()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore creazione placeholder')
    } finally {
      setIntelBusy(false)
    }
  }

  const handleParseDscan = async () => {
    if (!nodeSystemId || !dscanPasteText.trim()) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      const updated = await pasteSystemDscan(activeMapId, nodeSystemId, activeCharacterId, dscanPasteText)
      setStructures(updated)
      setDscanPasteText('')
      onRefreshMap()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore parsing D-Scan')
    } finally {
      setIntelBusy(false)
    }
  }

  const handleDeleteStructure = async (structureId: string) => {
    if (!nodeSystemId) return
    setIntelBusy(true)
    try {
      await deleteSystemStructure(activeMapId, nodeSystemId, structureId, activeCharacterId)
      setStructures((prev) => prev.filter((st) => st.id !== structureId))
      onRefreshMap()
    } finally {
      setIntelBusy(false)
    }
  }

  const handleResolvePlaceholder = async (targetSystemId: number) => {
    if (!node) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      await resolveWhPlaceholder(activeMapId, node.id, targetSystemId, activeCharacterId)
      setResolveQuery('')
      setResolveResults([])
      onRefreshMap()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore risoluzione placeholder')
    } finally {
      setIntelBusy(false)
    }
  }

  const handleArmPlaceholder = async () => {
    if (!node) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      await armWhPlaceholder(activeMapId, node.id, activeCharacterId)
      onRefreshMap()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore attivazione target salto')
    } finally {
      setIntelBusy(false)
    }
  }

  const handleMergePlaceholder = async (targetNodeId: string) => {
    if (!node) return
    setIntelBusy(true)
    setIntelError(null)
    try {
      await mergeWhPlaceholder(activeMapId, node.id, targetNodeId, activeCharacterId)
      onRefreshMap()
      onClose()
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Errore merge segnaposto')
    } finally {
      setIntelBusy(false)
    }
  }

  const mergeableNeighbors: SystemNodeData[] = (() => {
    if (!node || !node.placeholder) return []
    const parentIds = new Set<string>()
    for (const c of connections) {
      if (c.a === node.id) parentIds.add(c.b)
      else if (c.b === node.id) parentIds.add(c.a)
    }
    const candidateIds = new Set<string>()
    for (const c of connections) {
      if (parentIds.has(c.a) && c.b !== node.id && !parentIds.has(c.b)) {
        candidateIds.add(c.b)
      } else if (parentIds.has(c.b) && c.a !== node.id && !parentIds.has(c.a)) {
        candidateIds.add(c.a)
      }
    }
    return nodes.filter((n) => candidateIds.has(n.id) && !n.placeholder)
  })()

  return (
    <aside
      className="inspector-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {node && node.placeholder && (
        <>
          <div className="inspector-panel__header">
            <div className="inspector-panel__title-wrap">
              <span className="inspector-panel__title">{node.placeholderLabel || 'Unscanned WH'}</span>
              <span className="inspector-panel__badge">?</span>
            </div>
            <button type="button" className="inspector-panel__close" onClick={onClose} title="Chiudi">
              ×
            </button>
          </div>
          <div className="inspector-panel__body">
            {node.sourceSignatureCode && (
              <div className="inspector-kv">
                <div className="inspector-kv__k">Signature Origine</div>
                <div className="inspector-kv__v">{node.sourceSignatureCode}</div>
              </div>
            )}
            <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>
              Questo segnaposto si risolverà automaticamente al primo salto wormhole dal sistema
              padre, oppure assegna un sistema manualmente:
            </p>
            {canMap && (
              <>
                <button
                  type="button"
                  className={node.armedForJump ? 'inspector-btn-primary' : 'intel-mini-btn intel-mini-btn--mint'}
                  style={{ width: '100%', padding: '7px 10px', justifyContent: 'center' }}
                  disabled={intelBusy || Boolean(node.armedForJump)}
                  onClick={() => void handleArmPlaceholder()}
                >
                  {node.armedForJump ? '● Armed for Next Jump' : 'Arm for Next Jump'}
                </button>
                {mergeableNeighbors.length > 0 && (
                  <div className="inspector-section">
                    <label className="inspector-section__label">Merge into existing neighbor</label>
                    <div className="intel-list">
                      {mergeableNeighbors.map((neighbor) => (
                        <button
                          key={neighbor.id}
                          type="button"
                          className="intel-resolve-btn"
                          disabled={intelBusy}
                          onClick={() => void handleMergePlaceholder(neighbor.id)}
                        >
                          <span>Merge into {neighbor.alias || neighbor.name}</span>
                          <span className="intel-badge intel-badge--wh">{neighbor.systemClass.toUpperCase()}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="inspector-section">
                  <label className="inspector-section__label">Risolvi sistema manualmente</label>
                  <input
                    type="text"
                    className="inspector-input"
                    style={{ textTransform: 'none' }}
                    value={resolveQuery}
                    onChange={(e) => setResolveQuery(e.target.value)}
                    placeholder="Cerca es. J123456 o Jita..."
                  />
                  {resolveQuery.trim().length >= 2 && resolveResults.length > 0 && (
                    <div className="intel-list">
                      {resolveResults.map((sys) => (
                        <button
                          key={sys.solarSystemId}
                          type="button"
                          className="intel-resolve-btn"
                          disabled={intelBusy}
                          onClick={() => void handleResolvePlaceholder(sys.solarSystemId)}
                        >
                          <span>{sys.name}</span>
                          <span className="intel-badge intel-badge--wh">{sys.systemClass.toUpperCase()}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="inspector-btn-danger"
                  onClick={() => {
                    onDeleteNode(node.id)
                    onClose()
                  }}
                >
                  Elimina segnaposto
                </button>
              </>
            )}
            {intelError && <div className="intel-error">{intelError}</div>}
          </div>
        </>
      )}

      {node && !node.placeholder && (() => {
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

            <div className="inspector-tabs">
              <button
                type="button"
                className={`inspector-tab${nodeTab === 'overview' ? ' inspector-tab--active' : ''}`}
                onClick={() => setNodeTab('overview')}
              >
                Overview
              </button>
              <button
                type="button"
                className={`inspector-tab${nodeTab === 'signatures' ? ' inspector-tab--active' : ''}`}
                onClick={() => setNodeTab('signatures')}
              >
                Signatures ({signatures.length})
              </button>
              <button
                type="button"
                className={`inspector-tab${nodeTab === 'structures' ? ' inspector-tab--active' : ''}`}
                onClick={() => setNodeTab('structures')}
              >
                Structures ({structures.length})
              </button>
            </div>

            <div className="inspector-panel__body">
              {intelError && <div className="intel-error">{intelError}</div>}

              {nodeTab === 'overview' && (
                <>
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
                </>
              )}

              {nodeTab === 'signatures' && (
                <div className="inspector-section">
                  {canMap && (
                    <>
                      <label className="inspector-section__label">Paste Probe Scan (CTRL+A → CTRL+C)</label>
                      <textarea
                        className="inspector-textarea"
                        value={sigPasteText}
                        onChange={(e) => setSigPasteText(e.target.value)}
                        placeholder="ABC-123&#9;Cosmic Signature&#9;Wormhole&#9;..."
                      />
                      <div className="intel-paste-bar">
                        <label className="intel-checkbox">
                          <input
                            type="checkbox"
                            checked={pruneMissing}
                            onChange={(e) => setPruneMissing(e.target.checked)}
                          />
                          Remove disappeared signatures
                        </label>
                        <button
                          type="button"
                          className="inspector-btn-primary"
                          disabled={intelBusy || !sigPasteText.trim()}
                          onClick={() => void handleParseSignatures()}
                        >
                          Parse Scan
                        </button>
                      </div>
                    </>
                  )}

                  {signatures.length === 0 ? (
                    <div className="intel-empty">Nessuna signature salvata per questo sistema.</div>
                  ) : (
                    <div className="intel-list">
                      {signatures.map((sig) => (
                        <div key={sig.id} className="intel-row">
                          <div className="intel-row__top">
                            <span className="intel-code">{sig.sigCode}</span>
                            <span className={`intel-badge ${SIG_BADGE_CLASS[sig.groupType] ?? 'intel-badge--unknown'}`}>
                              {sig.groupType}
                            </span>
                            <span className="intel-age">{formatAge(sig.updatedAt)}</span>
                          </div>
                          {sig.siteName && <div className="intel-site">{sig.siteName}</div>}
                          <div className="intel-row__actions">
                            <button
                              type="button"
                              className="intel-mini-btn"
                              onClick={() => void handleCopyBookmark(sig)}
                              title="Copia bookmark"
                            >
                              {copiedSigId === sig.id ? 'Copiato!' : 'Copy BM'}
                            </button>
                            {canMap && sig.groupType === 'WORMHOLE' && !sig.linkedNodeId && (
                              <button
                                type="button"
                                className="intel-mini-btn intel-mini-btn--mint"
                                disabled={intelBusy}
                                onClick={() => void handleCreatePlaceholder(sig.sigCode)}
                              >
                                + Unscanned Node
                              </button>
                            )}
                            {canMap && (
                              <button
                                type="button"
                                className="intel-mini-btn intel-mini-btn--danger"
                                disabled={intelBusy}
                                onClick={() => void handleDeleteSignature(sig.id)}
                                title="Elimina signature"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {nodeTab === 'structures' && (
                <div className="inspector-section">
                  {canMap && (
                    <>
                      <label className="inspector-section__label">Paste D-Scan (CTRL+A → CTRL+C)</label>
                      <textarea
                        className="inspector-textarea"
                        value={dscanPasteText}
                        onChange={(e) => setDscanPasteText(e.target.value)}
                        placeholder="35832&#9;[TICK] Fortizar&#9;Fortizar&#9;1.2 AU"
                      />
                      <button
                        type="button"
                        className="inspector-btn-primary"
                        disabled={intelBusy || !dscanPasteText.trim()}
                        onClick={() => void handleParseDscan()}
                      >
                        Parse D-Scan
                      </button>
                    </>
                  )}

                  {structures.length === 0 ? (
                    <div className="intel-empty">Nessuna struttura rilevata via D-Scan.</div>
                  ) : (
                    <div className="intel-list">
                      {structures.map((st) => (
                        <div key={st.id} className="intel-row">
                          <div className="intel-row__top">
                            <span className="intel-badge intel-badge--struct">{st.category}</span>
                            <span className="intel-age">{formatAge(st.lastSeenAt)}</span>
                          </div>
                          <div className="intel-site">
                            {st.structureName}
                            {st.corporationTicker ? ` [${st.corporationTicker}]` : ''}
                          </div>
                          <div className="intel-row__actions">
                            <span className="intel-type">{st.typeName}</span>
                            {canMap && (
                              <button
                                type="button"
                                className="intel-mini-btn intel-mini-btn--danger"
                                disabled={intelBusy}
                                onClick={() => void handleDeleteStructure(st.id)}
                                title="Elimina struttura"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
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
