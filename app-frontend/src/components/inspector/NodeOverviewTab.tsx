import { WH_EFFECT_DETAILS } from '../../constants/whEffects'
import type { SystemNodeData } from '../../types/mapper'
import { roundSecurity } from '../../utils/security'

interface NodeOverviewTabProps {
  node: SystemNodeData
  regionName: string | null
}

export function NodeOverviewTab({ node, regionName }: NodeOverviewTabProps) {
  const pilotCount = node.pilotCount ?? 0
  const effectKey = node.effect && node.effect !== 'No Effect' ? node.effect : null
  const effectDetail = effectKey ? WH_EFFECT_DETAILS[effectKey] : null

  return (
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
  )
}
