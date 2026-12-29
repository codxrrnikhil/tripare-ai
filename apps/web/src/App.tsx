import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Code2,
  FlaskConical,
  Globe2,
  Info,
  Layers3,
  LoaderCircle,
  MapPin,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Waypoints,
  X,
  Zap,
} from "lucide-react";
import { normalSimulation, searchDatesSchema } from "@staysync/contracts";
import type {
  SearchFields,
  Simulation,
  SimulationRule,
  Supplier,
  SupplierState,
  WorkflowProgress,
} from "@staysync/contracts";
import { scenarios } from "./scenarios";
import { useSearch } from "./useSearch";

const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
const future = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};
const initialFields: SearchFields = {
  city: "Goa",
  checkIn: future(14),
  checkOut: future(17),
};
const labels: Record<SupplierState, string> = {
  pending: "Waiting",
  running: "In progress",
  success: "Available",
  empty: "No inventory",
  failed: "Unavailable",
  timed_out: "Timed out",
  cancelled: "Cancelled",
};
type SearchController = ReturnType<typeof useSearch>;

function Logo() {
  return (
    <div className="logo">
      <span className="logo-mark">
        <Waypoints size={23} />
      </span>
      <span>
        stay<span className="logo-accent">sync.</span>
      </span>
    </div>
  );
}
function StateIcon({ state }: { state: SupplierState }) {
  if (state === "running") return <LoaderCircle className="spin" size={17} />;
  if (state === "success") return <CheckCircle2 size={17} />;
  if (state === "timed_out") return <Clock3 size={17} />;
  if (state === "failed" || state === "cancelled")
    return <CircleAlert size={17} />;
  if (state === "empty") return <BedDouble size={17} />;
  return <span className="state-dot" />;
}
function Inspector({
  progress,
  id,
  busy,
}: {
  progress: WorkflowProgress | null;
  id: string;
  busy: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const states = progress?.suppliers ?? {
    A: { state: "pending" as const },
    B: { state: "pending" as const },
  };
  const elapsed =
    progress?.finishedAt !== undefined
      ? ((progress.finishedAt - progress.startedAt) / 1000).toFixed(2)
      : null;
  return (
    <section className="inspector" aria-label="Live workflow">
      <header className="panel-head">
        <div className="panel-icon">
          <Activity size={19} />
        </div>
        <div>
          <h2>Behind the search</h2>
          <p>Real Temporal execution</p>
        </div>
        <span className={"live-pill " + (busy ? "active" : "")}>
          {busy && <span />}
          {busy ? "LIVE" : progress ? "RECORDED" : "IDLE"}
        </span>
      </header>
      <div className="flow">
        <div className="flow-root">
          <Waypoints size={16} /> Temporal workflow{" "}
          <span>{progress?.status ?? "ready"}</span>
        </div>
        <div className="branch-lines">
          <i />
          <i />
        </div>
        <div className="supplier-grid">
          {(["A", "B"] as const).map((s) => {
            const info = states[s];
            const detailed = progress?.suppliers[s];
            return (
              <div key={s} className={"supplier-node " + info.state}>
                <div className="supplier-top">
                  <span className="supplier-letter">{s}</span>
                  <StateIcon state={info.state} />
                </div>
                <strong>Supplier {s}</strong>
                <small>{labels[info.state]}</small>
                {detailed?.attempts !== undefined && (
                  <span className="node-detail">
                    {detailed.state === "running"
                      ? `Temporal attempt ${detailed.attempts}`
                      : `Attempt ${detailed.attempts} · ${detailed.hotels ?? 0} offers`}
                  </span>
                )}
                {detailed?.message && (
                  <span className="node-detail">{detailed.message}</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="merge-lines">
          <i />
          <i />
        </div>
        <div className="flow-root finish">
          <Zap size={16} />
          {progress?.status === "cancelled"
            ? "Cancelled"
            : progress?.status === "failed"
              ? "No usable rate"
              : progress?.status === "completed"
                ? "Comparison complete"
                : "Rate comparison"}
        </div>
      </div>
      <button
        className="timeline-toggle"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
      >
        <span>
          <Clock3 size={15} /> Execution timeline
        </span>
        <ChevronDown size={16} className={expanded ? "rotated" : ""} />
      </button>
      {expanded && (
        <div className="timeline">
          {progress?.events.length ? (
            progress.events.map((event, i) => (
              <div className="event" key={i}>
                <span className={"event-dot " + event.type} />
                <div>
                  <p>{event.message}</p>
                  <small>
                    +
                    {((event.timestamp - progress.startedAt) / 1000).toFixed(2)}
                    s
                  </small>
                </div>
              </div>
            ))
          ) : (
            <p className="muted">Run a search to see actual workflow events.</p>
          )}
        </div>
      )}
      {id && (
        <div className="trace">
          <div>
            <span>EXECUTION ID</span>
            <code title={id}>{id}</code>
          </div>
          {elapsed && (
            <div>
              <span>ELAPSED</span>
              <strong>{elapsed}s</strong>
            </div>
          )}
        </div>
      )}
      <p className="panel-note">
        <Info size={13} /> Supplier deadline: 5s. Activity cancellation
        acknowledgement may add brief cleanup time.
      </p>
    </section>
  );
}
function Results({
  search,
  fields,
  retry,
}: {
  search: SearchController;
  fields: SearchFields;
  retry: () => void;
}) {
  const result = search.result;
  if (search.busy)
    return (
      <section className="waiting state-card" aria-live="polite">
        <span className="waiting-icon">
          <LoaderCircle className="spin" size={26} />
        </span>
        <h2>
          {search.status === "cancelling"
            ? "Stopping your search…"
            : "Finding your best stay"}
        </h2>
        <p>
          {search.status === "cancelling"
            ? "Waiting for Temporal to acknowledge cancellation."
            : "Both suppliers are being checked in parallel."}
        </p>
        <div className="skeleton">
          <i />
          <i />
          <i />
        </div>
        <button
          className="secondary"
          disabled={!search.progress || search.status === "cancelling"}
          onClick={() => void search.cancel()}
        >
          <X size={16} /> Cancel search
        </button>
        {search.cancelError && <p role="alert">{search.cancelError}</p>}
      </section>
    );
  if (search.status === "error")
    return (
      <section className="state-card" role="alert">
        <span className="waiting-icon danger">
          <CircleAlert size={27} />
        </span>
        <h2>Rates currently unavailable</h2>
        <p>{search.error}</p>
        <button className="secondary" onClick={retry}>
          <RefreshCw size={16} /> Try again
        </button>
      </section>
    );
  if (search.status === "empty")
    return (
      <section className="state-card" role="status">
        <span className="waiting-icon">
          <BedDouble size={27} />
        </span>
        <h2>No hotels found</h2>
        <p>Both suppliers reported no available inventory for these dates.</p>
        <button className="secondary" onClick={retry}>
          Search again <ArrowRight size={16} />
        </button>
      </section>
    );
  if (search.status === "cancelled")
    return (
      <section className="state-card" role="status">
        <span className="waiting-icon">
          <ShieldCheck size={27} />
        </span>
        <h2>Search cancelled</h2>
        <p>
          Temporal confirmed the workflow stopped. You can start a new search at
          any time.
        </p>
        <button className="secondary" onClick={retry}>
          Start again <ArrowRight size={16} />
        </button>
      </section>
    );
  if (result?.status === "success") {
    const nights = Math.round(
      (Date.parse(fields.checkOut) - Date.parse(fields.checkIn)) / 86400000,
    );
    return (
      <section className="results-card" aria-live="polite">
        <div className="result-heading">
          <div>
            <div className="eyebrow green">
              <CheckCircle2 size={14} /> BEST AVAILABLE RATE
            </div>
            <h2>{result.best.name}</h2>
            <p>
              Fictional hotel · {fields.city} · {nights} nights
            </p>
          </div>
          <div className="price">
            <strong>{money(result.best.price)}</strong>
            <span>/ night</span>
          </div>
        </div>
        <div className="result-details">
          <div>
            <span className="supplier-letter">{result.best.supplier}</span>
            <span>
              <strong>Supplier {result.best.supplier}</strong>
              <small>Lowest verified mock rate</small>
            </span>
          </div>
          <div>
            <CalendarDays size={18} />
            <span>
              <strong>{money(result.best.price * nights)}</strong>
              <small>Illustrative stay total</small>
            </span>
          </div>
        </div>
        {result.savings && (
          <div className="savings">
            <Zap size={19} />
            <div>
              <strong>
                Save {money(result.savings.amount)} per night (
                {result.savings.percent}%)
              </strong>
              <p>
                Compared with Supplier {result.savings.against.supplier} for the
                same hotel.
              </p>
            </div>
          </div>
        )}
        {result.outcomes.some((o) => o.state !== "success") && (
          <div className="partial">
            <Info size={16} /> Best available result from responding suppliers.
            Coverage may be incomplete.
          </div>
        )}
        <div className="offers-heading">
          <h3>Rate comparison</h3>
          <span>{result.offers.length} valid offers</span>
        </div>
        <div className="offer-list">
          {result.offers.map((offer, i) => (
            <div
              key={offer.supplier + offer.hotelId}
              className={i === 0 ? "winning-offer" : ""}
            >
              <span>
                <Building2 size={17} />
                <span>
                  <strong>{offer.name}</strong>
                  <small>
                    Supplier {offer.supplier}
                    {i === 0 ? " · Best rate" : ""}
                  </small>
                </span>
              </span>
              <strong>{money(offer.price)}</strong>
            </div>
          ))}
        </div>
        <p className="small-print">
          All rates are fictional INR nightly rates. No booking or real
          availability is implied.
        </p>
      </section>
    );
  }
  return (
    <section className="state-card empty-initial">
      <div className="waiting-icon">
        <Layers3 size={26} />
      </div>
      <h2>Two suppliers. One better rate.</h2>
      <p>
        Find the lowest available offer across independent suppliers. Results
        and real workflow events will appear here.
      </p>
      <div className="mini-benefits">
        <span>
          <Check size={15} /> Parallel search
        </span>
        <span>
          <Check size={15} /> Resilient fallback
        </span>
      </div>
    </section>
  );
}
function ScenarioControls({
  simulation,
  onChange,
  disabled,
}: {
  simulation: Simulation;
  onChange: (value: Simulation) => void;
  disabled: boolean;
}) {
  const update = (supplier: Supplier, patch: Partial<SimulationRule>) =>
    onChange({
      ...simulation,
      [supplier]: { ...simulation[supplier], ...patch },
    });
  return (
    <div className="rule-grid">
      {(["A", "B"] as const).map((s) => (
        <div className="rule-card" key={s}>
          <h3>
            <span className="supplier-letter">{s}</span> Supplier {s}
          </h3>
          <label>
            Behavior
            <select
              disabled={disabled}
              value={simulation[s].behavior}
              onChange={(e) =>
                update(s, {
                  behavior: e.target.value as SimulationRule["behavior"],
                })
              }
            >
              <option value="normal">Normal response</option>
              <option value="delay">Delayed response</option>
              <option value="timeout">Timeout (&gt;5s)</option>
              <option value="empty">Empty inventory</option>
              <option value="error">Server error</option>
              <option value="retry">Fail twice, then recover</option>
            </select>
          </label>
          <label>
            Rate profile
            <select
              disabled={disabled}
              value={simulation[s].profile}
              onChange={(e) =>
                update(s, {
                  profile: e.target.value as SimulationRule["profile"],
                })
              }
            >
              <option value="default">Default rates</option>
              <option value="low">Lower rates</option>
              <option value="high">Higher rates</option>
              <option value="equal">Equal rates</option>
            </select>
          </label>
          <label>
            Delay <span>{simulation[s].delayMs} ms</span>
            <input
              disabled={disabled}
              aria-label={"Supplier " + s + " delay"}
              type="range"
              min="0"
              max="7500"
              step="50"
              value={simulation[s].delayMs}
              onChange={(e) => update(s, { delayMs: Number(e.target.value) })}
            />
          </label>
        </div>
      ))}
    </div>
  );
}
function App() {
  const [page, setPage] = useState<"search" | "lab">("search");
  const [dark, setDark] = useState(false);
  const [fields, setFields] = useState<SearchFields>(initialFields);
  const [submitted, setSubmitted] = useState<SearchFields>(initialFields);
  const [validation, setValidation] = useState("");
  const [demo, setDemo] = useState(false);
  const [selected, setSelected] = useState<number | null>(1);
  const [simulation, setSimulation] = useState<Simulation>(
    scenarios[0]?.simulation ?? normalSimulation,
  );
  const [runScenario, setRunScenario] = useState<number | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const search = useSearch();
  useEffect(() => {
    let active = true;
    fetch("/api/config")
      .then((r) => r.json())
      .then((v) => {
        if (active) setDemo(v.demoEnabled === true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (search.busy) return;
    const checked = searchDatesSchema.safeParse(fields);
    if (!checked.success) {
      setValidation(checked.error.issues[0]?.message ?? "Check your dates.");
      return;
    }
    setValidation("");
    setSubmitted(checked.data);
    setRunScenario(page === "lab" ? selected : null);
    void search.run(checked.data, page === "lab" ? simulation : undefined);
    if (page === "search")
      requestAnimationFrame(() =>
        resultRef.current?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "instant"
            : "smooth",
          block: "start",
        }),
      );
  }
  function changePage(next: "search" | "lab") {
    if (search.busy) return;
    setPage(next);
    search.reset();
    setRunScenario(null);
  }
  const preset = scenarios.find((s) => s.id === selected);
  const observed = scenarios.find((s) => s.id === runScenario);
  const terminal = !search.busy && search.status !== "idle";
  return (
    <div className="app">
      <header className="topbar">
        <div className="nav-inner">
          <button
            className="brand-button"
            aria-label="StaySync home"
            disabled={search.busy}
            onClick={() => changePage("search")}
          >
            <Logo />
          </button>
          <nav aria-label="Main navigation">
            <button
              disabled={search.busy}
              className={page === "search" ? "current" : ""}
              onClick={() => changePage("search")}
            >
              <Search size={16} /> Explore
            </button>
            <button
              disabled={search.busy || !demo}
              className={page === "lab" ? "current" : ""}
              onClick={() => changePage("lab")}
            >
              <FlaskConical size={16} /> Chaos Lab
            </button>
          </nav>
          <div className="nav-right">
            <span className="demo-label">
              <span className="dot" /> {demo ? "Live demo" : "Mock inventory"}
            </span>
            <button
              className="icon-button"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
          </div>
        </div>
      </header>
      <main className="main">
        {page === "search" ? (
          <>
            <section className="hero">
              <div className="hero-image" />
              <div className="hero-overlay" />
              <div className="hero-content">
                <div className="hero-kicker">
                  <Globe2 size={15} /> THE SMARTER WAY TO STAY
                </div>
                <h1>
                  Find your stay.
                  <br />
                  <em>Skip the guesswork.</em>
                </h1>
                <p>
                  Compare independent hotel suppliers in real time.
                  <br className="desktop-break" /> One reliable search, even
                  when things go wrong.
                </p>
                <div className="hero-bottom">
                  <span>
                    <ShieldCheck size={17} /> Fault-tolerant by design
                  </span>
                  <span>
                    <Zap size={17} /> Intelligent rate matching
                  </span>
                </div>
              </div>
              <div className="hero-credit">
                Illustrative travel photo · Hash Milhan / CC BY 2.0
              </div>
            </section>
            <form className="search-form" onSubmit={submit} noValidate>
              <label>
                <MapPin size={17} />
                <span>
                  DESTINATION
                  <input
                    aria-label="City"
                    placeholder="Where to?"
                    value={fields.city}
                    onChange={(e) =>
                      setFields({ ...fields, city: e.target.value })
                    }
                    disabled={search.busy}
                  />
                </span>
              </label>
              <label>
                <CalendarDays size={17} />
                <span>
                  CHECK-IN
                  <input
                    aria-label="Check-in date"
                    type="date"
                    value={fields.checkIn}
                    onChange={(e) =>
                      setFields({ ...fields, checkIn: e.target.value })
                    }
                    disabled={search.busy}
                  />
                </span>
              </label>
              <label>
                <CalendarDays size={17} />
                <span>
                  CHECK-OUT
                  <input
                    aria-label="Check-out date"
                    type="date"
                    value={fields.checkOut}
                    onChange={(e) =>
                      setFields({ ...fields, checkOut: e.target.value })
                    }
                    disabled={search.busy}
                  />
                </span>
              </label>
              <button type="submit" className="primary" disabled={search.busy}>
                {search.busy ? (
                  <LoaderCircle className="spin" size={19} />
                ) : (
                  <Search size={19} />
                )}{" "}
                Find best rate <ArrowRight size={18} />
              </button>
            </form>
            {validation && (
              <p role="alert" className="validation">
                {validation}
              </p>
            )}
            <div className="section-heading" ref={resultRef}>
              <div>
                <span className="eyebrow muted">
                  <ArrowDown size={14} /> SEARCH RESULTS
                </span>
                <h2>
                  {search.status === "idle"
                    ? "Your journey starts here"
                    : "Your comparison"}
                </h2>
              </div>
              {demo && (
                <button
                  className="text-button"
                  disabled={search.busy}
                  onClick={() => changePage("lab")}
                >
                  Explore Chaos Lab <ArrowUpRight size={16} />
                </button>
              )}
            </div>
            <div className="workspace-grid">
              <Results
                search={search}
                fields={submitted}
                retry={() => submit()}
              />
              <Inspector
                progress={search.progress}
                id={search.id}
                busy={search.busy}
              />
            </div>
            <section className="feature-strip">
              <div>
                <Waypoints size={24} />
                <span>
                  <strong>Parallel orchestration</strong>
                  <small>Two independent suppliers</small>
                </span>
              </div>
              <div>
                <ShieldCheck size={24} />
                <span>
                  <strong>Failure-resilient</strong>
                  <small>Retries and bounded deadlines</small>
                </span>
              </div>
              <div>
                <Activity size={24} />
                <span>
                  <strong>Transparent execution</strong>
                  <small>Live Temporal workflow state</small>
                </span>
              </div>
            </section>
          </>
        ) : (
          <>
            <section className="lab-hero">
              <div className="lab-title">
                <div className="eyebrow">
                  <FlaskConical size={15} /> ENGINEERING SANDBOX
                </div>
                <h1>
                  Chaos <em>Lab.</em>
                </h1>
                <p>Break the suppliers. Watch the workflow recover.</p>
              </div>
              <div className="lab-art">
                <span>
                  <Waypoints size={32} />
                </span>
                <i />
                <span>
                  <Zap size={24} />
                </span>
                <span>
                  <ShieldCheck size={24} />
                </span>
              </div>
            </section>
            <div className="lab-layout">
              <section className="preset-panel">
                <header>
                  <h2>Scenario presets</h2>
                  <p>All ten assessment scenarios</p>
                </header>
                {scenarios.map((s) => (
                  <button
                    key={s.id}
                    disabled={search.busy}
                    className={
                      "preset " + (selected === s.id ? "selected" : "")
                    }
                    onClick={() => {
                      setSelected(s.id);
                      setSimulation(s.simulation);
                      search.reset();
                      setRunScenario(null);
                    }}
                  >
                    <span className="preset-number">
                      {String(s.id).padStart(2, "0")}
                    </span>
                    <span>{s.name}</span>
                    <ArrowRight size={15} />
                  </button>
                ))}
              </section>
              <div className="lab-body">
                <section className="config-card">
                  <div className="config-title">
                    <div>
                      <span className="eyebrow green">
                        REQUEST-SCOPED SIMULATION
                      </span>
                      <h2>{preset?.name ?? "Custom scenario"}</h2>
                      <p>
                        {preset?.description ??
                          "Configure independent supplier behaviors."}
                      </p>
                    </div>
                    <button
                      className="secondary compact"
                      disabled={search.busy}
                      onClick={() => {
                        setSelected(1);
                        setSimulation(
                          scenarios[0]?.simulation ?? normalSimulation,
                        );
                        search.reset();
                        setRunScenario(null);
                      }}
                    >
                      <RefreshCw size={15} /> Reset
                    </button>
                  </div>
                  <ScenarioControls
                    simulation={simulation}
                    disabled={search.busy}
                    onChange={(s) => {
                      setSimulation(s);
                      setSelected(null);
                    }}
                  />
                  <div className="lab-fields">
                    <label>
                      City
                      <input
                        aria-label="City"
                        value={fields.city}
                        disabled={search.busy}
                        onChange={(e) =>
                          setFields({ ...fields, city: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Check-in date
                      <input
                        aria-label="Check-in date"
                        type="date"
                        disabled={search.busy}
                        value={fields.checkIn}
                        onChange={(e) =>
                          setFields({ ...fields, checkIn: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Check-out date
                      <input
                        aria-label="Check-out date"
                        type="date"
                        disabled={search.busy}
                        value={fields.checkOut}
                        onChange={(e) =>
                          setFields({ ...fields, checkOut: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div className="expected">
                    <div>
                      <span>EXPECTED OUTCOME</span>
                      <strong>
                        {preset?.expected ?? "Custom — inspect actual result"}
                      </strong>
                    </div>
                    <button
                      className="primary"
                      disabled={search.busy}
                      onClick={() => submit()}
                    >
                      <Zap size={17} /> Run scenario
                    </button>
                  </div>
                  {validation && (
                    <p className="validation" role="alert">
                      {validation}
                    </p>
                  )}
                </section>
                {terminal && observed && (
                  <div
                    className={
                      "assertion " +
                      (observed.matches(search.result, search.status)
                        ? "pass"
                        : "mismatch")
                    }
                    role="status"
                  >
                    <span>
                      {observed.matches(search.result, search.status) ? (
                        <CheckCircle2 size={20} />
                      ) : (
                        <CircleAlert size={20} />
                      )}
                    </span>
                    <div>
                      <strong>
                        {observed.matches(search.result, search.status)
                          ? "Observed outcome matched"
                          : "Observed outcome did not match"}
                      </strong>
                      <p>
                        Interactive demonstration only — automated tests are
                        separate.
                      </p>
                    </div>
                  </div>
                )}
                <div className="lab-result-grid">
                  <Results
                    search={search}
                    fields={submitted}
                    retry={() => submit()}
                  />
                  <Inspector
                    progress={search.progress}
                    id={search.id}
                    busy={search.busy}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </main>
      <footer className="footer">
        <Logo />
        <span>Hotel rate comparison assessment · fictional inventory</span>
        <div>
          <Code2 size={15} /> TypeScript <span>·</span> Temporal
        </div>
      </footer>
    </div>
  );
}
export default App;
