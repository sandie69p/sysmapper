import { useState } from 'react'
import { CodeBlock } from './components/CodeBlock'
import { MathBlock } from './components/MathBlock'

const SECTIONS = [
  { id: 'overview', label: 'System Overview' },
  { id: 'polling', label: 'Concurrent Polling Engine' },
  { id: 'backoff', label: 'Adaptive Backoff & ESI Bucket' },
  { id: 'graph-mass', label: 'Graph Layout & WH Mass Math' },
]

const VIRTUAL_THREAD_SNIPPET = `// Phase 1: Parallel non-blocking network I/O on Java 21 Virtual Threads
try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
    List<CompletableFuture<PollOutcome>> futures = eligibleInputs.stream()
        .map(in -> CompletableFuture.supplyAsync(() -> fetchCharacterState(in), executor))
        .toList();

    CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new))
        .orTimeout(4, TimeUnit.SECONDS)
        .join();
}

// Phase 2: Single-threaded atomic PostgreSQL commit (no DB connection held during HTTP)
synchronized (dbLock) {
    transactionTemplate.executeWithoutResult(tx -> applyOutcomes(completed));
}`

const CIRCUIT_BREAKER_SNIPPET = `private void checkEsiErrorLimit(HttpResponse<?> response) {
    if (response.statusCode() == 420) {
        esiPausedUntil.set(Instant.now().plusSeconds(30));
        return;
    }
    response.headers().firstValue("X-ESI-Error-Limit-Remain").ifPresent(raw -> {
        int remain = Integer.parseInt(raw.trim());
        if (remain < 20) {
            esiPausedUntil.set(Instant.now().plusSeconds(30));
        }
    });
}`

export function App() {
  const [activeId, setActiveId] = useState('overview')

  const jumpTo = (id: string) => {
    setActiveId(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <header className="topbar">
        <a className="topbar__brand" href="https://dev.sysmapper.fyi">
          <img
            src="/icon-96x96.png"
            alt="SysMapper"
            width={24}
            height={24}
            style={{ display: 'block', borderRadius: 5 }}
          />
          <span>SysMapper</span>
          <span className="topbar__badge">Dev</span>
        </a>
        <nav className="topbar__nav" aria-label="Site switcher">
          <a className="topbar__link" href="https://app.sysmapper.fyi">App</a>
          <a className="topbar__link" href="https://docs.sysmapper.fyi">Docs</a>
          <a className="topbar__link topbar__link--active" href="https://dev.sysmapper.fyi">Dev</a>
        </nav>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-label="Engineering sections">
          <p className="sidebar__heading">Engineering &amp; Math</p>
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
          <section id="overview" className="dev-section">
            <div className="dev-section__eyebrow">01 · Architecture</div>
            <h1>System Overview</h1>
            <p>
              SysMapper separates interactive client rendering from authoritative EVE ESI state
              ingestion. Edge TLS termination and subdomain routing are handled by Caddy, while a
              Java 21 Spring Boot 3.4 backend orchestrates concurrent ESI polling and PostgreSQL 16
              persistence.
            </p>
            <div className="arch-grid">
              <div className="arch-card">
                <div className="arch-card__title">EVE SSO OAuth2 PKCE</div>
                <div className="arch-card__desc">
                  Browser-initiated S256 PKCE handshake; tokens are persisted server-side and never
                  re-exposed in HTTP responses.
                </div>
              </div>
              <div className="arch-card">
                <div className="arch-card__title">Java 21 + Spring Boot 3.4</div>
                <div className="arch-card__desc">
                  Virtual-thread ESI poller, SDE + Anoik.is in-memory catalog, and scoped
                  multi-workspace REST API.
                </div>
              </div>
              <div className="arch-card">
                <div className="arch-card__title">PostgreSQL 16</div>
                <div className="arch-card__desc">
                  Stores scoped map nodes, wormhole edges, character sessions, custom groups, and
                  clear permissions.
                </div>
              </div>
              <div className="arch-card">
                <div className="arch-card__title">React + Verlet Canvas</div>
                <div className="arch-card__desc">
                  60fps SVG rope simulation with drag-safe 4s backend synchronization and tactical
                  inspector panels.
                </div>
              </div>
            </div>
          </section>

          <section id="polling" className="dev-section">
            <div className="dev-section__eyebrow">02 · Concurrency Model</div>
            <h2>Concurrent Polling Engine</h2>
            <p>
              Sequential polling scales linearly with active pilots, causing tick drift once{' '}
              <MathBlock tex="T_{\text{seq}} > 5\text{ s}" display={false} />. By dispatching HTTP
              I/O across Java 21 Virtual Threads with a hard 4-second batch barrier, total cycle
              latency collapses to the slowest single response plus atomic DB commit time:
            </p>
            <MathBlock tex="T_{\text{seq}} = \sum_{i=1}^{N} t_i \quad \longrightarrow \quad T_{\text{batch}} \approx \min\!\left(\max_{1 \le i \le N}(t_i),\; 4\text{ s}\right) + T_{\text{DB}}" />
            <p>
              Network calls return immutable <code>PollOutcome</code> records without holding a
              PostgreSQL connection. Database writes are then serialized via{' '}
              <code>TransactionTemplate</code> under a single lock so simultaneous jumps through the
              same wormhole never create duplicate nodes or edges.
            </p>
            <CodeBlock
              title="Two-Phase Virtual Thread Polling"
              language="Java 21"
              code={VIRTUAL_THREAD_SNIPPET}
            />
          </section>

          <section id="backoff" className="dev-section">
            <div className="dev-section__eyebrow">03 · Rate Limiting &amp; Resilience</div>
            <h2>Adaptive Backoff &amp; ESI Token Bucket</h2>
            <p>
              EVE ESI enforces per-route and error-budget limits keyed by{' '}
              <MathBlock tex="(\text{ApplicationID}, \text{CharacterID})" display={false} />.
              SysMapper minimizes idle request volume using an adaptive offline interval{' '}
              <MathBlock tex="\Delta t_{\text{off}}" display={false} /> governed by live UI activity:
            </p>
            <MathBlock tex="\Delta t_{\text{poll}}(c) = \begin{cases} 5\text{ s} & \text{if } c.\text{online} = \text{true} \\ 5\text{ s} & \text{if } c.\text{online} = \text{false} \land (t - t_{\text{UI}}) < 20\text{ s} \\ 15\text{ s} & \text{otherwise (idle background backoff)} \end{cases}" />
            <p>
              Every ESI response is inspected for <code>X-ESI-Error-Limit-Remain</code>. If the
              remaining error budget drops below 20 (or HTTP <code>420</code> is observed), a
              30-second circuit breaker halts all polling across virtual threads.
            </p>
            <CodeBlock
              title="ESI Error-Limit Circuit Breaker"
              language="Java 21"
              code={CIRCUIT_BREAKER_SNIPPET}
            />
          </section>

          <section id="graph-mass" className="dev-section">
            <div className="dev-section__eyebrow">04 · Physics &amp; Wormhole Math</div>
            <h2>Graph Layout &amp; Wormhole Mass Math</h2>
            <p>
              Newly discovered systems are placed relative to the pilot&apos;s previous node{' '}
              <MathBlock tex="\mathbf{p}_{k-1} = (x_{k-1}, y_{k-1})" display={false} /> with a
              deterministic offset vector <MathBlock tex="\Delta\mathbf{p} = (340, 42)" display={false} />{' '}
              to minimize initial overlap before manual drag refinement. Connecting ropes integrate
              Verlet positions at 60fps with obstacle repulsion against node bounding boxes.
            </p>
            <p>
              For a wormhole of nominal total mass <MathBlock tex="M_0" display={false} /> with
              CCP&apos;s <MathBlock tex="\pm 10\%" display={false} /> spawn variance, the remaining
              mass interval <MathBlock tex="[M_{\min}, M_{\max}]" display={false} /> after observed
              state transitions follows:
            </p>
            <MathBlock tex="M_{\text{rem}} \in \begin{cases} [0.50\,M_0,\; 1.10\,M_0] & \text{Stable (Fresh)} \\ [0.10\,M_0,\; 0.50\,M_0) & \text{Destab (Reduced)} \\ (0,\; 0.10\,M_0) & \text{Critical (Verge of Collapse)} \end{cases}" />
          </section>
        </main>
      </div>

      <footer className="footer">
        SysMapper Engineering Reference · Selected architectural models &amp; formulas only.
      </footer>
    </>
  )
}

export default App
