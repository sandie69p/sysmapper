import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useEveTracker } from '../hooks/useEveTracker'
import { createRope, ropeToSvgPath, stepRope, type Rect, type RopeState, type Vec2 } from '../physics/rope'
import { checkStargateLink, resolveSystemById } from '../services/systemResolver'
import type { ConnectedPilot, ResolvedSystem } from '../types/eve'
import {
  fetchAccessibleMaps,
  fetchCharacterGroups,
  fetchCreationScopes,
  fetchMapPermissions,
  setCharacterActiveMap,
  updateMapSettings,
  type CustomGroup,
  type MapCreationScopes,
  type MapPermissions,
  type MapWorkspace,
} from '../services/workspace'
import { canonicalEdgeId, type ConnectionType, type RopeConnection, type SystemNodeData, type WhObservedState } from '../types/mapper'
import { computePortsByNode } from '../utils/ports'
import { applyWhShowInfo } from '../utils/whShowInfo'
import { ChainHud } from './ChainHud'
import { EveAuthBar } from './EveAuthBar'
import { InspectorPanel } from './InspectorPanel'
import { SystemNode } from './SystemNode'
import { WorkspaceBar } from './WorkspaceBar'
import './MapperCanvas.css'

const MAP_STORAGE_KEY = 'wh_mapper_map_v3'
const ACTIVE_MAP_STORAGE_KEY = 'wh_mapper_active_map_id_v1'
const MAP_POLL_MS = 4_000
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.0

function getMapStorageKey(mapId: string): string {
  return mapId === 'default' ? MAP_STORAGE_KEY : `${MAP_STORAGE_KEY}:${mapId}`
}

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
  const [activeMapId, setActiveMapId] = useState<string>(
    () => localStorage.getItem(ACTIVE_MAP_STORAGE_KEY) || 'default',
  )
  const [maps, setMaps] = useState<MapWorkspace[]>([])
  const [groups, setGroups] = useState<CustomGroup[]>([])
  const [creationScopes, setCreationScopes] = useState<MapCreationScopes>({
    personal: true,
    corp: false,
    alliance: false,
  })
  const [trackKSpaceGates, setTrackKSpaceGates] = useState(false)
  const [connectedPilots, setConnectedPilots] = useState<ConnectedPilot[]>([])
  const [mapPermissions, setMapPermissions] = useState<MapPermissions>({
    canView: true,
    canMap: true,
    canClear: true,
    canManagePermissions: false,
    permissions: [],
    cleaners: [],
  })
  const [saved] = useState(() => loadSavedMap(initialNodes, initialConnections))
  const [nodes, setNodes] = useState<SystemNodeData[]>(saved.nodes)
  const [connections, setConnections] = useState<RopeConnection[]>(saved.connections)
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 })
  const [isPanning, setIsPanning] = useState(false)
  const [linkingFromId, setLinkingFromId] = useState<string | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [resolvedEmptySystem, setResolvedEmptySystem] = useState<ResolvedSystem | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [hydratedMapKey, setHydratedMapKey] = useState<string | null>(null)

  const eve = useEveTracker()
  const activeCharacterId = eve.activeCharacter?.characterId ?? null
  const activeCharacterMapId = eve.activeCharacter?.activeMapId ?? null
  const activeCharacterOnline = Boolean(eve.activeCharacter?.online)
  const activeCharacterSystemId = eve.activeCharacter?.currentSystemId ?? null
  const activeCharacterConnectedMapId = eve.activeCharacter?.connectedMapId ?? null
  const currentMapKey = `${activeMapId}:${activeCharacterId ?? ''}`
  const dbHydrated = hydratedMapKey === currentMapKey

  const canvasRef = useRef<HTMLElement | null>(null)
  const nodesRef = useRef(nodes)
  const connectionsRef = useRef(connections)
  const viewportRef = useRef(viewport)
  const activeMapIdRef = useRef(activeMapId)
  const nodeElsRef = useRef(new Map<string, HTMLDivElement>())
  const spaceDownRef = useRef(false)
  const dirtyRef = useRef(false)

  useEffect(() => {
    activeMapIdRef.current = activeMapId
    localStorage.setItem(ACTIVE_MAP_STORAGE_KEY, activeMapId)
  }, [activeMapId])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmClearOpen) setConfirmClearOpen(false)
      else {
        setSelectedNodeId(null)
        setSelectedEdgeId(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmClearOpen])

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

  // Load persisted map from backend whenever activeMapId changes
  useEffect(() => {
    let cancelled = false
    dirtyRef.current = false
    ropesRef.current.clear()

    const mapParam = encodeURIComponent(activeMapId)
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    fetch(`/api/map?mapId=${mapParam}${charParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: {
        nodes?: SystemNodeData[]
        connections?: unknown[]
        connectedPilots?: ConnectedPilot[]
        trackKSpaceGates?: boolean
      } | null) => {
        if (cancelled || !data) return
        setNodes(data.nodes ?? [])
        setConnections(normalizeConnections(data.connections ?? []))
        setConnectedPilots(data.connectedPilots ?? [])
        setTrackKSpaceGates(Boolean(data.trackKSpaceGates))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHydratedMapKey(currentMapKey)
      })
    return () => {
      cancelled = true
    }
  }, [activeMapId, activeCharacterId, currentMapKey])

  // Persist to localStorage & backend (debounced, only on local edits)
  useEffect(() => {
    localStorage.setItem(getMapStorageKey(activeMapId), JSON.stringify({ nodes, connections }))
    if (!dbHydrated || !dirtyRef.current || !mapPermissions.canMap) return
    const targetMapId = activeMapId
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    const timer = window.setTimeout(() => {
      if (activeMapIdRef.current !== targetMapId) return
      dirtyRef.current = false
      fetch(`/api/map?mapId=${encodeURIComponent(targetMapId)}${charParam}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes, connections }),
      }).catch(() => {})
    }, 250)
    return () => window.clearTimeout(timer)
  }, [nodes, connections, dbHydrated, activeMapId, activeCharacterId, mapPermissions.canMap])

  // Periodic lightweight sync from backend (source of truth for ESI polling)
  useEffect(() => {
    if (!dbHydrated) return
    let cancelled = false
    const targetMapId = activeMapId
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''

    const pollMap = async () => {
      if (cancelled || dragNodeRef.current || dirtyRef.current) return
      try {
        const res = await fetch(`/api/map?mapId=${encodeURIComponent(targetMapId)}${charParam}`)
        if (!res.ok || cancelled || dragNodeRef.current || dirtyRef.current || activeMapIdRef.current !== targetMapId) return
        const data = (await res.json()) as {
          nodes?: SystemNodeData[]
          connections?: unknown[]
          connectedPilots?: ConnectedPilot[]
          trackKSpaceGates?: boolean
        }
        const serverNodes = data.nodes ?? []
        const serverConnections = normalizeConnections(data.connections ?? [])

        setConnectedPilots(data.connectedPilots ?? [])
        if (typeof data.trackKSpaceGates === 'boolean') {
          setTrackKSpaceGates(data.trackKSpaceGates)
        }
        setNodes((prev) => {
          const draggingId = dragNodeRef.current?.id
          if (!draggingId) return serverNodes
          const liveDragged = prev.find((n) => n.id === draggingId)
          if (!liveDragged) return serverNodes
          return serverNodes.map((n) => (n.id === draggingId ? { ...n, x: liveDragged.x, y: liveDragged.y } : n))
        })
        setConnections(serverConnections)
      } catch {
        // ignore transient polling errors
      }
    }

    const timer = window.setInterval(() => {
      void pollMap()
    }, MAP_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [dbHydrated, activeMapId, activeCharacterId])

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

    dirtyRef.current = true
    setConnections((prev) => (prev.some((c) => c.id === id) ? prev : [...prev, newEdge]))
  }, [])

  const canShowEmptyQuickAdd =
    dbHydrated &&
    nodes.length === 0 &&
    activeCharacterOnline &&
    Boolean(activeCharacterSystemId) &&
    activeCharacterConnectedMapId === activeMapId &&
    mapPermissions.canMap

  useEffect(() => {
    if (!canShowEmptyQuickAdd || !activeCharacterSystemId) return
    let cancelled = false
    void resolveSystemById(activeCharacterSystemId)
      .then((res) => {
        if (!cancelled) setResolvedEmptySystem(res)
      })
      .catch(() => {
        if (!cancelled) setResolvedEmptySystem(null)
      })
    return () => {
      cancelled = true
    }
  }, [canShowEmptyQuickAdd, activeCharacterSystemId])

  const emptyCurrentSystem =
    canShowEmptyQuickAdd && resolvedEmptySystem?.solarSystemId === activeCharacterSystemId
      ? resolvedEmptySystem
      : null

  const handleAddCurrentSystem = useCallback(() => {
    if (!emptyCurrentSystem || !mapPermissions.canMap) return
    const mapId = activeMapIdRef.current
    const nodeId = mapId === 'default' || mapId.startsWith('personal:')
      ? `sys-${emptyCurrentSystem.solarSystemId}`
      : `${mapId}:sys-${emptyCurrentSystem.solarSystemId}`
    const center = screenToWorld(window.innerWidth * 0.5, window.innerHeight * 0.5)
    dirtyRef.current = true
    setNodes([
      {
        id: nodeId,
        solarSystemId: emptyCurrentSystem.solarSystemId,
        x: center.x - 142,
        y: center.y - 38,
        systemClass: emptyCurrentSystem.systemClass,
        securityStatus: emptyCurrentSystem.securityStatus,
        name: emptyCurrentSystem.name,
        statics: emptyCurrentSystem.statics,
        effect: emptyCurrentSystem.effect,
        shattered: emptyCurrentSystem.shattered,
        planets: emptyCurrentSystem.planets,
      },
    ])
  }, [emptyCurrentSystem, mapPermissions.canMap, screenToWorld])

  const refreshWorkspaces = useCallback(async () => {
    try {
      const nextMaps = await fetchAccessibleMaps(activeCharacterId)
      setMaps(nextMaps)
      if (!activeCharacterId) {
        setGroups([])
        setCreationScopes({ personal: true, corp: false, alliance: false })
        if (nextMaps[0]?.id && (activeMapIdRef.current === 'default' || !activeMapIdRef.current)) {
          setActiveMapId(nextMaps[0].id)
        }
        return
      }
      const [nextGroups, nextScopes] = await Promise.all([
        fetchCharacterGroups(activeCharacterId),
        fetchCreationScopes(activeCharacterId),
      ])
      setGroups(nextGroups)
      setCreationScopes(nextScopes)
      if (activeMapIdRef.current === 'default' && nextMaps[0]?.id) {
        setActiveMapId(nextMaps[0].id)
      }
    } catch {
      // ignore transient workspace fetch errors
    }
  }, [activeCharacterId])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshWorkspaces()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [refreshWorkspaces])

  const refreshPermissions = useCallback(async () => {
    const perms = await fetchMapPermissions(activeMapId, activeCharacterId)
    setMapPermissions(perms)
  }, [activeMapId, activeCharacterId])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshPermissions()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [refreshPermissions])

  useEffect(() => {
    if (activeCharacterMapId && activeCharacterMapId !== activeMapIdRef.current) {
      setActiveMapId(activeCharacterMapId)
    }
  }, [activeCharacterId, activeCharacterMapId])

  const handleSelectMap = useCallback(
    (nextMapId: string) => {
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      setActiveMapId(nextMapId)
      if (activeCharacterId) {
        void setCharacterActiveMap(activeCharacterId, nextMapId).catch(() => {})
      }
    },
    [activeCharacterId],
  )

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
        dirtyRef.current = true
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

  const handleNodeDoubleClick = useCallback((_e: React.MouseEvent, id: string) => {
    setSelectedNodeId(id)
    setSelectedEdgeId(null)
  }, [])

  const removeConnection = useCallback((id: string) => {
    if (!mapPermissions.canMap) return
    setConnections((prev) => prev.filter((c) => c.id !== id))
    setSelectedEdgeId((curr) => (curr === id ? null : curr))
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    fetch(`/api/map/edges/${encodeURIComponent(id)}?mapId=${encodeURIComponent(activeMapIdRef.current)}${charParam}`, {
      method: 'DELETE',
    }).catch(() => {})
  }, [activeCharacterId, mapPermissions.canMap])

  const removeNode = useCallback((id: string) => {
    if (!mapPermissions.canMap) return
    setNodes((prev) => prev.filter((n) => n.id !== id))
    setConnections((prev) => prev.filter((c) => c.a !== id && c.b !== id))
    setSelectedNodeId((curr) => (curr === id ? null : curr))
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    fetch(`/api/map/nodes/${encodeURIComponent(id)}?mapId=${encodeURIComponent(activeMapIdRef.current)}${charParam}`, {
      method: 'DELETE',
    }).catch(() => {})
  }, [activeCharacterId, mapPermissions.canMap])

  const refreshMapNow = useCallback(() => {
    const mapParam = encodeURIComponent(activeMapIdRef.current)
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    void fetch(`/api/map?mapId=${mapParam}${charParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: {
        nodes?: SystemNodeData[]
        connections?: unknown[]
        connectedPilots?: ConnectedPilot[]
        trackKSpaceGates?: boolean
      } | null) => {
        if (!data) return
        setNodes(data.nodes ?? [])
        setConnections(normalizeConnections(data.connections ?? []))
        setConnectedPilots(data.connectedPilots ?? [])
        if (typeof data.trackKSpaceGates === 'boolean') {
          setTrackKSpaceGates(data.trackKSpaceGates)
        }
      })
      .catch(() => {})
  }, [activeCharacterId])

  const handleUpdateEdge = useCallback((edgeId: string, patch: Partial<RopeConnection>) => {
    dirtyRef.current = true
    setConnections((prev) => prev.map((c) => (c.id === edgeId ? { ...c, ...patch } : c)))
  }, [])

  const handleApplyShowInfo = useCallback((edgeId: string, rawText: string) => {
    const ts = Date.now()
    setNow(ts)
    dirtyRef.current = true
    setConnections((prev) => prev.map((c) => (c.id === edgeId ? applyWhShowInfo(c, rawText, ts) : c)))
  }, [])

  const clearMap = useCallback(() => {
    dirtyRef.current = false
    setNodes([])
    setConnections([])
    setConfirmClearOpen(false)
    localStorage.removeItem(getMapStorageKey(activeMapIdRef.current))
    const charParam = activeCharacterId ? `&characterId=${encodeURIComponent(activeCharacterId)}` : ''
    fetch(`/api/map?mapId=${encodeURIComponent(activeMapIdRef.current)}${charParam}`, {
      method: 'DELETE',
    }).catch(() => {})
  }, [activeCharacterId])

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
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        setSelectedNodeId(null)
        setSelectedEdgeId(null)
      }}
    >
      <EveAuthBar
        characters={eve.characters}
        activeCharacter={eve.activeCharacter}
        connecting={eve.connecting}
        error={eve.error}
        betaStatus={eve.betaStatus}
        onSelectCharacter={eve.setActiveId}
        onConnect={eve.connect}
        onDisconnect={eve.disconnect}
      >
        <WorkspaceBar
          activeCharacter={eve.activeCharacter}
          maps={maps}
          groups={groups}
          creationScopes={creationScopes}
          activeMapId={activeMapId}
          trackKSpaceGates={trackKSpaceGates}
          mapPermissions={mapPermissions}
          onSelectMap={handleSelectMap}
          onToggleTrackKSpaceGates={async (nextValue) => {
            const res = await updateMapSettings(activeMapId, activeCharacterId, nextValue)
            setTrackKSpaceGates(res.trackKSpaceGates)
          }}
          onConnectMap={async (mapId) => {
            if (!activeCharacterId) return
            await eve.connectToMap(activeCharacterId, mapId)
            await refreshPermissions()
          }}
          onDisconnectMap={async () => {
            if (!activeCharacterId) return
            await eve.disconnectFromMap(activeCharacterId)
          }}
          onRefreshWorkspaces={refreshWorkspaces}
          onRefreshPermissions={refreshPermissions}
        />
      </EveAuthBar>
      {nodes.length > 0 && mapPermissions.canClear && (
        <button
          type="button"
          className="mapper-clear-btn"
          onClick={() => setConfirmClearOpen(true)}
          title="Svuota la mappa"
        >
          Clear
        </button>
      )}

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
            const isEol = !isGate && conn.lifetime === 'eol'
            const needsCheck = !isGate && !isEol && !isExpired && now >= recommendedCheckAt

            const ropeClass = isGate
              ? 'mapper-rope mapper-rope--stargate'
              : [
                  'mapper-rope mapper-rope--wh',
                  isExpired
                    ? 'mapper-rope--expired'
                    : conn.mass === 'critical'
                      ? 'mapper-rope--critical'
                      : conn.mass === 'reduced'
                        ? 'mapper-rope--reduced'
                        : needsCheck
                          ? 'mapper-rope--check'
                          : isEol
                            ? 'mapper-rope--eol'
                            : '',
                  isEol ? 'mapper-rope--eol' : '',
                ]
                  .filter(Boolean)
                  .join(' ')

            const meta = [
              isGate ? 'Stargate (Permanente)' : 'Wormhole (Temporaneo)',
              conn.whCode,
              isEol ? 'EOL' : null,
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
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    if (!isGate) {
                      setSelectedEdgeId(conn.id)
                      setSelectedNodeId(null)
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <title>
                    {isGate ? `${meta} — Click per scollegare` : `${meta} — Doppio click: Inspector`}
                  </title>
                </path>
                {(isEol || needsCheck) && (
                  <g
                    ref={(el) => {
                      if (el) checkBadgeElsRef.current.set(conn.id, el)
                      else checkBadgeElsRef.current.delete(conn.id)
                    }}
                    className={isEol ? 'mapper-eol-badge' : 'mapper-check-badge'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setSelectedEdgeId(conn.id)
                      setSelectedNodeId(null)
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <rect x={-22} y={-10} width={44} height={20} rx={10} />
                    <text x={0} y={3.5} textAnchor="middle">{isEol ? 'EOL' : 'CHECK'}</text>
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
            onNodeDoubleClick={handleNodeDoubleClick}
            onStartLink={handleStartLink}
            setNodeRef={setNodeRef}
          />
        ))}
      </div>

      {dbHydrated && nodes.length === 0 && emptyCurrentSystem && (
        <div className="mapper-empty-state">
          <div className="mapper-empty-card" onPointerDown={(e) => e.stopPropagation()}>
            <span>Mappa vuota</span>
            <button
              type="button"
              className="mapper-empty-btn"
              onClick={handleAddCurrentSystem}
            >
              + Aggiungi sistema attuale ({emptyCurrentSystem.name})
            </button>
          </div>
        </div>
      )}

      <div className="mapper-zoom-bar" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => stepZoom(-0.15)} title="Zoom out">-</button>
        <span className="mapper-zoom-pct">{Math.round(viewport.zoom * 100)}%</span>
        <button type="button" onClick={() => stepZoom(0.15)} title="Zoom in">+</button>
        <button type="button" className="mapper-zoom-fit" onClick={fitView} title="Centra e adatta alla vista">
          Fit
        </button>
      </div>

      {confirmClearOpen && (
        <div
          className="mapper-confirm-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setConfirmClearOpen(false)}
        >
          <div className="mapper-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="mapper-confirm-title">Svuotare la mappa corrente?</h3>
            <p className="mapper-confirm-desc">
              Tutti i sistemi e i collegamenti di questa mappa verranno rimossi definitivamente.
            </p>
            <div className="mapper-confirm-actions">
              <button
                type="button"
                className="mapper-confirm-cancel"
                onClick={() => setConfirmClearOpen(false)}
              >
                Annulla
              </button>
              <button
                type="button"
                className="mapper-confirm-danger"
                onClick={clearMap}
              >
                Svuota Mappa
              </button>
            </div>
          </div>
        </div>
      )}

      <ChainHud
        nodes={nodes}
        connections={connections}
        connectedPilots={connectedPilots}
        hasSession={Boolean(eve.activeCharacter)}
      />

      <InspectorPanel
        node={selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null}
        edge={selectedEdgeId ? connections.find((c) => c.id === selectedEdgeId) ?? null : null}
        nodes={nodes}
        connections={connections}
        activeMapId={activeMapId}
        activeCharacterId={activeCharacterId}
        canMap={mapPermissions.canMap}
        onUpdateEdge={handleUpdateEdge}
        onApplyShowInfo={handleApplyShowInfo}
        onDisconnectEdge={removeConnection}
        onDeleteNode={removeNode}
        onRefreshMap={refreshMapNow}
        onClose={() => {
          setSelectedNodeId(null)
          setSelectedEdgeId(null)
        }}
      />
    </main>
  )
}
