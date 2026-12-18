import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useEveTracker } from '../hooks/useEveTracker'
import { createRope, ropeToSvgPath, stepRope, type Rect, type RopeState, type Vec2 } from '../physics/rope'
import { checkStargateLink } from '../services/systemResolver'
import type { ResolvedSystem } from '../types/eve'
import { canonicalEdgeId, type ConnectionType, type RopeConnection, type SystemNodeData, type WhObservedState } from '../types/mapper'
import { computePortsByNode } from '../utils/ports'
import { applyWhShowInfo } from '../utils/whShowInfo'
import { EveAuthBar } from './EveAuthBar'
import { SystemBuilder } from './SystemBuilder'
import { SystemNode } from './SystemNode'
import { WhInspectPopover } from './WhInspectPopover'
import './MapperCanvas.css'

const MAP_STORAGE_KEY = 'wh_mapper_map_v3'
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.0

interface Viewport {
  x: number
  y: number
  zoom: number
}

interface MapperCanvasProps {
  initialNodes: SystemNodeData[]
  initialConnections: RopeConnection[]
}

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
}

function normalizeConnections(rawList: unknown[]): RopeConnection[] {
  const seen = new Set<string>()
  const result: RopeConnection[] = []
  for (const item of rawList) {
    const rec = item as Record<string, unknown>
    const n1 = String(rec.a ?? rec.fromNode ?? '')
    const n2 = String(rec.b ?? rec.toNode ?? '')
    if (!n1 || !n2 || n1 === n2) continue
    const [a, b] = [n1, n2].sort()
    const id = canonicalEdgeId(a, b)
    if (seen.has(id)) continue
    seen.add(id)
    const connectionType = (rec.connectionType as ConnectionType | undefined) ?? 'wormhole'
    result.push({
      id,
      a,
      b,
      connectionType,
      ...(typeof rec.whCode === 'string' ? { whCode: rec.whCode } : {}),
      ...(rec.lifetime === 'normal' || rec.lifetime === 'eol' ? { lifetime: rec.lifetime } : {}),
      ...(rec.mass === 'fresh' || rec.mass === 'reduced' || rec.mass === 'critical' ? { mass: rec.mass } : {}),
      ...(typeof rec.minExpiresAt === 'number' ? { minExpiresAt: rec.minExpiresAt } : {}),
      ...(typeof rec.maxExpiresAt === 'number' ? { maxExpiresAt: rec.maxExpiresAt } : {}),
      ...(typeof rec.lastObsAt === 'number' ? { lastObsAt: rec.lastObsAt } : {}),
      ...(rec.observedState ? { observedState: rec.observedState as WhObservedState } : {}),
    })
  }
  return result
}

function loadSavedMap(fallbackNodes: SystemNodeData[], fallbackConnections: RopeConnection[]) {
  try {
    localStorage.removeItem('wh_mapper_map_v1')
    localStorage.removeItem('wh_mapper_map_v2')
    const raw = localStorage.getItem(MAP_STORAGE_KEY)
    if (!raw) return { nodes: fallbackNodes, connections: normalizeConnections(fallbackConnections) }
    const parsed = JSON.parse(raw) as { nodes?: SystemNodeData[]; connections?: unknown[] }
    if (Array.isArray(parsed.nodes) && Array.isArray(parsed.connections)) {
      return { nodes: parsed.nodes, connections: normalizeConnections(parsed.connections) }
    }
  } catch {
    // ignore corrupted storage
  }
  return { nodes: fallbackNodes, connections: normalizeConnections(fallbackConnections) }
}

export function MapperCanvas({ initialNodes, initialConnections }: MapperCanvasProps) {
  const [saved] = useState(() => loadSavedMap(initialNodes, initialConnections))
  const [nodes, setNodes] = useState<SystemNodeData[]>(saved.nodes)
  const [connections, setConnections] = useState<RopeConnection[]>(saved.connections)
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 })
  const [isPanning, setIsPanning] = useState(false)
  const [linkingFromId, setLinkingFromId] = useState<string | null>(null)
  const [inspectState, setInspectState] = useState<{ connId: string; x: number; y: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [dbHydrated, setDbHydrated] = useState(false)

  const canvasRef = useRef<HTMLElement | null>(null)
  const nodesRef = useRef(nodes)
  const connectionsRef = useRef(connections)
  const viewportRef = useRef(viewport)
  const nodeElsRef = useRef(new Map<string, HTMLDivElement>())
  const spaceDownRef = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    nodesRef.current = nodes
  }, [nodes])

  useEffect(() => {
    connectionsRef.current = connections
  }, [connections])

  useEffect(() => {
    viewportRef.current = viewport
  }, [viewport])

  const getNodeSize = useCallback((id: string) => {
    const el = nodeElsRef.current.get(id)
    return { w: el?.offsetWidth ?? 284, h: el?.offsetHeight ?? 76 }
  }, [])

  const portsByNode = useMemo(() => computePortsByNode(nodes, connections), [nodes, connections])

  const screenToWorld = useCallback((clientX: number, clientY: number): Vec2 => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const sx = clientX - (rect?.left ?? 0)
    const sy = clientY - (rect?.top ?? 0)
    const vp = viewportRef.current
    return { x: (sx - vp.x) / vp.zoom, y: (sy - vp.y) / vp.zoom }
  }, [])

  const zoomAtPoint = useCallback((clientX: number, clientY: number, nextZoomRaw: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const sx = clientX - (rect?.left ?? 0)
    const sy = clientY - (rect?.top ?? 0)
    setViewport((prev) => {
      const nextZoom = clampZoom(nextZoomRaw)
      if (nextZoom === prev.zoom) return prev
      const wx = (sx - prev.x) / prev.zoom
      const wy = (sy - prev.y) / prev.zoom
      return {
        x: sx - wx * nextZoom,
        y: sy - wy * nextZoom,
        zoom: nextZoom,
      }
    })
  }, [])

  // Non-passive wheel listener for cursor-centered zoom
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = Math.exp(-e.deltaY * 0.0012)
      zoomAtPoint(e.clientX, e.clientY, viewportRef.current.zoom * factor)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAtPoint])

  // Track Spacebar for Space + drag panning
  useEffect(() => {
    const isInput = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isInput(e.target)) spaceDownRef.current = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceDownRef.current = false
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  // Load persisted map from eve_mapper.db on mount if present
  useEffect(() => {
    let cancelled = false
    fetch('/api/map')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { nodes?: SystemNodeData[]; connections?: unknown[] } | null) => {
        if (cancelled || !data) return
        if ((data.nodes?.length ?? 0) > 0 || (data.connections?.length ?? 0) > 0) {
          setNodes(data.nodes ?? [])
          setConnections(normalizeConnections(data.connections ?? []))
        } else if (connectionsRef.current.length > 0) {
          void Promise.all(
            connectionsRef.current.map(async (c) => {
              const nA = nodesRef.current.find((n) => n.id === c.a)
              const nB = nodesRef.current.find((n) => n.id === c.b)
              const isK = (cls?: string) => cls === 'hs' || cls === 'ls' || cls === 'ns'
              if (nA?.solarSystemId && nB?.solarSystemId && isK(nA.systemClass) && isK(nB.systemClass)) {
                const isGate = await checkStargateLink(nA.solarSystemId, nB.solarSystemId)
                return { ...c, connectionType: (isGate ? 'stargate' : 'wormhole') as ConnectionType }
              }
              return c
            }),
          ).then((updated) => {
            if (!cancelled) setConnections(updated)
          })
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setDbHydrated(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Persist to localStorage & eve_mapper.db (debounced)
  useEffect(() => {
    localStorage.setItem(MAP_STORAGE_KEY, JSON.stringify({ nodes, connections }))
    if (!dbHydrated) return
    const timer = window.setTimeout(() => {
      fetch('/api/map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes, connections }),
      }).catch(() => {})
    }, 250)
    return () => window.clearTimeout(timer)
  }, [nodes, connections, dbHydrated])

  const addUndirectedEdge = useCallback(async (id1: string, id2: string, sysId1?: number, sysId2?: number) => {
    if (id1 === id2) return
    const [a, b] = [id1, id2].sort()
    const id = canonicalEdgeId(a, b)
    if (connectionsRef.current.some((c) => c.id === id)) return

    const nA = nodesRef.current.find((n) => n.id === id1)
    const nB = nodesRef.current.find((n) => n.id === id2)
    const s1 = sysId1 ?? nA?.solarSystemId
    const s2 = sysId2 ?? nB?.solarSystemId
    const isK = (cls?: string) => cls === 'hs' || cls === 'ls' || cls === 'ns'
    const bothKSpace = (!nA || isK(nA.systemClass)) && (!nB || isK(nB.systemClass))
    const isGate = bothKSpace && s1 && s2 ? await checkStargateLink(s1, s2) : false
    const connectionType: ConnectionType = isGate ? 'stargate' : 'wormhole'
    const ts = Date.now()
    const newEdge: RopeConnection =
      connectionType === 'wormhole'
        ? {
            id,
            a,
            b,
            connectionType,
            observedState: 'decay',
            minExpiresAt: ts + 4 * 3_600_000,
            maxExpiresAt: ts + 24 * 3_600_000,
            lastObsAt: ts,
          }
        : { id, a, b, connectionType }

    setConnections((prev) => (prev.some((c) => c.id === id) ? prev : [...prev, newEdge]))
  }, [])

  const handleSystemVisit = useCallback(
    (resolved: ResolvedSystem, previousSystemId: number | null) => {
      const currentNodes = nodesRef.current
      const prevNode = previousSystemId
        ? currentNodes.find((n) => n.solarSystemId === previousSystemId)
        : undefined
      const existing = currentNodes.find(
        (n) =>
          n.solarSystemId === resolved.solarSystemId ||
          n.name.toLowerCase() === resolved.name.toLowerCase(),
      )

      const targetId = existing ? existing.id : `sys-${resolved.solarSystemId}`

      setNodes((prev) => {
        const found = prev.find((n) => n.id === targetId)
        if (found) {
          return prev.map((n) =>
            n.id === targetId
              ? {
                  ...n,
                  solarSystemId: resolved.solarSystemId,
                  systemClass: resolved.systemClass,
                  securityStatus: resolved.securityStatus ?? n.securityStatus,
                  statics: n.statics?.length ? n.statics : resolved.statics,
                  effect: n.effect && n.effect !== 'No Effect' ? n.effect : resolved.effect,
                  shattered: n.shattered && n.shattered !== 'none' ? n.shattered : resolved.shattered,
                  planets: n.planets ?? resolved.planets,
                  isCurrentLocation: true,
                }
              : { ...n, isCurrentLocation: false },
          )
        }

        const newNode: SystemNodeData = {
          id: targetId,
          solarSystemId: resolved.solarSystemId,
          x: prevNode ? prevNode.x + 340 : 100 + (prev.length % 4) * 34,
          y: prevNode ? prevNode.y + 42 : 90 + (prev.length % 4) * 38,
          systemClass: resolved.systemClass,
          securityStatus: resolved.securityStatus,
          name: resolved.name,
          statics: resolved.statics,
          effect: resolved.effect,
          shattered: resolved.shattered,
          planets: resolved.planets,
          isCurrentLocation: true,
        }

        return [...prev.map((n) => ({ ...n, isCurrentLocation: false })), newNode]
      })

      if (prevNode && prevNode.id !== targetId) {
        void addUndirectedEdge(prevNode.id, targetId, prevNode.solarSystemId, resolved.solarSystemId)
      }
    },
    [addUndirectedEdge],
  )

  const eve = useEveTracker({ onSystemVisit: handleSystemVisit })

  const pathElsRef = useRef(new Map<string, SVGPathElement>())
  const checkBadgeElsRef = useRef(new Map<string, SVGGElement>())
  const ropesRef = useRef(new Map<string, RopeState>())
  const previewPathRef = useRef<SVGPathElement | null>(null)
  const previewRopeRef = useRef<RopeState | null>(null)

  const dragNodeRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const linkRef = useRef<{ fromId: string; cursor: Vec2 } | null>(null)

  const setNodeRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeElsRef.current.set(id, el)
    else nodeElsRef.current.delete(id)
  }, [])

  const getDynamicPortPos = useCallback(
    (nodeId: string, otherId: string, livePorts: Map<string, ReturnType<typeof computePortsByNode> extends Map<string, infer V> ? V : never>): Vec2 => {
      const port = livePorts.get(nodeId)?.find((p) => p.id === `port-${otherId}`)
      if (port) return { x: port.x, y: port.y }
      const node = nodesRef.current.find((n) => n.id === nodeId)
      if (!node) return { x: 0, y: 0 }
      const size = getNodeSize(nodeId)
      return { x: node.x + size.w * 0.5, y: node.y + size.h * 0.5 }
    },
    [getNodeSize],
  )

  // 60fps Verlet physics loop updating SVG paths directly in world coordinates
  useEffect(() => {
    let rafId = 0
    const tick = () => {
      const livePorts = computePortsByNode(nodesRef.current, connectionsRef.current, getNodeSize)
      const obstacles: Rect[] = nodesRef.current.map((n) => {
        const size = getNodeSize(n.id)
        return { x: n.x, y: n.y, w: size.w, h: size.h }
      })

      const z = viewportRef.current.zoom
      const badgeScale = z < 0.85 ? Math.min(1.65, 0.85 / z) : 1

      const activeIds = new Set<string>()
      for (const conn of connectionsRef.current) {
        activeIds.add(conn.id)
        const start = getDynamicPortPos(conn.a, conn.b, livePorts)
        const end = getDynamicPortPos(conn.b, conn.a, livePorts)
        let rope = ropesRef.current.get(conn.id)
        if (!rope) {
          rope = createRope(start, end)
          ropesRef.current.set(conn.id, rope)
        }
        stepRope(rope, start, end, obstacles)
        pathElsRef.current.get(conn.id)?.setAttribute('d', ropeToSvgPath(rope.points))
        const mid = rope.points[Math.floor(rope.points.length * 0.5)]
        if (mid) {
          checkBadgeElsRef.current
            .get(conn.id)
            ?.setAttribute('transform', `translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)}) scale(${badgeScale.toFixed(2)})`)
        }
      }

      for (const key of ropesRef.current.keys()) {
        if (!activeIds.has(key)) ropesRef.current.delete(key)
      }

      if (linkRef.current && previewRopeRef.current && previewPathRef.current) {
        const fromNode = nodesRef.current.find((n) => n.id === linkRef.current?.fromId)
        if (fromNode) {
          const size = getNodeSize(fromNode.id)
          const start = { x: fromNode.x + size.w * 0.5, y: fromNode.y + size.h * 0.5 }
          stepRope(previewRopeRef.current, start, linkRef.current.cursor, obstacles)
          previewPathRef.current.setAttribute('d', ropeToSvgPath(previewRopeRef.current.points))
        }
      }

      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [getDynamicPortPos, getNodeSize])

  const handleCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement
    const isBackground =
      target === e.currentTarget ||
      target.classList.contains('mapper-viewport') ||
      target.classList.contains('mapper-canvas__ropes')
    const isMiddle = e.button === 1
    const isSpacePan = e.button === 0 && spaceDownRef.current

    if (isMiddle || isSpacePan || (e.button === 0 && isBackground)) {
      if (isMiddle) e.preventDefault()
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: viewportRef.current.x,
        origY: viewportRef.current.y,
      }
      setIsPanning(true)
    }
  }, [])

  const handleNodePointerDown = useCallback((e: React.PointerEvent, id: string) => {
    if (e.button === 1 || spaceDownRef.current) return
    e.stopPropagation()
    const node = nodesRef.current.find((n) => n.id === id)
    if (!node) return
    dragNodeRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    }
  }, [])

  const handleStartLink = useCallback(
    (e: React.PointerEvent, fromId: string) => {
      const node = nodesRef.current.find((n) => n.id === fromId)
      if (!node) return
      const size = getNodeSize(fromId)
      const start = { x: node.x + size.w * 0.5, y: node.y + size.h * 0.5 }
      const cursor = screenToWorld(e.clientX, e.clientY)
      linkRef.current = { fromId, cursor }
      previewRopeRef.current = createRope(start, cursor)
      setLinkingFromId(fromId)
    },
    [getNodeSize, screenToWorld],
  )

  const handleNodePointerUp = useCallback(
    (_e: React.PointerEvent, targetId: string) => {
      const src = linkRef.current
      if (!src || src.fromId === targetId) return
      void addUndirectedEdge(src.fromId, targetId)
    },
    [addUndirectedEdge],
  )

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (panRef.current) {
        const { startX, startY, origX, origY } = panRef.current
        setViewport((prev) => ({
          ...prev,
          x: origX + (e.clientX - startX),
          y: origY + (e.clientY - startY),
        }))
        return
      }

      if (dragNodeRef.current) {
        const { id, startX, startY, origX, origY } = dragNodeRef.current
        const z = viewportRef.current.zoom
        const x = origX + (e.clientX - startX) / z
        const y = origY + (e.clientY - startY) / z
        setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, x, y } : n)))
      }

      if (linkRef.current) {
        linkRef.current.cursor = screenToWorld(e.clientX, e.clientY)
      }
    },
    [screenToWorld],
  )

  const handleCanvasPointerUp = useCallback(() => {
    dragNodeRef.current = null
    panRef.current = null
    linkRef.current = null
    previewRopeRef.current = null
    setIsPanning(false)
    setLinkingFromId(null)
  }, [])

  const removeConnection = useCallback((id: string) => {
    setConnections((prev) => prev.filter((c) => c.id !== id))
  }, [])

  const handleApplyShowInfo = useCallback((edgeId: string, rawText: string) => {
    const ts = Date.now()
    setNow(ts)
    setConnections((prev) => prev.map((c) => (c.id === edgeId ? applyWhShowInfo(c, rawText, ts) : c)))
  }, [])

  const addNode = useCallback((partial: Omit<SystemNodeData, 'id' | 'x' | 'y'>) => {
    setNodes((prev) => {
      const idx = prev.length
      const center = screenToWorld(window.innerWidth * 0.5, window.innerHeight * 0.5)
      return [
        ...prev,
        {
          ...partial,
          id: `custom-${Date.now()}`,
          x: center.x - 142 + ((idx % 5) - 2) * 30,
          y: center.y - 38 + ((idx % 4) - 1.5) * 32,
        },
      ]
    })
  }, [screenToWorld])

  const clearMap = useCallback(() => {
    setNodes([])
    setConnections([])
    localStorage.removeItem(MAP_STORAGE_KEY)
  }, [])

  const fitView = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect()
    const vw = rect?.width ?? window.innerWidth
    const vh = rect?.height ?? window.innerHeight
    const list = nodesRef.current
    if (list.length === 0) {
      setViewport({ x: 0, y: 0, zoom: 1 })
      return
    }

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of list) {
      const { w, h } = getNodeSize(n.id)
      if (n.x < minX) minX = n.x
      if (n.y < minY) minY = n.y
      if (n.x + w > maxX) maxX = n.x + w
      if (n.y + h > maxY) maxY = n.y + h
    }

    const pad = 72
    const boxW = Math.max(1, maxX - minX)
    const boxH = Math.max(1, maxY - minY)
    const zoom = clampZoom(Math.min((vw - pad * 2) / boxW, (vh - pad * 2) / boxH, 1.2))
    const x = (vw - boxW * zoom) * 0.5 - minX * zoom
    const y = (vh - boxH * zoom) * 0.5 - minY * zoom
    setViewport({ x, y, zoom })
  }, [getNodeSize])

  const stepZoom = useCallback(
    (delta: number) => {
      const rect = canvasRef.current?.getBoundingClientRect()
      const cx = (rect?.left ?? 0) + (rect?.width ?? window.innerWidth) * 0.5
      const cy = (rect?.top ?? 0) + (rect?.height ?? window.innerHeight) * 0.5
      zoomAtPoint(cx, cy, viewportRef.current.zoom + delta)
    },
    [zoomAtPoint],
  )

  return (
    <main
      ref={canvasRef}
      className={`mapper-canvas${isPanning ? ' mapper-canvas--panning' : ''}`}
      style={{
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
        backgroundSize: `${24 * viewport.zoom}px ${24 * viewport.zoom}px`,
      }}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onClick={() => setInspectState(null)}
    >
      <EveAuthBar
        characters={eve.characters}
        activeCharacter={eve.activeCharacter}
        connecting={eve.connecting}
        error={eve.error}
        onSelectCharacter={eve.setActiveId}
        onConnect={eve.connect}
        onDisconnect={eve.disconnect}
      />
      {nodes.length > 0 && (
        <button type="button" className="mapper-clear-btn" onClick={clearMap} title="Svuota la mappa">
          Clear
        </button>
      )}
      <SystemBuilder onAdd={addNode} />

      <div
        className="mapper-viewport"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        <svg className="mapper-canvas__ropes">
          {connections.map((conn) => {
            const isGate = conn.connectionType === 'stargate'
            const minExp = conn.minExpiresAt
            const maxExp = conn.maxExpiresAt
            const recommendedCheckAt = minExp !== undefined ? Math.max(conn.lastObsAt ?? 0, minExp - 3_600_000) : Infinity
            const isExpired = Boolean(maxExp !== undefined && now >= maxExp)
            const needsCheck = !isGate && !isExpired && now >= recommendedCheckAt

            const ropeClass = isGate
              ? 'mapper-rope mapper-rope--stargate'
              : [
                  'mapper-rope mapper-rope--wh',
                  isExpired
                    ? 'mapper-rope--expired'
                    : conn.mass === 'critical'
                      ? 'mapper-rope--critical'
                      : needsCheck
                        ? 'mapper-rope--check'
                        : conn.lifetime === 'eol'
                          ? 'mapper-rope--eol'
                          : '',
                ]
                  .filter(Boolean)
                  .join(' ')

            const meta = [
              isGate ? 'Stargate (Permanente)' : 'Wormhole (Temporaneo)',
              conn.whCode,
              conn.lifetime === 'eol' ? 'EOL' : null,
              conn.mass && conn.mass !== 'fresh' ? conn.mass.toUpperCase() : null,
            ]
              .filter(Boolean)
              .join(' · ')

            return (
              <g key={conn.id}>
                <path
                  ref={(el) => {
                    if (el) pathElsRef.current.set(conn.id, el)
                    else pathElsRef.current.delete(conn.id)
                  }}
                  className={ropeClass}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isGate) removeConnection(conn.id)
                    else setInspectState({ connId: conn.id, x: e.clientX, y: e.clientY })
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    removeConnection(conn.id)
                  }}
                >
                  <title>
                    {isGate ? `${meta} — Click per scollegare` : `${meta} — Click: Show Info · Click destro: scollega`}
                  </title>
                </path>
                {needsCheck && (
                  <g
                    ref={(el) => {
                      if (el) checkBadgeElsRef.current.set(conn.id, el)
                      else checkBadgeElsRef.current.delete(conn.id)
                    }}
                    className="mapper-check-badge"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      setInspectState({ connId: conn.id, x: e.clientX, y: e.clientY })
                    }}
                  >
                    <rect x={-22} y={-10} width={44} height={20} rx={10} />
                    <text x={0} y={3.5} textAnchor="middle">CHECK</text>
                  </g>
                )}
              </g>
            )
          })}
          {linkingFromId && <path ref={previewPathRef} className="mapper-rope mapper-rope--preview" />}
        </svg>

        {nodes.map((node) => (
          <SystemNode
            key={node.id}
            data={node}
            ports={portsByNode.get(node.id) ?? []}
            isLinkingTarget={Boolean(linkingFromId && linkingFromId !== node.id)}
            onNodePointerDown={handleNodePointerDown}
            onNodePointerUp={handleNodePointerUp}
            onStartLink={handleStartLink}
            setNodeRef={setNodeRef}
          />
        ))}
      </div>

      <div className="mapper-zoom-bar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => stepZoom(-0.15)} title="Zoom out">-</button>
        <span className="mapper-zoom-pct">{Math.round(viewport.zoom * 100)}%</span>
        <button type="button" onClick={() => stepZoom(0.15)} title="Zoom in">+</button>
        <button type="button" className="mapper-zoom-fit" onClick={fitView} title="Centra e adatta alla vista">
          Fit
        </button>
      </div>

      {inspectState && (() => {
        const edge = connections.find((c) => c.id === inspectState.connId)
        if (!edge) return null
        return (
          <WhInspectPopover
            edge={edge}
            x={inspectState.x}
            y={inspectState.y}
            now={now}
            onApplyShowInfo={handleApplyShowInfo}
            onDisconnect={removeConnection}
            onClose={() => setInspectState(null)}
          />
        )
      })()}
    </main>
  )
}
