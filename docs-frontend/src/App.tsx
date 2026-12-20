import { useMemo, useState } from 'react'

interface DocSectionMeta {
  id: string
  navLabel: string
  sidebarLabel: string
  keywords: string
}

const SECTIONS: DocSectionMeta[] = [
  {
    id: 'overview',
    navLabel: 'Overview',
    sidebarLabel: 'Overview & Closed Beta',
    keywords: 'overview closed beta 500 pilots introduction corp alliance esi virtual threads',
  },
  {
    id: 'privacy',
    navLabel: 'Privacy & OpSec',
    sidebarLabel: 'Privacy & Explicit Connect',
    keywords:
      'privacy opsec sso pkce scopes httponly session isolation connect disconnect anonymous pilotcount hud',
  },
  {
    id: 'tactical',
    navLabel: 'Tactical Intel',
    sidebarLabel: 'Tactical Map & Wormhole Math',
    keywords:
      'tactical map wormhole k-space gates off on stargate j-space inspector mass min max fresh reduced critical eol max jump show info',
  },
  {
    id: 'permissions',
    navLabel: 'Permissions',
    sidebarLabel: 'Corp, Alliance & Group Permissions',
    keywords:
      'permissions default personal corp alliance ceo executor custom group invite code view map clear delete',
  },
]

export function App() {
  const [activeId, setActiveId] = useState<string>('overview')
  const [searchQuery, setSearchQuery] = useState<string>('')

  const trimmedQuery = searchQuery.trim().toLowerCase()

  const matchingIds = useMemo(() => {
    if (!trimmedQuery) return new Set(SECTIONS.map((s) => s.id))
    return new Set(
      SECTIONS.filter(
        (s) =>
          s.sidebarLabel.toLowerCase().includes(trimmedQuery) ||
          s.navLabel.toLowerCase().includes(trimmedQuery) ||
          s.keywords.includes(trimmedQuery),
      ).map((s) => s.id),
    )
  }, [trimmedQuery])

  const jumpTo = (id: string) => {
    setActiveId(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar__left">
          <a className="topbar__brand" href="https://docs.sysmapper.fyi">
            <img src="/icon-96x96.png" alt="SysMapper" width={24} height={24} />
            <span>SysMapper</span>
          </a>

          <div className="topbar__links">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                className="topbar__nav-btn"
                onClick={() => jumpTo(s.id)}
              >
                {s.navLabel}
              </button>
            ))}
          </div>

          <div className="topbar__portal" aria-label="Portal switcher">
            <a className="topbar__portal-link topbar__portal-link--active" href="https://docs.sysmapper.fyi">
              Docs
            </a>
            <a className="topbar__portal-link" href="https://dev.sysmapper.fyi">
              Dev
            </a>
          </div>
        </div>

        <div className="topbar__right">
          <div className="search-box">
            <svg
              className="search-box__icon"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              className="search-box__input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search docs..."
              aria-label="Search documentation"
            />
          </div>
          <a className="pill-cta" href="https://app.sysmapper.fyi">
            LAUNCH APP
          </a>
        </div>
      </header>

      <section className="hero">
        <div className="hero__grid" aria-hidden="true" />
        <div className="hero__inner">
          <div className="hero__eyebrow">
            <span className="hero__dot" />
            <span>Operational Documentation · EVE Online</span>
          </div>
          <h1 className="hero__title">
            <span className="hero__title-accent">Tactical Chain Intelligence</span>
            <span className="hero__title-main">Built for J-Space.</span>
          </h1>
          <p className="hero__subtitle">
            Zero-lag wormhole mapping powered by parallel Virtual-Thread ESI ingestion, strict
            session isolation, and anonymous system presence designed for uncompromising fleet OpSec.
          </p>
          <div className="hero__actions">
            <button type="button" className="pill-cta" onClick={() => jumpTo('overview')}>
              EXPLORE DOCS
            </button>
            <a className="pill-cta pill-cta--ghost" href="https://app.sysmapper.fyi">
              OPEN APP →
            </a>
          </div>
        </div>
        <div className="announcement-bar">
          Closed Beta Active — 500 slots available for Wormhole Corporations &amp; Alliances ·
          <a href="https://app.sysmapper.fyi">Request Onboarding →</a>
        </div>
      </section>

      <div className="layout">
        <aside className="sidebar" aria-label="Documentation index">
          <p className="sidebar__heading">Quick Navigation</p>
          <ul className="sidebar__list">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`sidebar__btn${activeId === s.id ? ' sidebar__btn--active' : ''}`}
                  onClick={() => jumpTo(s.id)}
                >
                  {s.sidebarLabel}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main className="content">
          {matchingIds.size === 0 && (
            <div className="search-empty">
              No sections match <strong>&ldquo;{searchQuery}&rdquo;</strong>. Clear the search box to
              view all documentation.
            </div>
          )}

          {matchingIds.has('overview') && (
            <section
              id="overview"
              className={`doc-section${trimmedQuery ? ' doc-section--match' : ''}`}
            >
              <div className="doc-section__eyebrow">01 · Overview &amp; Closed Beta</div>
              <h2>Operational Overview</h2>
              <p>
                SysMapper is a real-time EVE Online chain mapper engineered for wormhole
                corporations, scouts, and null-sec alliances. Connected pilots trigger automatic
                ESI jump tracking rendered on a shared tactical canvas backed by live SDE and
                Anoik.is system metadata.
              </p>
              <div className="callout callout--amber">
                <strong>Closed Beta Cap:</strong> Access is currently limited to{' '}
                <strong>100 total pilots</strong> across onboarded corporations and alliances to
                preserve deterministic polling latency and responsive chain synchronization.
              </div>
              <div className="card-grid">
                <div className="info-card">
                  <div className="info-card__title">Automatic Jump Ingestion</div>
                  <span className="info-card__code">STARGATE / WORMHOLE</span>
                  <div className="info-card__desc">
                    Server-side classification using CCP SDE stargate adjacencies and Anoik.is
                    wormhole class, effect, and static metadata.
                  </div>
                </div>
                <div className="info-card">
                  <div className="info-card__title">OpSec by Design</div>
                  <span className="info-card__code">ANONYMOUS PRESENCE</span>
                  <div className="info-card__desc">
                    Nodes display only anonymous pilot counts, never character names or personal
                    location highlights.
                  </div>
                </div>
                <div className="info-card">
                  <div className="info-card__title">Scoped Workspaces</div>
                  <span className="info-card__code">CORP / ALLIANCE / GROUP</span>
                  <div className="info-card__desc">
                    Isolated maps with live CEO/Executor verification and per-map permission flags
                    for custom scout groups.
                  </div>
                </div>
              </div>
            </section>
          )}

          {matchingIds.has('privacy') && (
            <section
              id="privacy"
              className={`doc-section${trimmedQuery ? ' doc-section--match' : ''}`}
            >
              <div className="doc-section__eyebrow">02 · Privacy &amp; OpSec</div>
              <h2>Privacy &amp; Explicit Connect</h2>
              <p>
                Authentication runs through EVE Online SSO (OAuth2 Authorization Code + PKCE).
                Every browser receives an isolated <code>HttpOnly</code> session cookie: characters
                linked on your device are strictly private to your session and are never exposed to
                other users or browsers.
              </p>
              <div className="card-grid">
                <div className="info-card">
                  <div className="info-card__title">Online Status Scope</div>
                  <span className="info-card__code">esi-location.read_online.v1</span>
                  <div className="info-card__desc">
                    Detects whether a pilot is online on Tranquility so offline pilots stop
                    generating location queries immediately.
                  </div>
                </div>
                <div className="info-card">
                  <div className="info-card__title">Location Scope</div>
                  <span className="info-card__code">esi-location.read_location.v1</span>
                  <div className="info-card__desc">
                    Reads the current solar system ID only while the pilot is online and explicitly
                    connected to a map.
                  </div>
                </div>
              </div>
              <div className="callout">
                <strong>Zero Token Exposure:</strong> OAuth2 access and refresh tokens are stored
                and refreshed exclusively server-side in PostgreSQL. They are marked write-only and
                never serialized back into API responses.
              </div>
              <h3>Viewing vs. Connect / Disconnect</h3>
              <p>
                Choosing a map from the dropdown opens it for <strong>viewing only</strong>. Even if
                a pilot is online in EVE Online, SysMapper will <strong>not</strong> record jumps or
                count their presence on a map until you click the explicit <strong>Connect</strong>{' '}
                button next to the selector. Click <strong>Disconnect</strong> anytime to detach
                tracking from the active map.
              </p>
              <h3>Anonymous Presence Model</h3>
              <p>
                System nodes never show pilot names or green personal borders. Instead, each node
                displays anonymous pilot icons matching <code>pilotCount</code> (connected, online
                pilots currently in that system). The bottom-left Chain HUD lists which pilots are
                connected to the map without disclosing their solar system.
              </p>
            </section>
          )}

          {matchingIds.has('tactical') && (
            <section
              id="tactical"
              className={`doc-section${trimmedQuery ? ' doc-section--match' : ''}`}
            >
              <div className="doc-section__eyebrow">03 · Tactical Map &amp; Wormhole Math</div>
              <h2>Tactical Map &amp; Intel</h2>
              <p>
                K-Space (<strong>HS</strong>, <strong>LS</strong>, <strong>NS</strong>) and J-Space
                (<strong>C1–C6</strong>, <strong>Thera</strong>, Shattered) systems display static
                exits, planetary compositions, and wormhole effect tags. Solid arcs indicate
                permanent stargates; dashed arcs represent wormholes.
              </p>
              <h3>K-Space Gates Toggle (OFF / ON)</h3>
              <ul>
                <li>
                  <strong>OFF (default):</strong> Jumping out of J-Space into K-Space records the
                  first civilian exit system so your way out remains visible, while ignoring
                  subsequent <code>K-Space → K-Space</code> stargate hops.
                </li>
                <li>
                  <strong>ON:</strong> Tracks and draws all <code>K-Space → K-Space</code> stargate
                  connections normally.
                </li>
              </ul>
              <h3>Mass States &amp; Numeric Interval</h3>
              <div className="pill-row">
                <span className="status-pill status-pill--fresh">Fresh · 50%–110% M₀</span>
                <span className="status-pill status-pill--reduced">Reduced · 10%–50% M₀</span>
                <span className="status-pill status-pill--critical">Critical · 0%–10% M₀</span>
                <span className="status-pill status-pill--eol">EOL · &lt; 4h</span>
              </div>
              <p>
                Click any wormhole arc to open the right-side Inspector Panel. You can assign the
                wormhole code (e.g. <code>U210</code>), set mass state (updating line color and
                thickness), flag <strong>EOL</strong> (pulsing badge on the arc), or paste raw EVE{' '}
                <em>Show Info</em> text. For known codes (excluding <code>K162</code>), the
                Inspector calculates the remaining mass interval{' '}
                <strong>[M<sub>min</sub>, M<sub>max</sub>]</strong> in tonnes and displays the
                single-jump limit (<strong>Max Jump</strong>).
              </p>
              <h3>Scout Essentials: Signatures, Placeholders &amp; D-Scan</h3>
              <ul>
                <li>
                  <strong>Probe Scanner Paste:</strong> Open the <strong>Signatures</strong> tab in
                  the System Inspector and paste tab-separated Probe Scanner rows (<code>CTRL+A → CTRL+C</code>).
                  Signatures are classified (<code>WORMHOLE</code>, <code>RELIC</code>, <code>DATA</code>,{' '}
                  <code>GAS</code>, <code>COMBAT</code>, <code>ORE</code>), timestamped, pruned if
                  disappeared, and copyable as bookmarks in one click.
                </li>
                <li>
                  <strong>Unscanned WH Placeholders:</strong> Create a dashed placeholder node from
                  any unlinked wormhole signature via <strong>+ Unscanned Node</strong>. When a
                  connected pilot jumps through into the new system (or resolves it manually in the
                  Inspector), the placeholder automatically converts into the real system node.
                </li>
                <li>
                  <strong>D-Scan Structure Detection:</strong> Paste Directional Scan output in the{' '}
                  <strong>Structures</strong> tab to automatically filter and track Citadels,
                  Engineering Complexes, Refineries, Control Towers (POS), and Flex structures.
                  Nodes show compact badges for unscanned wormholes and detected structures.
                </li>
              </ul>
            </section>
          )}

          {matchingIds.has('permissions') && (
            <section
              id="permissions"
              className={`doc-section${trimmedQuery ? ' doc-section--match' : ''}`}
            >
              <div className="doc-section__eyebrow">04 · Governance &amp; Access Control</div>
              <h2>Corp, Alliance &amp; Group Permissions</h2>
              <p>
                Every workspace enforces server-side authorization for viewing, mapping, creating,
                clearing, and deleting maps. The <strong>Clear</strong> button leaves a map at 0
                nodes without re-seeding stationary pilots until their next jump.
              </p>
              <div className="perm-table-wrap">
                <table className="perm-table">
                  <thead>
                    <tr>
                      <th>Scope</th>
                      <th>View &amp; Map</th>
                      <th>Create New Maps</th>
                      <th>Clear / Delete</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Default (Personal)</td>
                      <td><span className="badge-yes">Session Owner</span></td>
                      <td><span className="badge-yes">Session Owner</span></td>
                      <td><span className="badge-opt">Clear Only</span></td>
                    </tr>
                    <tr>
                      <td>Corp / Alliance (Primary)</td>
                      <td><span className="badge-yes">All Members</span></td>
                      <td><span className="badge-opt">CEO / Executor / Delegates</span></td>
                      <td><span className="badge-opt">CEO / Delegates</span></td>
                    </tr>
                    <tr>
                      <td>Corp / Alliance (Extra)</td>
                      <td><span className="badge-opt">Configured Flags</span></td>
                      <td><span className="badge-opt">CEO / Executor / Delegates</span></td>
                      <td><span className="badge-opt">Owner / CEO / Delegates</span></td>
                    </tr>
                    <tr>
                      <td>Custom Groups</td>
                      <td><span className="badge-opt">Per-Map (View/Map)</span></td>
                      <td><span className="badge-yes">Group Leader Only</span></td>
                      <td><span className="badge-opt">Leader / Clear Flag</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                On <strong>Custom Groups</strong>, only the group owner/admin can create or delete
                maps, while other members receive explicit per-map flags (<code>View</code>,{' '}
                <code>Map</code>, <code>Clear</code>) configurable from the <strong>Permessi</strong>{' '}
                tab.
              </p>
            </section>
          )}
        </main>
      </div>

      <footer className="footer">
        EVE Online, the EVE logo, EVE and all associated logos and designs are the intellectual
        property of CCP hf. All artwork, screenshots, characters, vehicles, storylines, world facts
        or other recognizable features of the intellectual property relating to these trademarks are
        likewise the intellectual property of CCP hf. SysMapper is an independent third-party tool
        and is not affiliated with or endorsed by CCP hf.
      </footer>
    </>
  )
}

export default App
