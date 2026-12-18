import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const DB_PATH = path.join(ROOT_DIR, 'eve_mapper.db')
const SDE_INDEX_URL = 'https://sde.evetech.net/tranquility/latest/'
const ANOIK_STATIC_URL = 'https://anoik.is/static/static.json'

const PLANET_TYPE_MAP = {
  11: 'Temperate',
  12: 'Ice',
  13: 'Gas',
  2014: 'Oceanic',
  2015: 'Lava',
  2016: 'Barren',
  2017: 'Storm',
  2063: 'Plasma',
  30889: 'Shattered',
}

async function fetchJsonl(url, onRecord) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`)
  const text = await res.text()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    onRecord(JSON.parse(line))
  }
}

function inferKSpaceClass(securityStatus) {
  if (securityStatus >= 0.45) return 'hs'
  if (securityStatus > 0.0) return 'ls'
  return 'ns'
}

function computeShatteredState(planets) {
  const entries = Object.entries(planets)
  if (entries.length === 0) return 'none'
  const shatteredCount = planets.Shattered ?? 0
  if (shatteredCount === 0) return 'none'
  const total = entries.reduce((sum, [, count]) => sum + count, 0)
  return shatteredCount === total ? 'full' : 'partial'
}

async function main() {
  console.log('Fetching CCP SDE index and Anoik.is data...')
  const [sdeIndex, anoikData] = await Promise.all([
    fetch(SDE_INDEX_URL).then((r) => {
      if (!r.ok) throw new Error(`SDE index error (${r.status})`)
      return r.json()
    }),
    fetch(ANOIK_STATIC_URL).then((r) => {
      if (!r.ok) throw new Error(`Anoik.is static.json error (${r.status})`)
      return r.json()
    }),
  ])

  const regions = new Map()
  console.log('Downloading mapRegions...')
  await fetchJsonl(sdeIndex.tables.mapRegions.jsonl.url, (row) => {
    regions.set(row.regionID ?? row._key, row.name?.en ?? 'Unknown')
  })

  const planetsBySystem = new Map()
  console.log('Downloading mapPlanets...')
  await fetchJsonl(sdeIndex.tables.mapPlanets.jsonl.url, (row) => {
    const pType = PLANET_TYPE_MAP[row.typeID]
    if (!pType) return
    let map = planetsBySystem.get(row.solarSystemID)
    if (!map) {
      map = {}
      planetsBySystem.set(row.solarSystemID, map)
    }
    map[pType] = (map[pType] ?? 0) + 1
  })

  // Map Anoik.is systems by solarSystemID
  const anoikById = new Map()
  const whDefs = anoikData.wormholes ?? {}
  for (const sys of Object.values(anoikData.systems ?? {})) {
    const statics = (sys.statics ?? [])
      .map((code) => ({
        code,
        dest: whDefs[code]?.dest ?? null,
      }))
      .filter((s) => Boolean(s.dest))

    anoikById.set(sys.solarSystemID, {
      systemClass: sys.wormholeClass,
      effect: sys.effectName || 'No Effect',
      statics,
    })
  }

  console.log('Downloading mapSolarSystems and writing eve_mapper.db...')
  const db = new DatabaseSync(DB_PATH)

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    DROP TABLE IF EXISTS systems;
    DROP TABLE IF EXISTS stargate_jumps;
    CREATE TABLE systems (
      solar_system_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      name_lower TEXT NOT NULL,
      security_status REAL NOT NULL,
      region_name TEXT NOT NULL,
      system_class TEXT NOT NULL,
      effect TEXT NOT NULL,
      shattered TEXT NOT NULL,
      statics_json TEXT NOT NULL,
      planets_json TEXT NOT NULL
    );
    CREATE INDEX idx_systems_name_lower ON systems(name_lower);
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
    CREATE TABLE stargate_jumps (
      a INTEGER NOT NULL,
      b INTEGER NOT NULL,
      PRIMARY KEY (a, b)
    );
  `)

  const insert = db.prepare(`
    INSERT INTO systems (
      solar_system_id, name, name_lower, security_status, region_name,
      system_class, effect, shattered, statics_json, planets_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  let count = 0
  db.exec('BEGIN')
  await fetchJsonl(sdeIndex.tables.mapSolarSystems.jsonl.url, (row) => {
    const id = row.solarSystemID ?? row._key
    const name = row.name?.en
    if (!id || !name) return

    const sec = Number(row.securityStatus ?? 0)
    const regionName = regions.get(row.regionID) ?? 'Unknown'
    const planets = planetsBySystem.get(id) ?? {}
    const shattered = computeShatteredState(planets)
    const anoik = anoikById.get(id)

    const systemClass = anoik ? anoik.systemClass : inferKSpaceClass(sec)
    const effect = anoik ? anoik.effect : 'No Effect'
    const statics = anoik ? anoik.statics : []

    insert.run(
      id,
      name,
      name.toLowerCase(),
      sec,
      regionName,
      systemClass,
      effect,
      shattered,
      JSON.stringify(statics),
      JSON.stringify(planets),
    )
    count++
  })
  db.exec('COMMIT')

  console.log('Downloading mapStargates...')
  const insertGate = db.prepare('INSERT OR IGNORE INTO stargate_jumps (a, b) VALUES (?, ?)')
  let gateCount = 0
  db.exec('BEGIN')
  await fetchJsonl(sdeIndex.tables.mapStargates.jsonl.url, (row) => {
    const fromId = row.solarSystemID
    const toId = row.destination?.solarSystemID
    if (!fromId || !toId) return
    const a = Math.min(fromId, toId)
    const b = Math.max(fromId, toId)
    insertGate.run(a, b)
    gateCount++
  })
  db.exec('COMMIT')
  db.close()

  console.log(`Built ${DB_PATH} with ${count} solar systems and ${gateCount} stargate records.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
