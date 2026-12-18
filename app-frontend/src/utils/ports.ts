import type { DynamicPort, PortSide, RopeConnection, SystemNodeData } from '../types/mapper'

export interface NodeSize {
  w: number
  h: number
}

const DEFAULT_SIZE: NodeSize = { w: 284, h: 76 }

export function computePortsByNode(
  nodes: SystemNodeData[],
  connections: RopeConnection[],
  getSize: (id: string) => NodeSize = () => DEFAULT_SIZE,
): Map<string, DynamicPort[]> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))
  const buckets = new Map<string, Record<PortSide, { otherId: string; sortKey: number }[]>>()

  for (const n of nodes) {
    buckets.set(n.id, { left: [], right: [], top: [], bottom: [] })
  }

  const assignSide = (from: SystemNodeData, to: SystemNodeData) => {
    const sf = getSize(from.id)
    const st = getSize(to.id)
    const fcx = from.x + sf.w * 0.5
    const fcy = from.y + sf.h * 0.5
    const tcx = to.x + st.w * 0.5
    const tcy = to.y + st.h * 0.5
    const dx = tcx - fcx
    const dy = tcy - fcy

    const bucket = buckets.get(from.id)
    if (!bucket) return

    if (Math.abs(dx) / sf.w >= Math.abs(dy) / sf.h) {
      const side: PortSide = dx >= 0 ? 'right' : 'left'
      bucket[side].push({ otherId: to.id, sortKey: tcy })
    } else {
      const side: PortSide = dy >= 0 ? 'bottom' : 'top'
      bucket[side].push({ otherId: to.id, sortKey: tcx })
    }
  }

  for (const conn of connections) {
    const na = nodeMap.get(conn.a)
    const nb = nodeMap.get(conn.b)
    if (!na || !nb) continue
    assignSide(na, nb)
    assignSide(nb, na)
  }

  const result = new Map<string, DynamicPort[]>()

  for (const node of nodes) {
    const size = getSize(node.id)
    const bucket = buckets.get(node.id)!
    const ports: DynamicPort[] = []

    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const list = bucket[side].sort((u, v) => u.sortKey - v.sortKey)
      const count = list.length
      list.forEach((item, idx) => {
        const offsetPct = ((idx + 1) / (count + 1)) * 100
        const frac = offsetPct / 100
        const x =
          side === 'left' ? node.x : side === 'right' ? node.x + size.w : node.x + size.w * frac
        const y =
          side === 'top' ? node.y : side === 'bottom' ? node.y + size.h : node.y + size.h * frac

        ports.push({
          id: `port-${item.otherId}`,
          otherId: item.otherId,
          side,
          offsetPct,
          x,
          y,
        })
      })
    }

    result.set(node.id, ports)
  }

  return result
}
