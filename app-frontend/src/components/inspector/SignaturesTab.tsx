import { useState } from 'react'
import {
  createWhPlaceholder,
  deleteSystemSignature,
  pasteSystemSignatures,
  type SignatureGroupType,
  type SystemSignature,
} from '../../services/intel'
import { formatRelativeAge } from '../../utils/format'

interface SignaturesTabProps {
  activeMapId: string
  systemId: number | null
  activeCharacterId: number | null
  canMap: boolean
  signatures: SystemSignature[]
  onSignaturesChange: (next: SystemSignature[]) => void
  onRefreshMap: () => void
  onError: (msg: string | null) => void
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

function buildBookmarkText(sig: SystemSignature): string {
  if (sig.groupType === 'WORMHOLE') return `[${sig.sigCode}] WH${sig.siteName ? ` - ${sig.siteName}` : ''}`
  const label = sig.groupType === 'UNKNOWN' ? 'Sig' : sig.groupType.charAt(0) + sig.groupType.slice(1).toLowerCase()
  return `[${sig.sigCode}] ${label}${sig.siteName ? ` - ${sig.siteName}` : ''}`
}

export function SignaturesTab({
  activeMapId,
  systemId,
  activeCharacterId,
  canMap,
  signatures,
  onSignaturesChange,
  onRefreshMap,
  onError,
}: SignaturesTabProps) {
  const [pasteText, setPasteText] = useState('')
  const [pruneMissing, setPruneMissing] = useState(true)
  const [copiedSigId, setCopiedSigId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleCopyBookmark = async (sig: SystemSignature) => {
    try {
      await navigator.clipboard.writeText(buildBookmarkText(sig))
      setCopiedSigId(sig.id)
      window.setTimeout(() => setCopiedSigId((curr) => (curr === sig.id ? null : curr)), 1500)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleParse = async () => {
    if (!systemId || !pasteText.trim()) return
    setBusy(true)
    onError(null)
    try {
      const updated = await pasteSystemSignatures(activeMapId, systemId, activeCharacterId, pasteText, pruneMissing)
      onSignaturesChange(updated)
      setPasteText('')
      onRefreshMap()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Errore parsing signature')
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (sigId: string) => {
    if (!systemId) return
    setBusy(true)
    try {
      await deleteSystemSignature(activeMapId, systemId, sigId, activeCharacterId)
      onSignaturesChange(signatures.filter((s) => s.id !== sigId))
      onRefreshMap()
    } finally {
      setBusy(false)
    }
  }

  const handleCreatePlaceholder = async (sigCode: string) => {
    if (!systemId) return
    setBusy(true)
    onError(null)
    try {
      const created = await createWhPlaceholder(activeMapId, systemId, activeCharacterId, sigCode)
      onSignaturesChange(signatures.map((s) => (s.sigCode === sigCode ? { ...s, linkedNodeId: created.id } : s)))
      onRefreshMap()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Errore creazione placeholder')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="inspector-section">
      {canMap && (
        <>
          <label className="inspector-section__label">Paste Probe Scan (CTRL+A → CTRL+C)</label>
          <textarea
            className="inspector-textarea"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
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
              disabled={busy || !pasteText.trim()}
              onClick={() => void handleParse()}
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
                <span className="intel-age">{formatRelativeAge(sig.updatedAt)}</span>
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
                    disabled={busy}
                    onClick={() => void handleCreatePlaceholder(sig.sigCode)}
                  >
                    + Unscanned Node
                  </button>
                )}
                {canMap && (
                  <button
                    type="button"
                    className="intel-mini-btn intel-mini-btn--danger"
                    disabled={busy}
                    onClick={() => void handleDelete(sig.id)}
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
  )
}
