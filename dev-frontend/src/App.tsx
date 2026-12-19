import { useMemo, useState } from 'react'
import { CodeBlock } from './components/CodeBlock'
import { MathBlock } from './components/MathBlock'

interface DevSectionMeta {
  id: string
  navLabel: string
  sidebarLabel: string
  keywords: string
}

const SECTIONS: DevSectionMeta[] = [
  {
    id: 'overview',
    navLabel: '01 Overview',
    sidebarLabel: '01 · System Architecture & OpSec',
    keywords:
      'architecture opsec sessionownerid httponly activemapid connectedmapid pilotcount trackkspacegates stargate',
  },
  {
    id: 'concurrency',
    navLabel: '02 Concurrency',
    sidebarLabel: '02 · Concurrent Polling Engine',
    keywords:
      'concurrency virtual threads executor completablefuture allof timeout polloutcome dblock transactiontemplate',
  },
  {
    id: 'backoff',
    navLabel: '03 Backoff & ESI',
    sidebarLabel: '03 · Adaptive Backoff & Circuit Breaker',
    keywords:
      'backoff adaptive esi rate limit 420 x-esi-error-limit-remain circuit breaker 30s 15s 5s',
  },
  {
    id: 'physics',
    navLabel: '04 Physics & Mass Math',
    sidebarLabel: '04 · Graph Layout, Verlet & Mass Math',
    keywords:
      'physics verlet rope pushoutofrects aabb layout offset 340 42 whshowinfo eol mass fresh reduced critical max jump',
  },
]

const VIRTUAL_THREAD_SNIPPET = `// Phase 1: Parallel non-blocking HTTP I/O on Java 21 Virtual Threads
List<CompletableFuture<PollOutcome>> futures = inputs.stream()
    .map(input -> CompletableFuture.supplyAsync(() -> fetchCharacterState(input), virtualExecutor))
    .toList();

CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new))
    .orTimeout(GLOBAL_POLL_TIMEOUT_SECONDS, TimeUnit.SECONDS) // 4s hard barrier
    .join();

// Phase 2: Serialized atomic PostgreSQL commit (no JDBC connection held during HTTP)
synchronized (dbLock) {
    transactionTemplate.executeWithoutResult(status -> applyOutcomes(completed));
}`

const CIRCUIT_BREAKER_SNIPPET = `private void checkEsiErrorLimit(HttpResponse<?> res) {
    if (res.statusCode() == 420) {
        esiPausedUntil.set(Instant.now().plusSeconds(ESI_PAUSE_SECONDS)); // 30s
        return;
    }
    res.headers().firstValue("X-ESI-Error-Limit-Remain").ifPresent(raw -> {
        int remain = Integer.parseInt(raw.trim());
        if (remain < ESI_ERROR_LIMIT_THRESHOLD) { // < 20
            esiPausedUntil.set(Instant.now().plusSeconds(ESI_PAUSE_SECONDS));
        }
    });
}`

const MASS_ESTIMATE_SNIPPET = `const MASS_BOUNDS: Record<WhMass, [number, number]> = {
  fresh: [0.5, 1.1],
  reduced: [0.1, 0.5],
  critical: [0, 0.1],
}

export function estimateRemainingMass(whCode: string | null | undefined, massState: WhMass) {
  const code = whCode?.trim().toUpperCase()
  if (!code || code === 'K162' || !WH_MASS_CATALOG[code]) {
    return { minTonnes: null, maxTonnes: null, maxJumpTonnes: null, qualitativePct: QUALITATIVE_PCT[massState] }
  }
  const spec = WH_MASS_CATALOG[code]
  const [lowFactor, highFactor] = MASS_BOUNDS[massState]
  return {
    minTonnes: Math.round(spec.totalTonnes * lowFactor),
    maxTonnes: Math.round(spec.totalTonnes * highFactor),
    maxJumpTonnes: spec.maxJumpTonnes,
    qualitativePct: QUALITATIVE_PCT[massState],
  }
}`

export function App() {
  const [activeId, setActiveId] = useState('overview')
  const [searchQuery, setSearchQuery] = useState('')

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
          <a className="topbar__brand" href="https://dev.sysmapper.fyi">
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
            <a className="topbar__portal-link" href="https://docs.sysmapper.fyi">
              Docs
            </a>
            <a className="topbar__portal-link topbar__portal-link--active" href="https://dev.sysmapper.fyi">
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
              placeholder="Filter specs..."
              aria-label="Filter engineering specifications"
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
            <span>Engineering, Concurrency &amp; Mathematical Spec</span>
          </div>
          <h1 className="hero__title">
            <span className="hero__title-accent">Deterministic Concurrency</span>
            <span className="hero__title-main">for Real-Time Telemetry.</span>
          </h1>
          <p className="hero__subtitle">
            Inside SysMapper&apos;s Java 21 Virtual-Thread ESI ingestion pipeline, HttpOnly OpSec
            isolation model, 60fps Verlet rope solver, and wormhole mass/lifetime interval math.
          </p>
          <div className="hero__actions">
            <button type="button" className="pill-cta" onClick={() => jumpTo('concurrency')}>
              READ ARCHITECTURE
            </button>
            <a className="pill-cta pill-cta--ghost" href="https://docs.sysmapper.fyi">
              USER DOCS →
            </a>
          </div>
        </div>
        <div className="announcement-bar">
          Architecture Spec v0.1 · Java 21 Virtual Threads · Zero-Lock Network I/O · 60fps Verlet
          Solver ·
          <a href="https://app.sysmapper.fyi">Launch Mapper →</a>
        </div>
      </section>

      <div className="layout">
        <aside className="sidebar" aria-label="Engineering index">
          <p className="sidebar__heading">Specification Index</p>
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
              No specifications match <strong>&ldquo;{searchQuery}&rdquo;</strong>. Clear the filter
              to view all sections.
            </div>
          )}

          {matchingIds.has('overview') && (
            <section
              id="overview"
              className={`dev-section${trimmedQuery ? ' dev-section--match' : ''}`}
            >
              <div className="dev-section__eyebrow">01 · System Architecture &amp; OpSec Isolation</div>
              <h2>Session Isolation, Explicit Telemetry &amp; Topology Filtering</h2>
              <p>
                SysMapper isolates browser rendering from authoritative ESI state ingestion behind
                a Caddy reverse proxy. Every security boundary is enforced server-side in Spring
                Boot 3.4 before any PostgreSQL read or write executes.
              </p>
              <div className="arch-grid">
                <div className="arch-card">
                  <div className="arch-card__title">sessionOwnerId (HttpOnly)</div>
                  <div className="arch-card__desc">
                    Each browser receives an isolated <code>sysmapper_session</code> cookie.
                    Character lists, mutations, and <code>personal:{'{ownerId}'}</code> maps are
                    strictly scoped to that owner ID.
                  </div>
                </div>
                <div className="arch-card">
                  <div className="arch-card__title">activeMapId vs connectedMapId</div>
                  <div className="arch-card__desc">
                    Dropdown selection updates <code>activeMapId</code> (read/view only). Only an
                    explicit <code>Connect</code> sets <code>connectedMapId</code> and authorizes
                    ESI jump tracking onto that map.
                  </div>
                </div>
                <div className="arch-card">
                  <div className="arch-card__title">Anonymous pilotCount</div>
                  <div className="arch-card__desc">
                    Node DTOs omit character IDs and names completely, exposing only the integer{' '}
                    <code>pilotCount</code>. The map-level <code>connectedPilots</code> list omits
                    solar system IDs.
                  </div>
                </div>
                <div className="arch-card">
                  <div className="arch-card__title">trackKSpaceGates Filter</div>
                  <div className="arch-card__desc">
                    Defaults to <code>false</code>. When disabled, <code>K-Space → K-Space</code>{' '}
                    stargate jumps are ignored while the first civilian exit from a J-Space wormhole
                    is always preserved.
                  </div>
                </div>
              </div>
            </section>
          )}

          {matchingIds.has('concurrency') && (
            <section
              id="concurrency"
              className={`dev-section${trimmedQuery ? ' dev-section--match' : ''}`}
            >
              <div className="dev-section__eyebrow">02 · Concurrent Polling Engine</div>
              <h2>Network-First / Atomic-DB-Commit (EsiPollingService.java)</h2>
              <p>
                Sequential polling drifts past the 5-second cadence once{' '}
                <MathBlock tex="T_{\text{seq}} > 5\text{ s}" display={false} />. Dispatching HTTP
                I/O onto Java 21 Virtual Threads with a hard 4-second batch barrier bounds total
                cycle latency to the slowest single response (capped at 4s) plus DB commit time:
              </p>
              <MathBlock tex="T_{\text{seq}} = \sum_{i=1}^{N} t_i \quad \longrightarrow \quad T_{\text{batch}} \approx \min\!\left(\max_{1 \le i \le N}(t_i),\; 4\text{ s}\right) + T_{\text{DB}}" />
              <p>
                Each virtual thread executes only HTTP calls (token refresh, <code>/online/</code>,
                and <code>/location/</code>) and returns an immutable <code>PollOutcome</code>{' '}
                record without holding a JDBC connection. Once the barrier completes, outcomes are
                committed atomically inside <code>synchronized (dbLock)</code> and{' '}
                <code>TransactionTemplate</code> so simultaneous jumps through the same wormhole
                never produce duplicate nodes or edges.
              </p>
              <CodeBlock
                title="Two-Phase Virtual Thread Polling"
                language="Java 21"
                code={VIRTUAL_THREAD_SNIPPET}
              />
            </section>
          )}

          {matchingIds.has('backoff') && (
            <section
              id="backoff"
              className={`dev-section${trimmedQuery ? ' dev-section--match' : ''}`}
            >
              <div className="dev-section__eyebrow">03 · Adaptive Backoff &amp; ESI Circuit Breaker</div>
              <h2>Rate-Limit Resilience &amp; Offline Backoff</h2>
              <p>
                To minimize unnecessary ESI calls while keeping in-game logins responsive,{' '}
                <code>EsiPollingService</code> computes a per-character polling interval{' '}
                <MathBlock tex="\Delta t_{\text{poll}}(c)" display={false} /> from online status and
                recent frontend activity (<MathBlock tex="t_{\text{UI}}" display={false} />):
              </p>
              <MathBlock tex="\Delta t_{\text{poll}}(c) = \begin{cases} 5\text{ s} & \text{if } c.\text{online} = \text{true} \\ 5\text{ s} & \text{if } c.\text{online} = \text{false} \land (t - t_{\text{UI}}) < 20\text{ s} \\ 15\text{ s} & \text{otherwise (idle background backoff)} \end{cases}" />
              <p>
                Every ESI response passes through <code>checkEsiErrorLimit</code>. If HTTP{' '}
                <code>420</code> is returned or <code>X-ESI-Error-Limit-Remain &lt; 20</code>, a
                30-second circuit breaker pauses all virtual-thread polling globally via{' '}
                <code>esiPausedUntil</code>.
              </p>
              <CodeBlock
                title="ESI Error-Limit Circuit Breaker"
                language="Java 21"
                code={CIRCUIT_BREAKER_SNIPPET}
              />
            </section>
          )}

          {matchingIds.has('physics') && (
            <section
              id="physics"
              className={`dev-section${trimmedQuery ? ' dev-section--match' : ''}`}
            >
              <div className="dev-section__eyebrow">04 · Graph Layout, Verlet Physics &amp; Wormhole Mass Math</div>
              <h2>Deterministic Layout, Rope Solver &amp; Interval Estimation</h2>
              <p>
                New nodes discovered by ESI are spawned relative to the pilot&apos;s previous node{' '}
                <MathBlock tex="\mathbf{p}_{k-1} = (x_{k-1}, y_{k-1})" display={false} /> with
                offset <MathBlock tex="\Delta\mathbf{p} = (340, 42)" display={false} />. Connecting
                arcs run a 60fps Verlet physics solver (<code>rope.ts</code>) with AABB obstacle
                repulsion (<code>pushOutOfRects</code>) against system card bounding boxes.
              </p>
              <h3>EOL Lifetime Interval Intersection (whShowInfo.ts)</h3>
              <p>
                Each pasted <em>Show Info</em> observation defines a remaining-life window{' '}
                <MathBlock tex="[t + \Delta_{\min},\; t + \Delta_{\max}]" display={false} />.
                Successive consistent observations tighten the valid collapse interval via set
                intersection (falling back to the latest window if observations contradict):
              </p>
              <MathBlock tex="[t_{\min}',\; t_{\max}'] = \bigl[\max(t_{\min},\; t + \Delta_{\min}),\;\; \min(t_{\max},\; t + \Delta_{\max})\bigr]" />
              <h3>Remaining Mass Interval Estimation</h3>
              <p>
                For known wormhole codes (excluding <code>K162</code>) with nominal total mass{' '}
                <MathBlock tex="M_0" display={false} /> and CCP&apos;s{' '}
                <MathBlock tex="\pm 10\%" display={false} /> spawn variance,{' '}
                <code>estimateRemainingMass</code> computes{' '}
                <MathBlock tex="[M_{\min}, M_{\max}]" display={false} /> in tonnes alongside the
                single-jump limit (<code>maxJumpTonnes</code>):
              </p>
              <MathBlock tex="M_{\text{rem}} \in \begin{cases} [0.50\,M_0,\; 1.10\,M_0] & \text{fresh (Stable)} \\ [0.10\,M_0,\; 0.50\,M_0] & \text{reduced (Destab)} \\ [0,\; 0.10\,M_0] & \text{critical (Verge of Collapse)} \end{cases}" />
              <CodeBlock
                title="estimateRemainingMass (whShowInfo.ts)"
                language="TypeScript"
                code={MASS_ESTIMATE_SNIPPET}
              />
            </section>
          )}
        </main>
      </div>

      <footer className="footer">
        <div className="footer__links">
          <a href="https://app.sysmapper.fyi">app.sysmapper.fyi</a>
          <a href="https://docs.sysmapper.fyi">docs.sysmapper.fyi</a>
        </div>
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
