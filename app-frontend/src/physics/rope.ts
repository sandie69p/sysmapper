export interface Vec2 {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface RopeState {
  points: Vec2[]
  prev: Vec2[]
}

const SEGMENTS = 12
const GRAVITY = 0.42
const DAMPING = 0.96
const CONSTRAINT_ITERS = 6
const COLLISION_PAD = 4

export function createRope(start: Vec2, end: Vec2): RopeState {
  const points: Vec2[] = []
  const prev: Vec2[] = []
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS
    const x = start.x + (end.x - start.x) * t
    const y = start.y + (end.y - start.y) * t + Math.sin(t * Math.PI) * 18
    points.push({ x, y })
    prev.push({ x, y })
  }
  return { points, prev }
}

function pushOutOfRects(p: Vec2, rects: Rect[]): void {
  for (const r of rects) {
    const left = r.x - COLLISION_PAD
    const right = r.x + r.w + COLLISION_PAD
    const top = r.y - COLLISION_PAD
    const bottom = r.y + r.h + COLLISION_PAD

    if (p.x > left && p.x < right && p.y > top && p.y < bottom) {
      const dLeft = p.x - left
      const dRight = right - p.x
      const dTop = p.y - top
      const dBottom = bottom - p.y
      const min = Math.min(dLeft, dRight, dTop, dBottom)

      if (min === dTop) p.y = top
      else if (min === dBottom) p.y = bottom
      else if (min === dLeft) p.x = left
      else p.x = right
    }
  }
}

export function stepRope(rope: RopeState, start: Vec2, end: Vec2, obstacles: Rect[] = []): void {
  const { points, prev } = rope
  const dx = end.x - start.x
  const dy = end.y - start.y
  const directDist = Math.hypot(dx, dy)
  const slack = Math.min(32, Math.max(12, directDist * 0.045))
  const targetLen = directDist + slack
  const segLen = targetLen / SEGMENTS

  // Verlet integration with downward gravity
  for (let i = 1; i < SEGMENTS; i++) {
    const p = points[i]
    const pr = prev[i]
    const vx = (p.x - pr.x) * DAMPING
    const vy = (p.y - pr.y) * DAMPING
    pr.x = p.x
    pr.y = p.y
    p.x += vx
    p.y += vy + GRAVITY
  }

  // Pin endpoints, relax distance constraints, and resolve solid card collisions
  for (let iter = 0; iter < CONSTRAINT_ITERS; iter++) {
    points[0].x = start.x
    points[0].y = start.y
    points[SEGMENTS].x = end.x
    points[SEGMENTS].y = end.y

    for (let i = 0; i < SEGMENTS; i++) {
      const a = points[i]
      const b = points[i + 1]
      const rx = b.x - a.x
      const ry = b.y - a.y
      const dist = Math.hypot(rx, ry) || 0.0001
      const diff = (dist - segLen) / dist

      if (i === 0) {
        b.x -= rx * diff
        b.y -= ry * diff
      } else if (i === SEGMENTS - 1) {
        a.x += rx * diff
        a.y += ry * diff
      } else {
        a.x += rx * diff * 0.5
        a.y += ry * diff * 0.5
        b.x -= rx * diff * 0.5
        b.y -= ry * diff * 0.5
      }
    }

    if (obstacles.length > 0) {
      for (let i = 1; i < SEGMENTS; i++) {
        pushOutOfRects(points[i], obstacles)
      }
    }
  }
}

export function ropeToSvgPath(points: Vec2[]): string {
  if (points.length < 2) return ''
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 1; i < points.length - 1; i++) {
    const mx = ((points[i].x + points[i + 1].x) * 0.5).toFixed(1)
    const my = ((points[i].y + points[i + 1].y) * 0.5).toFixed(1)
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${mx} ${my}`
  }
  const last = points[points.length - 1]
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`
  return d
}
