import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  Search,
  Hotel,
  ChevronDown,
  Check,
  AlertCircle,
  Clock,
  Radio,
  Terminal,
  GitBranch,
  ShieldCheck,
  Layers,
  RefreshCcw,
  Square,
  XCircle,
  Copy,
  CheckCircle2,
  SlidersHorizontal,
  Info,
  WifiOff,
} from "lucide-react";
import {
  searchSchema,
  searchResponseSchema,
  type SearchInput,
  type Scenario,
  type SearchResponse,
  type SupplierReport,
} from "../../../packages/shared/contracts";
import { LAB_SCENARIOS } from "../../../packages/shared/scenarios";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
function dateOffset(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
const labels: Record<SupplierReport["status"], string> = {
  pending: "Waiting",
  running: "Fetching rates",
  success: "Completed",
  empty: "No inventory",
  failed: "Unavailable",
  timed_out: "Timed out",
  cancelled: "Cancelled",
};
const formatMs = (ms: number) =>
  ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(2) + " s";
const niceDate = (d: string) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
function Brand() {
  return (
    <a className="brand" href="#top" aria-label="StaySync home">
      <span className="mark">
        <Hotel size={22} strokeWidth={2.2} />
      </span>
      <span>
        Stay<span>Sync</span>
      </span>
    </a>
  );
}
function SupplierCard({
  report,
  active,
}: {
  report: SupplierReport;
  active: boolean;
}) {
  const best = report.hotels.length
    ? Math.min(...report.hotels.map((h) => h.price))
    : undefined;
  return (
    <article className={"supplier-card " + report.status}>
      <div className="supplier-top">
        <span className={"supplier-avatar supplier-" + report.supplier}>
          {report.supplier}
        </span>
        <div>
          <h4>Supplier {report.supplier}</h4>
          <p>Independent inventory</p>
        </div>
        <span className={"status " + report.status}>
          <i />
          {labels[report.status]}
        </span>
      </div>
      <div className="supplier-data">
        {best !== undefined ? (
          <>
            <strong>{money.format(best)}</strong>
            <small>lowest nightly rate</small>
          </>
        ) : (
          <>
            <strong>
              {report.status === "empty"
                ? "No rates"
                : active && report.status === "running"
                  ? "Searching…"
                  : "—"}
            </strong>
            <small>
              {report.status === "timed_out"
                ? "5s deadline reached"
                : report.status === "failed"
                  ? "Request unsuccessful"
                  : report.status === "cancelled"
                    ? "Request stopped"
                    : "No rate to display"}
            </small>
          </>
        )}
      </div>
      <div className="supplier-bottom">
        <span>
          <Clock size={13} />
          {report.durationMs === undefined
            ? "Duration —"
            : formatMs(report.durationMs)}
        </span>
        <span>
          {report.attempts === undefined
            ? "Attempts —"
            : report.attempts + " attempt" + (report.attempts === 1 ? "" : "s")}
        </span>
      </div>
    </article>
  );
}
const initialReports: SupplierReport[] = [
  { supplier: "A", status: "pending", hotels: [] },
  { supplier: "B", status: "pending", hotels: [] },
];
async function api<T>(
  path: string,
  options?: RequestInit,
  parse?: (value: unknown) => T,
): Promise<T> {
  const res = await fetch(path, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.message ?? "Search service unavailable.");
  return parse ? parse(body) : (body as T);
}
export default function App() {
  const [form, setForm] = useState<SearchInput>({
    city: "Goa",
    checkIn: dateOffset(1),
    checkOut: dateOffset(3),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [demo, setDemo] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [execution, setExecution] = useState<SearchResponse | null>(null);
  const [submitted, setSubmitted] = useState<SearchInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const [inspector, setInspector] = useState(false);
  const [lab, setLab] = useState(false);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<"overview" | "inspector">("overview");
  const [polling, setPolling] = useState(false);
  const [now, setNow] = useState(0);
  const started = useRef(0);
  const requestVersion = useRef(0);
  const mounted = useRef(true);
  const reduce = useReducedMotion();
  const resultsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    mounted.current = true;
    let ignore = false;
    const check = () =>
      api<{ status: string; demoMode: boolean }>("/api/health")
        .then((r) => {
          if (!ignore) {
            setConnected(r.status === "ok");
            setDemo(r.demoMode);
          }
        })
        .catch(() => {
          if (!ignore) setConnected(false);
        });
    void check();
    const interval = setInterval(check, 15000);
    return () => {
      ignore = true;
      mounted.current = false;
      clearInterval(interval);
    };
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setNow(Date.now() - started.current), 100);
    return () => clearInterval(t);
  }, [busy]);
  useEffect(() => {
    if (!polling || !execution?.workflowId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const id = execution.workflowId;
    const poll = async () => {
      try {
        const next = await api<SearchResponse>(
          "/api/search-hotels/" + id,
          undefined,
          searchResponseSchema.parse,
        );
        if (stopped) return;
        setExecution(next);
        setConnected(true);
        setError("");
        if (next.status !== "RUNNING") {
          setBusy(false);
          setPolling(false);
          setCancelling(false);
        } else timer = setTimeout(poll, 400);
      } catch (e) {
        if (stopped) return;
        setError(e instanceof Error ? e.message : "Connection lost.");
        setPolling(false);
        setBusy(false);
        setCancelling(false);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [polling, execution?.workflowId]);
  const update = (field: keyof SearchInput, value: string) => {
    setForm((p) => ({ ...p, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
  };
  const start = async (e?: FormEvent, override?: Scenario) => {
    e?.preventDefault();
    if (busy) return;
    const parsed = searchSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (next[String(i.path[0])] = i.message));
      setErrors(next);
      return;
    }
    setErrors({});
    setError("");
    setExecution(null);
    setSubmitted(parsed.data);
    setBusy(true);
    setCancelling(false);
    setPolling(false);
    setCopied(false);
    setNow(0);
    started.current = Date.now();
    const version = ++requestVersion.current;
    const selected = override ?? scenario;
    if (override) setScenario(override);
    if (window.innerWidth < 760)
      setTimeout(
        () =>
          resultsRef.current?.scrollIntoView({
            behavior: reduce ? "instant" : "smooth",
            block: "start",
          }),
        80,
      );
    try {
      const response = await api<SearchResponse>(
        "/api/search-hotels?async=true",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-demo-scenario": selected,
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify(parsed.data),
        },
        searchResponseSchema.parse,
      );
      if (!mounted.current || version !== requestVersion.current) return;
      setExecution(response);
      setPolling(true);
      setConnected(true);
    } catch (err) {
      if (version !== requestVersion.current) return;
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect to the search service.",
      );
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!execution?.workflowId || cancelling) return;
    setCancelling(true);
    try {
      await api("/api/search-hotels/" + execution.workflowId, {
        method: "DELETE",
      });
      setPolling(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not request cancellation.",
      );
      setCancelling(false);
    }
  };
  const reset = () => {
    document.getElementById("city")?.focus();
    document.getElementById("search")?.scrollIntoView({
      behavior: reduce ? "instant" : "smooth",
      block: "center",
    });
  };
  const active = busy && execution?.status === "RUNNING";
  const reports =
    execution?.result?.suppliers ??
    execution?.state?.suppliers ??
    initialReports;
  const result = execution?.result;
  const terminalError =
    execution?.status &&
    ["FAILED", "TIMED_OUT", "TERMINATED", "UNKNOWN"].includes(execution.status);
  const isCancelled = execution?.status === "CANCELLED";
  const resume = () => {
    setError("");
    setBusy(true);
    setPolling(true);
  };
  return (
    <div id="top" className="site-shell">
      <header className="nav">
        <div className="nav-inner">
          <Brand />
          <nav aria-label="Main navigation">
            <a href="#search">Compare rates</a>
            <a href="#workflow" onClick={() => setInspector(true)}>
              How it works
            </a>
            {demo && (
              <button
                className="nav-lab"
                onClick={() => {
                  setLab(true);
                  document
                    .getElementById("scenario-lab")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                <Terminal size={15} /> Scenario lab
              </button>
            )}
          </nav>
          <div className="nav-right">
            <span className="demo-tag">
              <i /> Mock inventory
            </span>
          </div>
        </div>
      </header>
      <main className="container">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="tiny-line" /> INTELLIGENT HOTEL SEARCH
            </div>
            <h1 id="hero-title">
              Find your stay.
              <br /> <em>Keep the best rate.</em>
            </h1>
            <p>
              Compare two independent hotel suppliers in one search. Built for
              reliable results, even when a supplier is slow or unavailable.
            </p>
            <div className="hero-trust">
              <span>
                <ShieldCheck size={17} /> Reliable by design
              </span>
              <span>
                <GitBranch size={17} /> Powered by Temporal
              </span>
            </div>
          </div>
          <div className="hero-image">
            <img
              src="/hotel-terrace.webp"
              alt="Sunlit boutique hotel terrace with limestone arches and a turquoise pool"
            />
            <div className="image-caption">
              <span>
                <MapPin size={14} /> Boutique stays
              </span>
              <small>Illustrative imagery</small>
            </div>
          </div>
        </section>
        <section
          id="search"
          className="search-section"
          aria-label="Find hotel rates"
        >
          <div className="search-heading">
            <div>
              <h2>Where are you headed?</h2>
              <p>Search mock rates for any destination.</p>
            </div>
            {connected !== null && (
              <span
                className={"connection " + (connected ? "online" : "offline")}
              >
                <i />
                {connected ? "Search service online" : "Search service offline"}
              </span>
            )}
          </div>
          <form onSubmit={start} noValidate className="search-form">
            <div className="field city-field">
              <label htmlFor="city">
                <MapPin size={15} /> Destination
              </label>
              <input
                id="city"
                value={form.city}
                onChange={(e) => update("city", e.target.value)}
                placeholder="e.g. Goa, Mumbai"
                maxLength={100}
                aria-invalid={!!errors.city}
                aria-describedby={errors.city ? "city-error" : undefined}
              />
              {errors.city && (
                <small id="city-error" className="field-error">
                  {errors.city}
                </small>
              )}
            </div>
            <div className="field">
              <label htmlFor="checkIn">
                <CalendarDays size={15} /> Check-in
              </label>
              <input
                type="date"
                id="checkIn"
                value={form.checkIn}
                onChange={(e) => update("checkIn", e.target.value)}
                aria-invalid={!!errors.checkIn}
                aria-describedby={errors.checkIn ? "checkIn-error" : undefined}
              />
              {errors.checkIn && (
                <small id="checkIn-error" className="field-error">
                  {errors.checkIn}
                </small>
              )}
            </div>
            <div className="field">
              <label htmlFor="checkOut">
                <CalendarDays size={15} /> Check-out
              </label>
              <input
                type="date"
                id="checkOut"
                value={form.checkOut}
                onChange={(e) => update("checkOut", e.target.value)}
                min={form.checkIn || undefined}
                aria-invalid={!!errors.checkOut}
                aria-describedby={
                  errors.checkOut ? "checkOut-error" : undefined
                }
              />
              {errors.checkOut && (
                <small id="checkOut-error" className="field-error">
                  {errors.checkOut}
                </small>
              )}
            </div>
            <button
              disabled={busy}
              className="primary search-button"
              type="submit"
            >
              {busy ? <span className="spinner" /> : <Search size={20} />}{" "}
              {busy ? "Searching…" : "Search hotels"}
              <ArrowRight className="search-arrow" size={18} />
            </button>
          </form>
          {scenario !== "normal" && demo && (
            <div className="active-scenario">
              <Terminal size={14} /> Demo scenario:{" "}
              {LAB_SCENARIOS.find((s) => s.id === scenario)?.label ?? scenario}
              <button disabled={busy} onClick={() => setScenario("normal")}>
                Reset to normal <XCircle size={14} />
              </button>
            </div>
          )}
        </section>
        <section className="results-section" ref={resultsRef} id="results">
          <div className="section-title">
            <div>
              <div className="eyebrow sub">
                <span className="tiny-line" /> RATE COMPARISON
              </div>
              <h2>Your search results</h2>
              <p>
                {submitted
                  ? submitted.city +
                    " · " +
                    niceDate(submitted.checkIn) +
                    " – " +
                    niceDate(submitted.checkOut)
                  : "The best valid rate across both suppliers, in one place."}
              </p>
            </div>
            <span className="currency">
              INR <span>·</span> per night
            </span>
          </div>
          <div className="results-grid">
            <div className="result-main" aria-live="polite" aria-busy={busy}>
              <AnimatePresence mode="wait" initial={false}>
                {busy ? (
                  <motion.div
                    key="loading"
                    className="result-card loading-card"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduce ? 0 : 0.2 }}
                  >
                    <div className="result-icon pulse">
                      <Radio size={29} />
                    </div>
                    <div className="result-kicker">WORKFLOW IN PROGRESS</div>
                    <h3>Finding your best rate</h3>
                    <p>
                      Both supplier requests are running independently. A slow
                      or failed supplier won’t block an available result.
                    </p>
                    <div className="loading-skeleton">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="loading-actions">
                      <span>
                        <Clock size={16} /> {formatMs(now)} elapsed
                      </span>
                      <button
                        className="secondary"
                        onClick={cancel}
                        disabled={!execution || cancelling}
                      >
                        <Square size={15} />
                        {cancelling ? "Cancelling…" : "Cancel search"}
                      </button>
                    </div>
                  </motion.div>
                ) : error ? (
                  <motion.div
                    key="error"
                    className="result-card state-card"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div className="result-icon error-icon">
                      <WifiOff size={27} />
                    </div>
                    <h3>Couldn’t reach the search service</h3>
                    <p role="alert">{error}</p>
                    <button
                      className="secondary"
                      onClick={
                        execution?.status === "RUNNING"
                          ? resume
                          : () => void start()
                      }
                    >
                      <RefreshCcw size={16} />
                      {execution?.status === "RUNNING"
                        ? "Resume status"
                        : "Try again"}
                    </button>
                  </motion.div>
                ) : result?.kind === "success" ? (
                  <motion.div
                    key="success"
                    className="result-card success-card"
                    initial={{ opacity: 0, y: reduce ? 0 : 5 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div className="success-top">
                      <span className="best-badge">
                        <CheckCircle2 size={14} /> Best available rate
                      </span>
                      <span className="duration">
                        <Clock size={14} /> {formatMs(result.durationMs)}
                      </span>
                    </div>
                    <div className="hotel-line">
                      <div className="hotel-symbol">
                        <Hotel size={31} />
                      </div>
                      <div>
                        <small>DEMO HOTEL</small>
                        <h3>{result.best.name}</h3>
                        <p>
                          <MapPin size={14} />
                          {submitted?.city} <span>·</span> Supplier{" "}
                          {result.best.supplier}
                        </p>
                      </div>
                    </div>
                    <div className="rate-line">
                      <div>
                        <small>Lowest nightly rate</small>
                        <strong>
                          {money.format(result.best.price)}
                          <span> / night</span>
                        </strong>
                      </div>
                      <div className="winning-supplier">
                        <span
                          className={
                            "supplier-avatar supplier-" + result.best.supplier
                          }
                        >
                          {result.best.supplier}
                        </span>
                        Supplier {result.best.supplier}
                      </div>
                    </div>
                    {result.partial && (
                      <div className="notice">
                        <AlertCircle size={17} /> Partial result: one supplier
                        was unavailable. Showing the best valid rate received.
                      </div>
                    )}
                    <button className="text-button" onClick={reset}>
                      Search again <ArrowRight size={16} />
                    </button>
                  </motion.div>
                ) : result?.kind === "empty" ||
                  result?.kind === "unavailable" ||
                  isCancelled ||
                  terminalError ? (
                  <motion.div
                    key="terminal"
                    className="result-card state-card"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div
                      className={
                        "result-icon " +
                        (result?.kind === "empty" || isCancelled
                          ? ""
                          : "error-icon")
                      }
                    >
                      {result?.kind === "empty" ? (
                        <Search size={29} />
                      ) : isCancelled ? (
                        <Square size={28} />
                      ) : (
                        <AlertCircle size={28} />
                      )}
                    </div>
                    <div className="result-kicker">
                      {isCancelled
                        ? "WORKFLOW CANCELLED"
                        : result?.kind === "empty"
                          ? "EMPTY INVENTORY"
                          : "SEARCH UNAVAILABLE"}
                    </div>
                    <h3>
                      {isCancelled
                        ? "Search cancelled"
                        : result?.kind === "empty"
                          ? "No hotels found"
                          : "No available rates"}
                    </h3>
                    <p>
                      {isCancelled
                        ? "Your active search was stopped. You can start a new search whenever you’re ready."
                        : (result?.message ??
                          execution?.message ??
                          "The search did not complete. Please try again.")}
                    </p>
                    <button className="secondary" onClick={() => void start()}>
                      <RefreshCcw size={16} />{" "}
                      {isCancelled ? "Start again" : "Try again"}
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="idle"
                    className="result-card idle-card"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div className="idle-visual">
                      <span className="idle-orbit orbit-one" />
                      <span className="idle-orbit orbit-two" />
                      <div className="result-icon">
                        <Search size={30} />
                      </div>
                    </div>
                    <h3>Ready when you are.</h3>
                    <p>
                      Enter a city and your travel dates to compare rates.
                      <br className="desktop-break" /> Your best available offer
                      will appear here.
                    </p>
                    <div className="idle-note">
                      <Info size={14} /> All hotel prices are simulated for this
                      demo.
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <aside className="supplier-panel" aria-label="Supplier comparison">
              <div className="supplier-heading">
                <div>
                  <h3>Supplier comparison</h3>
                  <p>Independent search activity</p>
                </div>
                <span className="supplier-count">
                  <Layers size={15} /> 2 suppliers
                </span>
              </div>
              <div className="suppliers">
                {reports.map((r) => (
                  <SupplierCard key={r.supplier} report={r} active={active} />
                ))}
              </div>
            </aside>
          </div>
        </section>
        <section id="workflow" className="workflow-panel">
          <button
            className="panel-header"
            aria-expanded={inspector}
            aria-controls="workflow-body"
            onClick={() => {
              setInspector(!inspector);
              setView("overview");
            }}
          >
            <span className="panel-icon">
              <GitBranch size={21} />
            </span>
            <span className="panel-text">
              <strong>Workflow inspector</strong>
              <small>
                Inspect real Temporal execution and supplier activity.
              </small>
            </span>
            <span className="panel-pill">
              {execution?.status ?? "No active execution"}
            </span>
            <ChevronDown
              className={inspector ? "chevron open" : "chevron"}
              size={20}
            />
          </button>
          {inspector && (
            <div id="workflow-body" className="panel-body">
              <div className="tabs">
                <button
                  className={view === "overview" ? "selected" : ""}
                  onClick={() => setView("overview")}
                >
                  Overview
                </button>
                <button
                  className={view === "inspector" ? "selected" : ""}
                  onClick={() => setView("inspector")}
                >
                  Execution details
                </button>
              </div>
              {view === "overview" ? (
                <div className="flow-map">
                  <div className="flow-node">
                    <span className="node-icon">
                      <Search size={18} />
                    </span>
                    <strong>Search request</strong>
                    <small>Validated input</small>
                  </div>
                  <span className="flow-arrow">→</span>
                  <div className="flow-node">
                    <span className="node-icon">
                      <GitBranch size={18} />
                    </span>
                    <strong>Temporal workflow</strong>
                    <small>{execution?.status ?? "Awaiting search"}</small>
                  </div>
                  <span className="flow-arrow">→</span>
                  <div className="flow-branches">
                    {reports.map((r) => (
                      <div className="flow-node mini" key={r.supplier}>
                        <span className={"status " + r.status}>
                          <i />
                          {r.supplier}
                        </span>
                        <strong>Supplier {r.supplier}</strong>
                        <small>{labels[r.status]}</small>
                      </div>
                    ))}
                  </div>
                  <span className="flow-arrow">→</span>
                  <div className="flow-node">
                    <span className="node-icon">
                      <Check size={18} />
                    </span>
                    <strong>Best valid rate</strong>
                    <small>
                      {result?.kind === "success"
                        ? "Supplier " + result.best.supplier
                        : (result?.kind ?? "Awaiting result")}
                    </small>
                  </div>
                </div>
              ) : (
                <div className="execution-details">
                  <div>
                    <span>Workflow ID</span>
                    <code>
                      {execution?.workflowId ?? "No active execution"}
                    </code>
                    {execution && (
                      <button
                        className="icon-button"
                        aria-label="Copy workflow ID"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(execution.workflowId)
                            .then(() => setCopied(true))
                            .catch(() => setCopied(false));
                        }}
                      >
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                      </button>
                    )}
                  </div>
                  <div>
                    <span>Execution status</span>
                    <strong>{execution?.status ?? "—"}</strong>
                  </div>
                  <div>
                    <span>Supplier deadline</span>
                    <strong>5 seconds</strong>
                  </div>
                  <div>
                    <span>Retry limit</span>
                    <strong>3 attempts</strong>
                  </div>
                  <div>
                    <span>Final decision</span>
                    <strong>
                      {result?.kind === "success"
                        ? "Supplier " +
                          result.best.supplier +
                          " · " +
                          money.format(result.best.price)
                        : isCancelled
                          ? "Cancelled"
                          : (result?.message ?? "—")}
                    </strong>
                  </div>
                </div>
              )}
              <p className="panel-foot">
                <Info size={15} /> Status is sourced from Temporal queries and
                execution results. Attempt counts are shown on successful
                responses; detailed event history is available in the local
                Temporal UI (port 8233).
              </p>
            </div>
          )}
        </section>
        {demo && (
          <section id="scenario-lab" className="workflow-panel lab-panel">
            <button
              className="panel-header"
              aria-expanded={lab}
              aria-controls="lab-body"
              onClick={() => setLab(!lab)}
            >
              <span className="panel-icon lab-icon">
                <SlidersHorizontal size={21} />
              </span>
              <span className="panel-text">
                <strong>Developer scenario lab</strong>
                <small>Reproduce all ten assessment scenarios on demand.</small>
              </span>
              <span className="panel-pill">DEMO MODE</span>
              <ChevronDown
                className={lab ? "chevron open" : "chevron"}
                size={20}
              />
            </button>
            {lab && (
              <div id="lab-body" className="panel-body">
                <p className="lab-intro">
                  Choose a scenario, then run a real hotel search using the
                  current form details. For cancellation, press Cancel search
                  before the request finishes.
                </p>
                <div className="lab-grid">
                  {LAB_SCENARIOS.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      className={
                        "lab-card " + (scenario === s.id ? "selected" : "")
                      }
                      disabled={busy}
                      onClick={() => void start(undefined, s.id)}
                    >
                      <span>
                        {s.id}
                        <ArrowUpRight size={14} />
                      </span>
                      <strong>{s.label}</strong>
                      <small>{s.expectation}</small>
                    </button>
                  ))}
                </div>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => setScenario("normal")}
                >
                  Reset scenario <RefreshCcw size={15} />
                </button>
              </div>
            )}
          </section>
        )}
        <footer>
          <Brand />
          <span>Hotel rates are simulated · No booking or live inventory.</span>
          <span>Built with React, TypeScript &amp; Temporal.</span>
        </footer>
      </main>
    </div>
  );
}
