import { useState } from 'react'
import {
  deleteSystemStructure,
  pasteSystemDscan,
  type SystemStructure,
} from '../../services/intel'
import { formatRelativeAge } from '../../utils/format'

interface StructuresTabProps {
  activeMapId: string
  systemId: number | null
  activeCharacterId: number | null
  canMap: boolean
  structures: SystemStructure[]
  onStructuresChange: (next: SystemStructure[]) => void
  onRefreshMap: () => void
  onError: (msg: string | null) => void
}

export function StructuresTab({
  activeMapId,
  systemId,
  activeCharacterId,
  canMap,
  structures,
  onStructuresChange,
  onRefreshMap,
  onError,
}: StructuresTabProps) {
  const [pasteText, setPasteText] = useState('')
  const [busy, setBusy] = useState(false)

  const handleParse = async () => {
    if (!systemId || !pasteText.trim()) return
    setBusy(true)
    onError(null)
    try {
      const updated = await pasteSystemDscan(activeMapId, systemId, activeCharacterId, pasteText)
      onStructuresChange(updated)
      setPasteText('')
      onRefreshMap()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Errore parsing D-Scan')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (structureId: string) => {
    if (!systemId) return
    setBusy(true)
    try {
      await deleteSystemStructure(activeMapId, systemId, structureId, activeCharacterId)
      onStructuresChange(structures.filter((st) => st.id !== structureId))
      onRefreshMap()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="inspector-section">
      {canMap && (
        <>
          <label className="inspector-section__label">Paste D-Scan (CTRL+A → CTRL+C)</label>
          <textarea
            className="inspector-textarea"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="35832&#9;[TICK] Fortizar&#9;Fortizar&#9;1.2 AU"
          />
          <button
            type="button"
            className="inspector-btn-primary"
            disabled={busy || !pasteText.trim()}
            onClick={() => void handleParse()}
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
                <span className="intel-age">{formatRelativeAge(st.lastSeenAt)}</span>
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
                    disabled={busy}
                    onClick={() => void handleDelete(st.id)}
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
  )
}
