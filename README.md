# StaySync

**Find your stay. Skip the guesswork.**

StaySync is a full-stack hotel rate comparator and distributed-workflow demonstration built for the Tripare full-stack TypeScript assessment. Two independent mock suppliers return fictional hotel inventory. Temporal requests both in parallel, retries transient failures, cancels slow activities, and returns the lowest valid rate.

The unique feature is **Chaos Lab**: ten interactive assessment presets that exercise the actual backend, plus a live workflow graph and execution timeline. No simulated frontend outcomes or fake test metrics.

## Actual app screenshots

![StaySync search: real Temporal-backed result](docs/screenshots/search.png)

[Chaos Lab — retry recovery](docs/screenshots/chaos-lab.png) · [Mobile dark mode](docs/screenshots/mobile.png) · [Actual Temporal Web UI](docs/screenshots/temporal-ui.png)

Screenshots are from the automated Chromium browser run against a real local Temporal server.

## Quick start (Windows + VS Code)

**Prerequisites:** Node.js 24 LTS (Node 22.13+ also allowed), npm 10 or newer, Git, VS Code, and internet access for initial downloads. Docker Desktop or the Temporal CLI is optional.

Open PowerShell in the extracted `staysync` folder (the folder with `package.json`).

```powershell
node --version
npm --version
git --version
code --version
Copy-Item .env.example .env
npm ci
npm run build:shared
code .
```

### Terminal 1 — start Temporal (choose exactly one)

The easiest path uses the real Temporal development server downloaded by the official SDK test package. It requires no Docker or separate CLI installation; it is **not** a mocked engine.

```powershell
npm run temporal:dev
```

Alternatively, if Docker Desktop is installed and running:

```powershell
docker compose up -d
docker compose logs -f temporal
```

Or if the official Temporal CLI is installed:

```powershell
temporal server start-dev
```

All options target Temporal gRPC at `127.0.0.1:7233` and Web UI at <http://localhost:8233>. The SDK launcher and CLI are ephemeral development infrastructure. Use only one server at a time.

### Terminal 2 — start the entire app

```powershell
npm run dev
```

Or split the three processes into additional integrated terminals:

```powershell
npm run dev:api
npm run dev:worker
npm run dev:web
```

Run these from the root (after `npm run build:shared`). Open <http://127.0.0.1:5173>. API: <http://127.0.0.1:3001/api/health>. In a new VS Code terminal, verify:

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
$body = @{
  city = 'Goa'
  checkIn = '2030-06-01'
  checkOut = '2030-06-04'
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3001/api/search-hotels -ContentType 'application/json' -Body $body
```

The default fixture should return The Grove • Goa, INR 4,290/night from Supplier A. This is fictional inventory, not real-world availability.

### Destination-specific mock rates

Each supported city returns three unique fictional hotels, with independently configured nightly rates from both suppliers. Check-in and check-out dates do not change the nightly rate; the number of nights still affects the illustrative total.

| Destination                      | Cheapest fictional hotel | Supplier | Nightly rate (INR) |
| -------------------------------- | ------------------------ | -------- | -----------------: |
| Mumbai                           | Harbour Finch            | B        |              6,200 |
| Delhi                            | Marigold Courtyard       | A        |              3,900 |
| Pune                             | Hillfinch House          | B        |              3,420 |
| Banglore / Bangalore / Bengaluru | Orchid Nook              | B        |              4,900 |
| Goa                              | The Grove                | A        |              4,290 |
| Chennai                          | Coral Court              | A        |              4,550 |
| Hyderabad                        | Deccan Lantern           | B        |              4,380 |
| Jaipur                           | Rose Jharokha            | A        |              3,200 |
| Udaipur                          | Lake Lantern             | A        |              2,940 |
| Bathinda                         | Mustard Trail Inn        | B        |              1,950 |

City matching is case-insensitive. The supplied Banglore spelling is an alias for Bangalore. Other cities retain the original generic fictional inventory. Chaos Lab's explicit low, high and equal price profiles remain fixed, and the retry preset selects fixed profiles to preserve its expected winner.

## Reviewer demo (five minutes)

1. Search Goa from Explore. Observe the winning hotel, same-property savings, and actual Temporal execution ID.
2. Open Chaos Lab. Run **One supplier fails** and observe graceful partial fallback.
3. Run **Retry & recover**. Supplier A actually receives three HTTP attempts, then wins.
4. Run **Slow supplier**. The five-second workflow deadline cancels A's activity, while B's result is preserved.
5. Run **User cancellation**, wait until both are in progress, and click **Cancel search**. The API confirms cancellation only after the workflow is cancelled.
6. Open Temporal Web UI at <http://localhost:8233>, look up the displayed workflow ID, and inspect activity history, retries and cancellation.
7. Run the automated tests. A matched interactive scenario is **not** a substitute for test evidence.

Chaos Lab is available only when `DEMO_MODE=true`. Dark mode and mobile layouts are supported.

## Architecture

```mermaid
flowchart TD
  Web[React / Vite] -->|POST search, GET progress, DELETE cancel| API[Express API]
  API -->|Start / query / cancel| T[Temporal Service]
  T --> W[Temporal Worker]
  W --> WF[Deterministic hotelSearchWorkflow]
  WF -->|Parallel activity A| A[HTTP Supplier A]
  WF -->|Parallel activity B| B[HTTP Supplier B]
  A --> API
  B --> API
  WF --> C[Shared pure comparator]
  C --> T
```

The API starts a real workflow and awaits its result; the client-generated UUID makes cancellation possible before the main POST completes. The worker performs HTTP in cancellation-aware activities, not workflow code. Each supplier has a five-second total workflow deadline. A heartbeat delivers cancellation to the activity, which aborts its fetch; the workflow waits for acknowledgement rather than abandoning in-flight work. Retries use the actual SDK retry policy.

The frontend polls the Temporal workflow query and samples pending activity attempt information via the API. Final results carry the workflow's own timeline.

## Testing

Tests launch their own isolated Temporal development server and real HTTP mock supplier endpoints. You do **not** need to run the app or Docker for these commands. Stop any frontend on port 5173 before browser tests. First runs may download the Temporal executable and browser.

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:integration
npm run test:workflow
npx playwright install chromium
npm run test:e2e
npm run test:coverage
npm test
```

On Linux CI, install system browser dependencies using `npx playwright install --with-deps chromium`. The browser suite starts its own Temporal server and uses API port 3101. If a compatible local Chromium is already installed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its path before running tests.

### Assessment acceptance matrix

| #   | Scenario                 | Required behavior                                   |
| --- | ------------------------ | --------------------------------------------------- |
| 1   | Supplier A cheaper       | Select A                                            |
| 2   | Supplier B cheaper       | Select B                                            |
| 3   | Equal rates              | Select A deterministically                          |
| 4   | Supplier A fails         | Select B                                            |
| 5   | Both fail                | Error                                               |
| 6   | One supplier empty       | Use available result                                |
| 7   | Both empty               | No hotels found                                     |
| 8   | Slow supplier >5s        | Cancel slow activity and return available result    |
| 9   | Supplier A fails twice   | Third attempt succeeds inside retry budget          |
| 10  | User cancels mid-request | Cancel both active requests and workflow gracefully |

See [testing](docs/TESTING.md), [requirements](docs/REQUIREMENTS.md), [verification report](docs/VERIFICATION.md), and [architecture decisions](docs/DECISIONS.md).

## API

| Method | Endpoint               | Purpose                       |
| ------ | ---------------------- | ----------------------------- |
| GET    | /api/health            | Process liveness              |
| GET    | /api/config            | Demo capability               |
| POST   | /api/search-hotels     | Start and await search        |
| GET    | /api/search-hotels/:id | Real workflow progress        |
| DELETE | /api/search-hotels/:id | Request workflow cancellation |
| GET    | /supplierA/hotels      | Supplier A mock inventory     |
| GET    | /supplierB/hotels      | Supplier B mock inventory     |

See [API contracts](docs/API.md).

## Repository layout

```text
apps/web/          React search and Chaos Lab
apps/api/          Express, Temporal client, mock HTTP suppliers
apps/worker/       Real Temporal workflow and HTTP activities
packages/contracts Shared schemas and models
packages/core/    Deterministic comparison logic
tests/unit/       Pure logic and validation
tests/integration/ Supplier HTTP tests
tests/workflow/   Real Temporal workflow and API integration
tests/e2e/        Playwright real application browser tests
scripts/          Local Temporal and browser test infrastructure
docs/             Architecture, requirements, decisions, test evidence
.github/workflows/ci.yml
```

## Assumptions and limitations

- All hotel names and INR nightly prices are fictional; no booking, live provider data, taxes, rating, payment or persistent inventory.
- Lowest rate wins across all valid hotels. Equal rates favor A, then hotel ID, then hotel name. Savings are shown only for the same hotelId across suppliers; inventory equivalence is a fixture assumption.
- Both empty = no hotels found. An empty supplier plus an unavailable supplier is inconclusive and returns an error.
- The five-second deadline is an orchestration timer, not a guarantee of total HTTP response time. Heartbeat cancellation acknowledgement and scheduling can add cleanup latency. Attempt 3 is allowed only within the budget.
- Demo mode, mock endpoints, and unauthenticated workflow IDs are intended for localhost, not public production deployment. No external tenant/auth system is included.
- Polling is sampled; rapidly completed attempts may appear only as final attempt count, not individual timeline rows. Temporal Web UI holds detailed execution history.
- Development server state is ephemeral. Docker setup is offered as an alternative; actual verification used the official SDK's real local Temporal development server.
- Dates are validated for calendar format and check-out after check-in. Historical dates are accepted by the mock API intentionally.
- Frontend uses original responsive CSS and Lucide rather than Tailwind/shadcn/Motion to keep dependencies small and implementation auditable; it still uses React/TypeScript as required.
- The GitHub workflow is provided, but its remote result and repository sharing must be verified after pushing.

Hero image: [Heritance Ahungalla](https://commons.wikimedia.org/wiki/File:Heritance_Ahungalla.jpg) by Hash Milhan, licensed [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Unmodified JPEG; CSS crop/overlay for display. It illustrates travel, not a listed mock hotel.

## Troubleshooting

- **Temporal connection refused:** run exactly one local Temporal server and verify port 7233; restart worker.
- **Web UI not reachable:** confirm the selected Temporal launcher enables Web UI at 8233.
- **Chaos Lab disabled:** copy .env.example to .env, set DEMO_MODE=true, restart API.
- **Workspace imports fail:** run npm ci and npm run build:shared from root.
- **Port already in use:** close other local services or adapt API_PORT, SUPPLIER_BASE_URL and VITE_API_ORIGIN together.
- **Browser missing:** run npx playwright install chromium.
- **First Temporal executable download fails:** allow official Temporal SDK download hosts or configure a local CLI; the SDK cannot run a test server without its real binary. Do not skip these tests.

## Submission

Create a GitHub repository, commit the extracted source (not node_modules, .env or dist), push, then give the specified reviewer **kaushal@tripare.com** access. Confirm the reviewer can access the repository and submit its normal GitHub repository URL.

```powershell
git init
git add .
git commit -m "feat: implement StaySync Temporal hotel rate comparator"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/staysync.git
git push -u origin main
```

Replace the placeholder with your actual newly created GitHub repository URL. The remote invitation and CI result are not assumed completed.

If you received the optional Git bundle, preserve the engineering commit history by cloning it instead of extracting the ZIP:

```powershell
git clone .\StaySync-history.bundle StaySync
cd StaySync
git remote remove origin
git remote add origin https://github.com/YOUR_USERNAME/staysync.git
git push -u origin main
```

Create the empty GitHub repository before setting the remote. Configure your own Git identity for future commits.
