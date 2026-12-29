# Technical interview preparation

## 90-second walkthrough

StaySync accepts a validated city and ISO date range. Express starts a uniquely identified real Temporal workflow. The workflow schedules two HTTP activities concurrently; each has its own cancellation scope with a five-second durable timer. Temporal handles retries and durable execution, while the activity handles network I/O and propagates the SDK cancellation signal through fetch. The comparator only consumes valid settled inventory, uses price then supplier A then hotel ID as tie breakers, and returns a typed domain decision. The frontend starts asynchronously and polls actual query/status, can request true workflow cancellation, and shows the result or an honest recovery state.

## What to demonstrate

1. Run normal search; open the inspector and show actual workflow ID and rates.
2. Run S09 (two transient A failures); show A has three attempts and still wins.
3. Run S08; show B wins and A is timed out; inspect cancellation requested/cancelled events in Temporal UI.
4. Run S10, wait for fetching rates, cancel; verify CANCELLED rather than successful result.
5. Run S05 and S07 to explain why unavailable is not the same as empty.

## Common reviewer questions

**Why Temporal and not Promise.all?** Ordinary promises cannot survive process failure or provide durable timers, history, retries, and cancellation. Promise.allSettled here only joins two Temporal activities; it does not implement orchestration itself.

**Why not Promise.race?** Racing promises does not cancel the losing activity. We explicitly cancel its Temporal scope, configure WAIT_CANCELLATION_COMPLETED, heartbeat, and use the cancellation signal for fetch. The tests assert cancellation events and HTTP disconnect.

**Why not rely only on start-to-close timeout?** That bounds an attempt but retries could extend total elapsed time. The workflow timer covers schedule/queue/retries. The start/schedule-to-close settings are fallback failure bounds.

**Why do domain failures sometimes complete the workflow?** The workflow successfully executed the orchestration and produced an unavailable/empty decision; an HTTP 502 represents unavailable inventory. User cancellation or infrastructure failure is a distinct execution state.

**How is determinism preserved?** Workflow code only uses replay-safe Temporal APIs, deterministic Date.now, and pure comparison. UUID generation, fetch, HTTP timers and validation live outside workflow code.

**Why no database?** The assessment only needs execution state. Temporal already stores workflow history and results; adding a database would duplicate state. For production, add access ownership and retention policies.

**How do test scenarios avoid race conditions?** The scenario is carried with the workflow input and attempt number belongs to that activity. Mock suppliers do not mutate global attempt counters. Tests use isolated real servers and unique queues/IDs.

**What isn't production-ready?** Inventory is mock; the dev server is not production Temporal, requests lack user authentication, supplier data uses a single currency, and detailed failed-attempt counts are available in Temporal history instead of inline. The architecture is a clean local assessment, not a deployed booking engine.
