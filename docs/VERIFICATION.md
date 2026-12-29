# Verification report

Executed on 29 Dec 2026 in the available Linux workspace with Node v24.24.0, npm 11.21.3, Temporal SDK 1.28.0, Temporal CLI 1.11.0 / Server 1.33.0. The Temporal SDK's real local developer server was used instead of Docker. No fabricated results, test logs, or screenshots.

## Actual results

| Check                                  | Status  | Observed result                                                                                                             |
| -------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| Dependency install                     | PASS    | npm install completed; a clean npm ci using package.json + lockfile installed 491 packages                                  |
| ESLint                                 | PASS    | npm run lint, exit 0                                                                                                        |
| TypeScript strict checking             | PASS    | npm run typecheck, exit 0                                                                                                   |
| Prettier                               | PASS    | npm run format:check, matched files use Prettier style                                                                      |
| Production frontend build              | PASS    | npm run build, Vite generated assets, exit 0; upstream Zod annotation warnings only                                         |
| Unit tests                             | PASS    | 27/27                                                                                                                       |
| Actual Temporal workflow tests         | PASS    | 17/17 (all 10 required scenarios and 7 other cases)                                                                         |
| API integration                        | PASS    | 6/6                                                                                                                         |
| Actual browser E2E                     | PASS    | 5/5 with packaged Chromium 158                                                                                              |
| Shared logic unit coverage             | PASS    | 96.4% statements/lines, 91.48% branches, 100% functions; not whole-app coverage                                             |
| UI screenshots / responsive layout     | PASS    | Desktop 1280, mobile 390, tablet 768; actual browser captures and no horizontal overflow                                    |
| Documented local startup               | PASS    | npm run infra:local + npm run dev; health ok, real Worker ready, successful blocking search via Vite, Temporal UI reachable |
| Docker Compose startup                 | BLOCKED | docker executable unavailable here; alternate real Temporal server used                                                     |
| GitHub Actions hosted run              | NOT RUN | Configured but no remote/authenticated GitHub account                                                                       |
| GitHub repo & reviewer read invitation | BLOCKED | gh auth status reported not logged in; no repo created or grant sent                                                        |

Total: **55 tests passed** (27 unit + 17 workflow + 6 integration + 5 Playwright), not counting the coverage rerun.

The initial browser attempt could not start because the system Chromium path pointed to a missing binary; official Playwright browser download returned HTTP 403. A temporary npm-packaged Chromium 158 (not added to project dependencies) enabled browser tests. One subsequent test found an ambiguous Cancel search selector; fixed to target the exact UI button and added confirmation that both suppliers were fetching before pressing it. The final suite passed. Four actual screenshots are in docs/screenshots.

A separate documented-startup smoke initially hit a Vite wildcard binding network-discovery error in the sandbox; the default development bind was tightened to 127.0.0.1 and the rerun returned Supplier A (Harbor House Hotel, INR 6400), a 1,166 ms workflow duration, and the Temporal Web UI HTML. The actual dev server, API, and worker scripts ran.

The unit coverage scope is packages/shared only. The workflow tests use actual wall-clock delays to verify deadlines and outgoing HTTP abort; they are not standalone comparator simulations.

## Assessment traceability and verification

| Requirement                                       | Implementation                                             | Test location                                                                               | Verification status | Notes                                                       |
| ------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------- |
| React TypeScript form, submit and loading         | apps/web/src/App.tsx                                       | tests/e2e.spec.ts                                                                           | PASS                | Actual browser to API                                       |
| Results show hotel, price, supplier; clear errors | apps/web/src/App.tsx                                       | tests/e2e.spec.ts                                                                           | PASS                | Success, empty, failure, timeout, cancellation and recovery |
| POST /api/search-hotels                           | apps/api/app.ts                                            | tests/integration.test.ts                                                                   | PASS                | Blocking required route plus async mode                     |
| Real Temporal TypeScript                          | packages/temporal/workflows.ts, apps/worker/index.ts       | tests/workflow.test.ts                                                                      | PASS                | Actual local Temporal service and worker                    |
| Parallel suppliers and deterministic cheapest     | packages/temporal/workflows.ts, packages/shared/compare.ts | tests/workflow.test.ts                                                                      | PASS                | Workflow history and overlapping HTTP verified              |
| Supplier mock HTTP endpoints and behaviors        | apps/api/suppliers.ts, packages/shared/scenarios.ts        | tests/integration.test.ts                                                                   | PASS                | Real requests; isolated attempts                            |
| S01 A cheaper                                     | packages/shared/compare.ts                                 | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | A wins                                                      |
| S02 B cheaper                                     | packages/shared/scenarios.ts                               | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | B wins                                                      |
| S03 tie                                           | packages/shared/compare.ts                                 | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | A wins deterministically                                    |
| S04 A fails                                       | packages/temporal/workflows.ts                             | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | B wins partial                                              |
| S05 both fail                                     | packages/temporal/workflows.ts                             | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | 3 attempts max, unavailable                                 |
| S06 one empty                                     | packages/shared/compare.ts                                 | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | B wins                                                      |
| S07 both empty                                    | packages/shared/compare.ts                                 | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | Exact message                                               |
| S08 >5s slow supplier                             | packages/temporal/workflows.ts, activities.ts              | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | Real cancel event and HTTP abort before 8.5s response       |
| S09 fail twice then succeed                       | packages/temporal/workflows.ts, activities.ts              | tests/unit.test.ts + tests/workflow.test.ts                                                 | PASS                | Three actual HTTP attempts, success                         |
| S10 cancel mid-request                            | apps/api/app.ts, packages/temporal/workflows.ts            | tests/unit.test.ts + tests/workflow.test.ts + tests/integration.test.ts + tests/e2e.spec.ts | PASS                | Workflow CANCELLED, both HTTP sockets aborted               |
| README, setup, scripts, assumptions               | README.md, package.json, docs/DECISIONS.md                 | Manual                                                                                      | PASS                | Documented alternative local-server option                  |
| Reviewer access                                   | GitHub repo                                                | Remote invitation                                                                           | BLOCKED             | Authentication required; manual steps in README             |

## Screenshot evidence

- [Desktop initial state](screenshots/desktop.png)
- [Desktop successful search and live workflow inspector](screenshots/desktop-result.png)
- [Mobile layout](screenshots/mobile.png)
- [Tablet layout](screenshots/tablet.png)

A thorough accessibility audit and production deployment are outside the scope; keyboard-focus styling, labeled inputs, ARIA announcements and reduced-motion styles are implemented.
