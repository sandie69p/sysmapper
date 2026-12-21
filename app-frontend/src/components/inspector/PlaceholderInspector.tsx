import { useEffect, useState } from 'react'
import {
  armWhPlaceholder,
  mergeWhPlaceholder,
  resolveWhPlaceholder,
} from '../../services/intel'
import { searchSystemsByName } from '../../services/systemResolver'
import type { ResolvedSystem } from '../../types/eve'
import type { RopeConnection, SystemNodeData } from '../../types/mapper'

interface PlaceholderInspectorProps {
  node: SystemNodeData
  nodes: SystemNodeData[]
  connections: RopeConnection[]
  activeMapId: string
  activeCharacterId: number | null
  canMap: boolean
  onDeleteNode: (nodeId: string) => void
  onRefreshMap: () => void
  onClose: () => void
}

export function PlaceholderInspector({
  node,
  nodes,
  connections,
  activeMapId,
  activeCharacterId,
  canMap,
  onDeleteNode,
  onRefreshMap,
  onClose,
}: PlaceholderInspectorProps) {
  const [resolveQuery, setResolveQuery] = useState('')
  const [resolveResults, setResolveResults] = useState<ResolvedSystem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (resolveQuery.trim().length < 2) return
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
  }, [resolveQuery])

  const mergeableNeighbors: SystemNodeData[] = (() => {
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

  const runAction = async (fn: () => Promise<void>, fallbackMsg: string) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMsg)
    } finally {
      setBusy(false)
    }
  }

  return (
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
              disabled={busy || Boolean(node.armedForJump)}
              onClick={() =>
                void runAction(async () => {
                  await armWhPlaceholder(activeMapId, node.id, activeCharacterId)
                  onRefreshMap()
                }, 'Errore attivazione target salto')
              }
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
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await mergeWhPlaceholder(activeMapId, node.id, neighbor.id, activeCharacterId)
                          onRefreshMap()
                          onClose()
                        }, 'Errore merge segnaposto')
                      }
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
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await resolveWhPlaceholder(activeMapId, node.id, sys.solarSystemId, activeCharacterId)
                          setResolveQuery('')
                          setResolveResults([])
                          onRefreshMap()
                        }, 'Errore risoluzione placeholder')
                      }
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
        {error && <div className="intel-error">{error}</div>}
      </div>
    </>
  )
}
