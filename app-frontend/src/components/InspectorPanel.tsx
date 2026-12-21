import { useEffect, useState } from 'react'
import {
  fetchSystemIntel,
  type SystemSignature,
  type SystemStructure,
} from '../services/intel'
import { resolveSystemById } from '../services/systemResolver'
import type { RopeConnection, SystemNodeData } from '../types/mapper'
import { LinkInspector } from './inspector/LinkInspector'
import { NodeOverviewTab } from './inspector/NodeOverviewTab'
import { PlaceholderInspector } from './inspector/PlaceholderInspector'
import { SignaturesTab } from './inspector/SignaturesTab'
import { StructuresTab } from './inspector/StructuresTab'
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
  const [nodeTab, setNodeTab] = useState<NodeTab>('overview')
  const [signatures, setSignatures] = useState<SystemSignature[]>([])
  const [structures, setStructures] = useState<SystemStructure[]>([])
  const [intelError, setIntelError] = useState<string | null>(null)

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

  if (!node && !edge) return null

  const regionName = regionInfo && regionInfo.systemId === nodeSystemId ? regionInfo.name : null

  return (
    <aside
      className="inspector-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {node && node.placeholder && (
        <PlaceholderInspector
          node={node}
          nodes={nodes}
          connections={connections}
          activeMapId={activeMapId}
          activeCharacterId={activeCharacterId}
          canMap={canMap}
          onDeleteNode={onDeleteNode}
          onRefreshMap={onRefreshMap}
          onClose={onClose}
        />
      )}

      {node && !node.placeholder && (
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
            {nodeTab === 'overview' && <NodeOverviewTab node={node} regionName={regionName} />}
            {nodeTab === 'signatures' && (
              <SignaturesTab
                activeMapId={activeMapId}
                systemId={nodeSystemId}
                activeCharacterId={activeCharacterId}
                canMap={canMap}
                signatures={signatures}
                onSignaturesChange={setSignatures}
                onRefreshMap={onRefreshMap}
                onError={setIntelError}
              />
            )}
            {nodeTab === 'structures' && (
              <StructuresTab
                activeMapId={activeMapId}
                systemId={nodeSystemId}
                activeCharacterId={activeCharacterId}
                canMap={canMap}
                structures={structures}
                onStructuresChange={setStructures}
                onRefreshMap={onRefreshMap}
                onError={setIntelError}
              />
            )}
          </div>
        </>
      )}

      {edge && (
        <LinkInspector
          edge={edge}
          nodes={nodes}
          canMap={canMap}
          onUpdateEdge={onUpdateEdge}
          onApplyShowInfo={onApplyShowInfo}
          onDisconnectEdge={onDisconnectEdge}
          onClose={onClose}
        />
      )}
    </aside>
  )
}
