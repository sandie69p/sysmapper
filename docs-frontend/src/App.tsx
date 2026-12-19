import { useState } from 'react'

interface DocSection {
  id: string
  label: string
}

const SECTIONS: DocSection[] = [
  { id: 'overview', label: 'Overview & Closed Beta' },
  { id: 'getting-started', label: 'Getting Started & Privacy' },
  { id: 'tactical-map', label: 'Tactical Map & WH Intel' },
  { id: 'permissions', label: 'Corp & Alliance Permissions' },
]

export function App() {
  const [activeId, setActiveId] = useState<string>('overview')

  const jumpTo = (id: string) => {
    setActiveId(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <header className="topbar">
        <a className="topbar__brand" href="https://docs.sysmapper.fyi">
          <img
            src="/icon-96x96.png"
            alt="SysMapper"
            width={24}
            height={24}
            style={{ display: 'block', borderRadius: 5 }}
          />
          <span>SysMapper</span>
          <span className="topbar__badge">Docs</span>
        </a>
        <nav className="topbar__nav" aria-label="Site switcher">
          <a className="topbar__link" href="https://app.sysmapper.fyi">App</a>
          <a className="topbar__link topbar__link--active" href="https://docs.sysmapper.fyi">Docs</a>
          <a className="topbar__link" href="https://dev.sysmapper.fyi">Dev</a>
        </nav>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Documentation sections">
          <p className="sidebar__heading">User &amp; Corp Guide</p>
          <ul className="sidebar__list">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={`sidebar__btn${activeId === s.id ? ' sidebar__btn--active' : ''}`}
                  onClick={() => jumpTo(s.id)}
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main className="content">
          <section id="overview" className="doc-section">
            <div className="doc-section__eyebrow">01 · Introduction</div>
            <h1>SysMapper Overview &amp; Closed Beta</h1>
            <p>
              SysMapper is a real-time EVE Online wormhole and chain mapping platform built for
              scouts, wormhole corporations, and null-sec alliances. Every jump made by a
              connected pilot is detected automatically via ESI and rendered on a shared tactical
              canvas with live system metadata and connection lifecycles.
            </p>
            <div className="callout">
              <strong>Closed Beta Access:</strong> SysMapper is currently operating in a controlled
              Closed Beta capped at <strong>500 total pilots</strong> across participating
              corporations and alliances. This cap guarantees low-latency ESI polling and sub-second
              chain synchronization for every active fleet.
            </div>
            <h3>Key Capabilities</h3>
            <ul>
              <li>Automatic K-Space and J-Space chain discovery with Stargate vs. Wormhole classification.</li>
              <li>Real-time pilot presence badges in the bottom-left Chain HUD with one-click camera focus.</li>
              <li>Multi-workspace isolation for Personal, Corporation, Alliance, and invite-only Custom Groups.</li>
              <li>Granular Clear permissions backed by live Corporation and Alliance CEO verification.</li>
            </ul>
          </section>

          <section id="getting-started" className="doc-section">
            <div className="doc-section__eyebrow">02 · Authentication &amp; Security</div>
            <h2>Getting Started &amp; Privacy</h2>
            <p>
              Sign in directly through EVE Online Single Sign-On (SSO) using OAuth2 Authorization
              Code with PKCE. Click <strong>Connect EVE</strong> in the top-left bar, authorize
              your pilot on CCP&apos;s official login portal, and you will be returned straight to
              your active map.
            </p>
            <div className="callout callout--privacy">
              <strong>Strict Least-Privilege Scopes:</strong> SysMapper requests <em>only</em> the
              two read-only location scopes required to track jumps. It never requests wallet,
              assets, mail, contacts, or hangar access.
            </div>
            <div className="scope-grid">
              <div className="scope-card">
                <div className="scope-card__title">Online Status</div>
                <span className="scope-card__code">esi-location.read_online.v1</span>
                <div className="scope-card__desc">
                  Detects whether your pilot is currently logged in to Tranquility so SysMapper can
                  pause location checks while you are offline.
                </div>
              </div>
              <div className="scope-card">
                <div className="scope-card__title">Solar System Location</div>
                <span className="scope-card__code">esi-location.read_location.v1</span>
                <div className="scope-card__desc">
                  Reads your pilot&apos;s current solar system ID to automatically draw nodes and
                  connections as you jump gates or wormholes.
                </div>
              </div>
            </div>
            <h3>Server-Side Token Handling</h3>
            <p>
              After the initial PKCE exchange, your OAuth2 access and refresh tokens are persisted
              server-side in PostgreSQL. Token refreshes and ESI polling happen exclusively on the
              backend, and tokens are never serialized back into HTTP API responses.
            </p>
          </section>

          <section id="tactical-map" className="doc-section">
            <div className="doc-section__eyebrow">03 · Chain Intelligence</div>
            <h2>Tactical Map &amp; Wormhole Intel</h2>
            <p>
              Systems are color-coded by space class: High-Sec (<strong>HS</strong>), Low-Sec (
              <strong>LS</strong>), Null-Sec (<strong>NS</strong>), <strong>Thera</strong>, and
              J-Space classes <strong>C1–C6</strong> (plus Shattered variants). Each node displays
              static exits, planetary composition indicators, and active pilot markers.
            </p>
            <h3>Connection States &amp; Mass Tracking</h3>
            <p>
              Solid lines represent permanent Stargates; dashed lines represent Wormholes. Click any
              wormhole connection to open the right-side Inspector and update intel in real time:
            </p>
            <div className="pill-row">
              <span className="status-pill status-pill--fresh">Stable (Fresh)</span>
              <span className="status-pill status-pill--reduced">Destab (Reduced)</span>
              <span className="status-pill status-pill--critical">Critical</span>
              <span className="status-pill status-pill--eol">EOL (&lt; 4h)</span>
            </div>
            <ul>
              <li>
                <strong>System Inspector:</strong> Click any system node to view security status,
                region, static wormhole destinations, full wormhole effect bonuses/penalties, and
                online pilots currently in-system.
              </li>
              <li>
                <strong>Wormhole Inspector:</strong> Set the wormhole code (e.g. <code>U210</code>),
                toggle mass state (changing line color and thickness), mark <strong>EOL</strong>{' '}
                (displaying a pulsing badge on the arc), or paste raw EVE <em>Show Info</em> text.
              </li>
            </ul>
          </section>

          <section id="permissions" className="doc-section">
            <div className="doc-section__eyebrow">04 · Fleet &amp; Workspace Governance</div>
            <h2>Corp &amp; Alliance Permissions</h2>
            <p>
              Use the Workspace selector next to your pilot pill to switch between maps without
              losing your active session. Switching maps updates your pilot&apos;s active tracking
              destination so new jumps are recorded directly onto the selected chain.
            </p>
            <ul>
              <li><strong>Personal:</strong> Visible only to your character.</li>
              <li><strong>Corp:</strong> Automatically shared with all pilots in the same EVE corporation.</li>
              <li><strong>Alliance:</strong> Automatically shared across your entire EVE alliance.</li>
              <li><strong>Custom Group:</strong> Cross-corp/cross-alliance workspaces joined via an 8-character invite code.</li>
            </ul>
            <h3>Granular Clear Protection</h3>
            <p>
              Clearing a shared map is protected server-side. The <strong>Clear</strong> button is
              only enabled—and <code>DELETE /api/map</code> is only accepted—for:
            </p>
            <ul>
              <li>The map creator (<code>ownerCharacterId</code>).</li>
              <li>The Corporation CEO (automatically verified against ESI) on Corp maps.</li>
              <li>The Alliance Executor Corporation CEO on Alliance maps.</li>
              <li>The Custom Group owner/admin on Custom maps.</li>
              <li>Pilots explicitly granted permission in the <strong>Permessi Clear</strong> tab.</li>
            </ul>
          </section>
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
