import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function loadRootEnvFile(): Record<string, string> {
  const envPath = path.resolve(import.meta.dirname, '../environment.env')
  const vars: Record<string, string> = {}
  if (!fs.existsSync(envPath)) return vars

  for (const rawLine of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx === -1) continue
    const key = line.slice(0, eqIdx).trim()
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (key.startsWith('VITE_')) vars[key] = val
  }
  return vars
}

function eveCallbackPlugin(): Plugin {
  let callbackServer: http.Server | null = null
  let result: { status: 'idle' | 'pending' | 'done' | 'error'; code?: string; state?: string; error?: string } = {
    status: 'idle',
  }

  const closeServer = () => {
    if (callbackServer) {
      callbackServer.close()
      callbackServer = null
    }
  }

  return {
    name: 'eve-oauth-callback',
    configureServer(server) {
      server.middlewares.use('/api/oauth/start', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        closeServer()
        result = { status: 'pending' }

        callbackServer = http.createServer((cbReq, cbRes) => {
          const url = new URL(cbReq.url ?? '/', 'http://localhost:17444')
          if (url.pathname !== '/callback') {
            cbRes.statusCode = 404
            cbRes.end('Not found')
            return
          }

          const code = url.searchParams.get('code') ?? undefined
          const state = url.searchParams.get('state') ?? undefined
          const err = url.searchParams.get('error') ?? undefined

          result = err ? { status: 'error', error: err } : { status: 'done', code, state }

          cbRes.statusCode = 200
          cbRes.setHeader('Content-Type', 'text/html; charset=utf-8')
          cbRes.end(`<!doctype html><html><body style="background:#0b0c0f;color:#e5e7eb;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="margin:0 0 8px">EVE Online SSO</h2><p style="color:#9ca3af;margin:0">${err ? `Errore: ${err}` : 'Autenticazione completata. Puoi chiudere questa scheda.'}</p></div><script>setTimeout(()=>window.close(),800)</script></body></html>`)
          closeServer()
        })

        callbackServer.on('error', (err) => {
          result = { status: 'error', error: err.message }
          closeServer()
        })

        callbackServer.listen(17444, '127.0.0.1', () => {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: true }))
        })
      })

      server.middlewares.use('/api/oauth/poll', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      })
    },
  }
}

function mapSystemRow(row: Record<string, unknown> | undefined) {
  if (!row) return null
  return {
    solarSystemId: Number(row.solar_system_id),
    name: String(row.name),
    regionName: String(row.region_name),
    systemClass: String(row.system_class),
    securityStatus: Number(row.security_status),
    effect: String(row.effect),
    shattered: String(row.shattered),
    statics: JSON.parse(String(row.statics_json)),
    planets: JSON.parse(String(row.planets_json)),
  }
}

function systemsDbPlugin(): Plugin {
  const dbPath = path.resolve(import.meta.dirname, '../eve_mapper.db')
  let db: DatabaseSync | null = null

  const getDb = () => {
    if (db) return db
    if (!fs.existsSync(dbPath)) return null
    db = new DatabaseSync(dbPath)
    db.exec(`
      CREATE TABLE IF NOT EXISTS map_nodes (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS map_edges (
        id TEXT PRIMARY KEY,
        a TEXT NOT NULL,
        b TEXT NOT NULL,
        connection_type TEXT NOT NULL DEFAULT 'wormhole',
        wh_code TEXT,
        lifetime TEXT,
        mass TEXT,
        min_expires_at INTEGER,
        max_expires_at INTEGER,
        last_obs_at INTEGER,
        observed_state TEXT,
        waypoints_json TEXT NOT NULL DEFAULT '[]'
      );
    `)
    const cols = (db.prepare('PRAGMA table_info(map_edges)').all() as { name: string }[]).map((c) => c.name)
    if (!cols.includes('connection_type')) db.exec("ALTER TABLE map_edges ADD COLUMN connection_type TEXT NOT NULL DEFAULT 'wormhole'")
    if (!cols.includes('wh_code')) db.exec('ALTER TABLE map_edges ADD COLUMN wh_code TEXT')
    if (!cols.includes('lifetime')) db.exec('ALTER TABLE map_edges ADD COLUMN lifetime TEXT')
    if (!cols.includes('mass')) db.exec('ALTER TABLE map_edges ADD COLUMN mass TEXT')
    if (!cols.includes('min_expires_at')) db.exec('ALTER TABLE map_edges ADD COLUMN min_expires_at INTEGER')
    if (!cols.includes('max_expires_at')) db.exec('ALTER TABLE map_edges ADD COLUMN max_expires_at INTEGER')
    if (!cols.includes('last_obs_at')) db.exec('ALTER TABLE map_edges ADD COLUMN last_obs_at INTEGER')
    if (!cols.includes('observed_state')) db.exec('ALTER TABLE map_edges ADD COLUMN observed_state TEXT')
    return db
  }

  return {
    name: 'eve-systems-db',
    configureServer(server) {
      server.middlewares.use('/api/systems/by-id', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const id = Number(url.searchParams.get('id'))
        const conn = getDb()
        const row = conn && Number.isFinite(id)
          ? (conn.prepare('SELECT * FROM systems WHERE solar_system_id = ?').get(id) as Record<string, unknown> | undefined)
          : undefined
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(mapSystemRow(row)))
      })

      server.middlewares.use('/api/systems/by-name', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const name = (url.searchParams.get('name') ?? '').trim().toLowerCase()
        const conn = getDb()
        const row = conn && name
          ? (conn.prepare('SELECT * FROM systems WHERE name_lower = ?').get(name) as Record<string, unknown> | undefined)
          : undefined
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(mapSystemRow(row)))
      })

      server.middlewares.use('/api/systems/search', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
        const conn = getDb()
        const rows = conn && q.length >= 2
          ? (conn
              .prepare('SELECT * FROM systems WHERE name_lower LIKE ? ORDER BY (name_lower = ?) DESC, length(name) ASC LIMIT 8')
              .all(`${q}%`, q) as Record<string, unknown>[])
          : []
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(rows.map((r) => mapSystemRow(r))))
      })

      server.middlewares.use('/api/systems/has-gate', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const id1 = Number(url.searchParams.get('a'))
        const id2 = Number(url.searchParams.get('b'))
        const conn = getDb()
        let isStargate = false
        if (conn && Number.isFinite(id1) && Number.isFinite(id2) && id1 !== id2) {
          const row = conn
            .prepare('SELECT 1 FROM stargate_jumps WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)')
            .get(id1, id2, id2, id1)
          isStargate = Boolean(row)
        }
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ isStargate }))
      })

      server.middlewares.use('/api/map', (req, res) => {
        const conn = getDb()
        if (!conn) {
          res.statusCode = 404
          res.end(JSON.stringify({ error: 'DB non trovato' }))
          return
        }

        if (req.method === 'GET') {
          const nodeRows = conn.prepare('SELECT data_json FROM map_nodes').all() as { data_json: string }[]
          const nodes = nodeRows.map((r) => JSON.parse(r.data_json) as {
            id: string
            solarSystemId?: number
            name?: string
            systemClass?: string
          })

          // Build nodeId -> solarSystemId lookup (resolving by name if solarSystemId wasn't stored)
          const nodeSysId = new Map<string, { sysId: number; cls: string }>()
          const findByNameStmt = conn.prepare('SELECT solar_system_id, system_class FROM systems WHERE name_lower = ?')
          for (const n of nodes) {
            if (n.solarSystemId) {
              nodeSysId.set(n.id, { sysId: n.solarSystemId, cls: n.systemClass ?? '' })
            } else if (n.name) {
              const found = findByNameStmt.get(n.name.toLowerCase()) as
                | { solar_system_id: number; system_class: string }
                | undefined
              if (found) nodeSysId.set(n.id, { sysId: found.solar_system_id, cls: found.system_class })
            }
          }

          const edgeRows = conn
            .prepare(
              'SELECT id, a, b, connection_type, wh_code, lifetime, mass, min_expires_at, max_expires_at, last_obs_at, observed_state FROM map_edges',
            )
            .all() as {
            id: string
            a: string
            b: string
            connection_type: string
            wh_code: string | null
            lifetime: string | null
            mass: string | null
            min_expires_at: number | null
            max_expires_at: number | null
            last_obs_at: number | null
            observed_state: string | null
          }[]

          const gateStmt = conn.prepare('SELECT 1 FROM stargate_jumps WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)')
          const updateTypeStmt = conn.prepare('UPDATE map_edges SET connection_type = ? WHERE id = ?')
          const isK = (cls: string) => cls === 'hs' || cls === 'ls' || cls === 'ns'

          const connections = edgeRows.map((r) => {
            const infoA = nodeSysId.get(r.a)
            const infoB = nodeSysId.get(r.b)
            let connType = r.connection_type || 'wormhole'

            if (infoA && infoB && isK(infoA.cls) && isK(infoB.cls)) {
              const hasGate = Boolean(gateStmt.get(infoA.sysId, infoB.sysId, infoB.sysId, infoA.sysId))
              const expected = hasGate ? 'stargate' : 'wormhole'
              if (connType !== expected) {
                connType = expected
                updateTypeStmt.run(expected, r.id)
              }
            }

            return {
              id: r.id,
              a: r.a,
              b: r.b,
              connectionType: connType,
              ...(r.wh_code ? { whCode: r.wh_code } : {}),
              ...(r.lifetime ? { lifetime: r.lifetime } : {}),
              ...(r.mass ? { mass: r.mass } : {}),
              ...(r.min_expires_at !== null ? { minExpiresAt: r.min_expires_at } : {}),
              ...(r.max_expires_at !== null ? { maxExpiresAt: r.max_expires_at } : {}),
              ...(r.last_obs_at !== null ? { lastObsAt: r.last_obs_at } : {}),
              ...(r.observed_state ? { observedState: r.observed_state } : {}),
            }
          })

          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ nodes, connections }))
          return
        }

        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', () => {
            try {
              const payload = JSON.parse(body) as {
                nodes?: { id: string }[]
                connections?: {
                  id: string
                  a: string
                  b: string
                  connectionType?: string
                  whCode?: string
                  lifetime?: string
                  mass?: string
                  minExpiresAt?: number
                  maxExpiresAt?: number
                  lastObsAt?: number
                  observedState?: string
                }[]
              }
              const insNode = conn.prepare('INSERT INTO map_nodes (id, data_json) VALUES (?, ?)')
              const insEdge = conn.prepare(
                'INSERT INTO map_edges (id, a, b, connection_type, wh_code, lifetime, mass, min_expires_at, max_expires_at, last_obs_at, observed_state, waypoints_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
              )
              conn.exec('BEGIN')
              conn.exec('DELETE FROM map_nodes; DELETE FROM map_edges;')
              for (const n of payload.nodes ?? []) insNode.run(n.id, JSON.stringify(n))
              for (const c of payload.connections ?? []) {
                insEdge.run(
                  c.id,
                  c.a,
                  c.b,
                  c.connectionType ?? 'wormhole',
                  c.whCode ?? null,
                  c.lifetime ?? null,
                  c.mass ?? null,
                  c.minExpiresAt ?? null,
                  c.maxExpiresAt ?? null,
                  c.lastObsAt ?? null,
                  c.observedState ?? null,
                  '[]',
                )
              }
              conn.exec('COMMIT')
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true }))
            } catch (err) {
              conn.exec('ROLLBACK')
              res.statusCode = 400
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
          return
        }

        res.statusCode = 405
        res.end()
      })
    },
    closeBundle() {
      db?.close()
      db = null
    },
  }
}

export default defineConfig(() => {
  const rootEnv = loadRootEnvFile()
  const define = Object.fromEntries(
    Object.entries(rootEnv).map(([k, v]) => [`import.meta.env.${k}`, JSON.stringify(v)]),
  )

  return {
    envDir: '../',
    define,
    plugins: [react(), eveCallbackPlugin(), systemsDbPlugin()],
  }
})
