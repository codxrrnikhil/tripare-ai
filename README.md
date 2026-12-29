# StaySync

## Intelligent Hotel Rate Comparator

A full-stack TypeScript hotel-rate comparison demo with real Temporal orchestration. Search any city, compare two independent mock hotel suppliers in parallel, and get the cheapest valid offer even if one supplier fails or responds too slowly.

**This is a hiring assessment demo.** All hotel records and prices are mock data, not live availability. No booking or payment is offered.

![StaySync desktop: real successful workflow and execution inspector](docs/screenshots/desktop-result.png)

### Key capabilities

- Responsive React search form with validated city and dates, loading/cancellation/error states, and measured results.
- Two HTTP mock suppliers with deterministic fixtures and a separate developer scenario lab.
- Durable Temporal workflow: parallel activities, bounded retries, cancellation scopes, a five-second supplier deadline, and deterministic tie-breaking.
- Actual status via workflow queries and completion state; no fabricated progress or retry metrics.
- Synchronous REST endpoint for the assignment and optional asynchronous start/status/cancel endpoints for the UI.
- Unit, real Temporal workflow, API integration, and Playwright end-to-end tests.

## Start locally

**Prerequisites:** Node.js 22.17+ (Node 24 also supported), npm, Git; Docker Desktop/Compose **or** Temporal CLI. The official SDK local-server option below can also bootstrap a real Temporal development server without Docker. Network access is required for dependencies and the first Temporal test-server/browser download.

```bash
npm ci
```

### Option A: Docker Compose

```bash
npm run infra:up
# wait for the temporal container to be healthy: docker compose ps
npm run dev
```

### Option B: no Docker

In terminal 1:

```bash
npm run infra:local
```

This uses the official Temporal testing SDK's local server (the native Temporal CLI development server, not a fake workflow runner). Keep that terminal running. Alternatively, install the official Temporal CLI and run `temporal server start-dev`.

In terminal 2:

```bash
npm run dev
```

| Service                | URL / address         |
| ---------------------- | --------------------- |
| Frontend               | http://localhost:5173 |
| API and mock suppliers | http://127.0.0.1:4000 |
| Temporal service       | 127.0.0.1:7233        |
| Temporal Web UI        | http://localhost:8233 |

To stop, press Ctrl+C in the development terminals, then `npm run infra:down` if using Docker. The development server is ephemeral; workflow history is lost on shutdown.

### Individual processes

After Temporal is ready, run separately:

```bash
npm run dev:api
npm run dev:worker
npm run dev:web
```

Vite proxies API calls to Express. The dev API sets `DEMO_MODE=true`. For a local build, run `npm run build` then `npm run start:api` and `npm run start:worker`; Express serves the built frontend at port 4000. In this mode the lab is off unless explicitly configured.

Copy `.env.example` to `.env` if overriding the defaults (Windows: `Copy-Item .env.example .env` in PowerShell; macOS/Linux: `cp .env.example .env`).

| Variable           | Default               | Meaning                              |
| ------------------ | --------------------- | ------------------------------------ |
| TEMPORAL_ADDRESS   | 127.0.0.1:7233        | Temporal gRPC                        |
| TEMPORAL_NAMESPACE | default               | Namespace                            |
| PORT               | 4000                  | Express port                         |
| API_HOST           | 127.0.0.1             | Restrict API to local interface      |
| SUPPLIER_BASE_URL  | http://127.0.0.1:4000 | Worker HTTP target                   |
| DEMO_MODE          | false                 | Enable controlled scenario injection |

If changing the API port, also update SUPPLIER_BASE_URL and the Vite proxy target; for the built frontend use port 4000 or the configured Express port. No secrets or paid services needed. Do not expose the local demo publicly without authentication, authorization, and production infrastructure.

## Architecture

```mermaid
flowchart LR
  Browser[React and TypeScript] --> API[Express API]
  API --> T[Temporal service]
  T --> W[Temporal worker]
  W --> A[Activity A]
  W --> B[Activity B]
  A --> HTTP[Mock HTTP endpoints]
  B --> HTTP
  W --> R[Deterministic comparator]
  R --> T
  T --> API
```

See [architecture and sequence diagram](docs/ARCHITECTURE.md), [requirements traceability](docs/REQUIREMENTS.md), and [engineering decisions](docs/DECISIONS.md).

**Why Temporal?** Workflow history persists orchestration decisions; activities handle network I/O and have explicit retry/cancellation semantics. If a worker restarts, the workflow is reconstructed by deterministic replay. The API never keeps process-local background jobs and the UI inspects actual executions by workflow ID.

### Failure handling

- Both activities are scheduled before awaiting either.
- Each supplier gets a **5-second durable timer** and cancellation scope. This budget includes retries and queueing. Deadline expiry calls scope.cancel(), not just Promise.race.
- Start-to-close timeout: 6 seconds; schedule-to-close: 9 seconds (fallback bounds); overall workflow execution: 30 seconds.
- Retry policy: maximum 3 attempts, initial 200 ms, factor 2, capped at 1 second. Temporal service scheduling may add latency. 429/5xx/network failures are transient, malformed payloads and other 4xx are non-retryable.
- Activity heartbeats every 200 ms with a one-second heartbeat timeout and max heartbeat throttle 250 ms. Cancellation is delivered through heartbeats; the activity passes its SDK cancellation signal to fetch, while the mock endpoint clears its delayed response when the connection closes. WAIT_CANCELLATION_COMPLETED ensures both branches settle before workflow completion.
- A supplier that succeeds after the deadline is excluded. Cancellation acknowledgement can add short latency after five seconds; it does not grant additional time to supply a valid offer.
- Root workflow cancellation is rethrown and closes the execution as CANCELLED. It is never translated into success.
- The cheapest positive price wins. Ties favor A, then the lexically lowest hotelId. One empty is not a failure; partial results warn for failed/timed-out suppliers. Both empty returns exactly "No hotels found". Empty plus failed yields unavailable.
- Supplier durations include retries and acknowledgement; workflow duration is measured by workflow time. Attempt counts are displayed on successful responses; failures show unavailable counts rather than guesses. Inspect event history via Temporal UI for details.

## API contract

All dates are ISO YYYY-MM-DD, with check-out strictly after check-in. Prices are simulated **INR nightly rates**. API uses JSON; request body is capped at 16 KB.

### Mandatory blocking search

```bash
curl -X POST http://127.0.0.1:4000/api/search-hotels \
  -H "Content-Type: application/json" \
  -d '{"city":"Goa","checkIn":"2027-01-10","checkOut":"2027-01-12"}'
```

A successful response includes a workflowId, status COMPLETED, result.kind success, result.best with hotelId/name/price/supplier, real durationMs, and reports for both suppliers. A domain error result.kind unavailable maps to HTTP 502; empty inventory is HTTP 200 with result.kind empty, message "No hotels found". Invalid input: 400. Cancelled blocking request: 409. Infra failure: 503. A disconnected blocking HTTP client requests workflow cancellation.

### Asynchronous browser mode

```bash
curl -X POST 'http://127.0.0.1:4000/api/search-hotels?async=true' \
  -H 'Content-Type: application/json' \
  -H 'x-demo-scenario: S09' \
  -d '{"city":"Goa","checkIn":"2027-01-10","checkOut":"2027-01-12"}'
```

Returns HTTP 202 and workflowId immediately. Copy the returned ID into:

```bash
curl http://127.0.0.1:4000/api/search-hotels/WORKFLOW_ID
curl -X DELETE http://127.0.0.1:4000/api/search-hotels/WORKFLOW_ID
```

GET uses Temporal describe/query and returns HTTP 200 for known execution states, including domain failures. DELETE requests cancellation, returns 202 while active; continue polling until terminal. Duplicate client UUID in the optional Idempotency-Key header is rejected with 409 and existing ID. A different ID represents a new intentional search.

### Mock suppliers and health

```bash
curl 'http://127.0.0.1:4000/supplierA/hotels?city=Goa&checkIn=2027-01-10&checkOut=2027-01-12'
curl 'http://127.0.0.1:4000/supplierB/hotels?city=Goa&checkIn=2027-01-10&checkOut=2027-01-12'
curl http://127.0.0.1:4000/api/health
```

Every supplier returns an array of hotelId, name and price records. Scenario and attempt parameters are only accepted for configured demo behaviors in demo mode; no mutable shared counters. The worker passes the official Temporal attempt number to the mock endpoint. On Windows PowerShell use `curl.exe` or Invoke-RestMethod.

## Developer scenario lab

In dev mode open **Developer scenario lab** and choose a scenario; the actual workflow runs using the current search inputs. S10 requires clicking Cancel search while suppliers are running. The Workflow inspector shows actual Temporal state and ID; for activity history, open the Temporal UI on port 8233.

| Test | Scenario      | Expected                       |
| ---- | ------------- | ------------------------------ |
| S01  | A cheaper     | A                              |
| S02  | B cheaper     | B                              |
| S03  | Same price    | A, deterministically           |
| S04  | A fails       | B, partial                     |
| S05  | Both fail     | Unavailable                    |
| S06  | A empty       | B                              |
| S07  | Both empty    | No hotels found                |
| S08  | A takes 8.5s  | Cancel A at 5s; use B          |
| S09  | A fails twice | A on third attempt             |
| S10  | User cancels  | Workflow CANCELLED; abort both |

## Testing and quality

```bash
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run test:unit
npm run test:workflow
npm run test:integration
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

On Linux use `npx playwright install --with-deps chromium` if needed. To use an already installed Chromium executable set PLAYWRIGHT_CHROMIUM_EXECUTABLE. Tests spin up isolated **real** Temporal local servers and HTTP suppliers; no running Docker container is required. They use real elapsed time rather than time-skipping because the cancellation and parallelism tests exercise HTTP socket behavior. The first test run may download a Temporal binary. E2E builds and serves the actual production frontend.

Tests cover all ten scenarios, validation, supplier malformed data/invalid price, retry exhaustion, reverse failure, both timeout, concurrent searches, actual overlap, cancellation event history, outbound HTTP abort, API idempotency, and browser recovery/layout. Coverage command measures shared pure logic (not entire application). GitHub Actions workflow is configured; hosted execution is not claimed. See [verification](docs/VERIFICATION.md) for actual local results and caveats.

## Repository map

```text
apps/
  api/              Express endpoints and mock suppliers
  web/              React / Vite / Tailwind / Motion UI
  worker/           Temporal worker bootstrapping
packages/
  shared/           schemas, fixtures, pure comparison and policy
  temporal/         workflows and HTTP activities
scripts/            real local Temporal bootstrap
tests/              unit, real workflow, integration, browser
docs/               architecture, matrix, status, decisions, screenshots, interview guide
.github/workflows/  CI
```

## Limitations and trade-offs

- Demo inventory is deterministic and synthetic; currency is INR and tax assumptions are unspecified. City and dates provide context, not supply constraints.
- Local dev server history is ephemeral; no accounts, payment, real suppliers, distributed deployment, or long-term storage.
- No auth intentionally; setup binds API to localhost. Add authorization per workflow and rate limits before production.
- Queries may briefly show pending status before worker picks up the job. Live failed-attempt counts are not guessed; history retains detailed activity information.
- API health checks Temporal service availability; it does not certify a worker is polling. Overall timeout is a fallback if no worker.
- Future improvements: authenticated user/session ownership, OpenTelemetry traces, live supplier integration with currency normalization, persistent Temporal deployment, and workflow versioning for long-running schema changes.

## Submission

A local Git repository with coherent commits is included in the delivered archive. No GitHub authentication was provided. For remote submission, sign into GitHub CLI and create a private repository:

```bash
gh auth login
gh repo create staysync-temporal-hotel-comparator --private --source=. --remote=origin --push
```

In repository Settings → Collaborators and teams / Manage access, invite the reviewer at kaushal@tripare.com. A private organization-owned repository supports a Read role; personal private-repository collaborators get write access, so use an organization for read-only permissions (or confirm the broader access with the reviewer). Verify invitation acceptance and permission before submitting the URL. See [GitHub's permission guide](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository).

The assessor can reproduce every scenario without credentials merely by running the local app.
