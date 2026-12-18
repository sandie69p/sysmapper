import { useState } from 'react'
import type { RopeConnection } from '../types/mapper'
import { formatRemainingMs } from '../utils/whShowInfo'
import './WhInspectPopover.css'

interface WhInspectPopoverProps {
  edge: RopeConnection
  x: number
  y: number
  now: number
  onApplyShowInfo: (edgeId: string, rawText: string) => void
  onDisconnect: (edgeId: string) => void
  onClose: () => void
}

export function WhInspectPopover({
  edge,
  x,
  y,
  now,
  onApplyShowInfo,
  onDisconnect,
  onClose,
}: WhInspectPopoverProps) {
  const [text, setText] = useState('')

  const minRem = edge.minExpiresAt ? formatRemainingMs(edge.minExpiresAt - now) : '—'
  const maxRem = edge.maxExpiresAt ? formatRemainingMs(edge.maxExpiresAt - now) : '—'
  const isExpired = Boolean(edge.maxExpiresAt && now >= edge.maxExpiresAt)

  const left = Math.min(Math.max(12, x - 145), window.innerWidth - 306)
  const top = Math.min(Math.max(12, y + 12), window.innerHeight - 250)

  const apply = (raw: string) => {
    if (!raw.trim()) return
    onApplyShowInfo(edge.id, raw)
    setText('')
  }

  return (
    <div
      className="wh-popover"
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="wh-popover__head">
        <span>
          Wormhole {edge.whCode ? <strong className="wh-popover__code">{edge.whCode}</strong> : null}
        </span>
        <button type="button" className="wh-popover__close" onClick={onClose} aria-label="Chiudi">
          ×
        </button>
      </div>

      <div className="wh-popover__stats">
        <div>
          <span className="wh-popover__lbl">Garantito</span>
          <span className="wh-popover__val">{isExpired ? 'Scaduto' : minRem}</span>
        </div>
        <div>
          <span className="wh-popover__lbl">Max</span>
          <span className="wh-popover__val">{isExpired ? 'Scaduto' : maxRem}</span>
        </div>
        <div>
          <span className="wh-popover__lbl">Massa</span>
          <span className={`wh-popover__val wh-popover__mass--${edge.mass ?? 'fresh'}`}>
            {edge.mass ?? 'fresh'}
          </span>
        </div>
      </div>

      <textarea
        className="wh-popover__input"
        rows={3}
        value={text}
        placeholder="Incolla qui lo Show Info del wormhole..."
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text')
          if (pasted) {
            e.preventDefault()
            apply(pasted)
          }
        }}
      />

      <div className="wh-popover__actions">
        <button
          type="button"
          className="wh-popover__btn-danger"
          onClick={() => {
            onDisconnect(edge.id)
            onClose()
          }}
        >
          Scollega
        </button>
        <button type="button" className="wh-popover__btn-primary" onClick={() => apply(text)}>
          Aggiorna
        </button>
      </div>
    </div>
  )
}
