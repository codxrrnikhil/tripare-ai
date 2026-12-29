# Actual verification report

Verified in the Linux execution workspace on Node.js v24.24.0, npm 11.21.3, Git 2.56.1, Temporal TypeScript SDK 1.28.0, Temporal CLI development server 1.11.0 (Server 1.33.0, UI 2.61.0), and Playwright Chromium 141.0.7390.37. All workflow tests used the official SDK's **real** Temporal development server, plus real Express HTTP routes. No workflow mocks or fake logs were used for the acceptance tests.

## Ten-city release verification

The destination update changes mock inventory and pricing plus the Retry & recover preset data. The original API contracts, Temporal workflow and activity logic, UI layout, dependency lockfile, and comparison algorithm are unchanged. The full original acceptance scenarios were rerun, with new supplier, real workflow, and browser regressions for city-specific inventory.

| Updated release check        | Observed result             |
| ---------------------------- | --------------------------- |
| npm run typecheck            | PASS                        |
| npm run lint                 | PASS                        |
| npm run build                | PASS                        |
| npm run test:unit            | 27 passed                   |
| npm run test:integration     | 23 passed                   |
| npm run test:workflow        | 23 passed                   |
| npm run test:e2e             | 6 passed                    |
| Combined final suite results | **79 passed, zero skipped** |
| npm run test:coverage        | 50 passed                   |

The first aggregate execution passed all 73 non-browser tests but could not launch Chromium because the restored execution workspace lacked its browser binary. Installed the official Chromium Headless Shell using Playwright, then reran the entire six-test browser suite successfully. The final counts above combine these successful suite runs, rather than claiming that the original aggregate invocation exited zero. The original dependency installation, audit and standalone smoke-check evidence below is historical; no dependency or server configuration changed in this update.

Updated V8 coverage for the scoped supplier and comparator files: statements 94.93% (75/79), branches 90.12% (73/81), functions 100% (19/19), lines 97.33% (73/75). This is not whole-repository coverage.

All ten supported destinations returned three distinct fictional hotels and two independently priced supplier offers per hotel. Both suppliers returned the same inventory and nightly prices for two different valid date ranges per city. The real Temporal/API test confirmed all ten expected winning names, prices and suppliers. The browser test confirmed distinct Mumbai and Bathinda results, stable nightly prices after date changes, and Retry & recover in a destination where B normally wins. Dates still control stay length and the illustrative total.

## Original release quality gate (historical baseline)

| Check                               | Observed result                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| npm ci in clean local Git clone     | PASS                                                                                  |
| npm run format:check                | PASS                                                                                  |
| npm run lint                        | PASS                                                                                  |
| npm run typecheck                   | PASS                                                                                  |
| npm run build                       | PASS                                                                                  |
| npm run test:unit                   | 27 passed                                                                             |
| npm run test:integration            | 10 passed                                                                             |
| npm run test:workflow               | 22 passed                                                                             |
| npm run test:e2e                    | 5 passed                                                                              |
| npm test (aggregate run)            | **64 passed, zero failed, zero skipped**                                              |
| npm run test:coverage               | 37 unit/integration tests passed                                                      |
| npm audit --audit-level=high --json | 0 known vulnerabilities reported                                                      |
| npm run temporal:dev + npm run dev  | PASS: real API health, real search, Supplier A INR 4,290                              |
| Compiled API/worker + Vite preview  | PASS: real search returned Supplier A INR 4,290 via preview proxy                     |
| Temporal Web UI HTTP                | PASS: reachable on port 8233; actual completed workflow ID visible in Temporal Web UI |

The build emitted nonfatal third-party Zod Rollup annotation warnings. The final minified frontend JS measured 309.89 kB (94.73 kB gzip) during the verified production build.

## Required assessment scenarios

| #   | Real Temporal test | Observed result                                                         |
| --- | ------------------ | ----------------------------------------------------------------------- |
| 1   | A cheaper          | PASS; actual supplier requests overlapped, A selected                   |
| 2   | B cheaper          | PASS; B selected                                                        |
| 3   | Equal rates        | PASS; A selected independently of response order                        |
| 4   | A fails            | PASS; B selected after A's failed attempts                              |
| 5   | Both fail          | PASS; meaningful error                                                  |
| 6   | One empty          | PASS; available result selected                                         |
| 7   | Both empty         | PASS; exact No hotels found message                                     |
| 8   | A takes >5s        | PASS; timeout state, actual A HTTP request aborted, B selected          |
| 9   | A fails twice      | PASS; observed attempts 1, 2, 3 and eventual A success                  |
| 10  | User cancels       | PASS; both active HTTP requests aborted, real Temporal status CANCELLED |

Additional real workflow/API cases verified total retry budget, concurrent searches, duplicate IDs, disabled demo mode, API validation, health, fallback, no inventory, explicit DELETE cancellation and disconnected client cancellation. Browser tests verified the responsive UI, success and error flows, preset interactions, retry and timeout display, cancellation and dark mode. The unavailable-infrastructure API test returned a bounded 503.

## Original release coverage scope (historical baseline)

Actual V8 report for the instrumented pure comparator and mock supplier code:

| Metric     | Observed coverage |
| ---------- | ----------------: |
| Statements |    94.52% (69/73) |
| Branches   |    86.95% (60/69) |
| Functions  |      100% (18/18) |
| Lines      |    97.14% (68/70) |

These are **not whole-repository coverage numbers**. The schema validation, API, React, Temporal worker and browser paths additionally have behavioral assertions; those paths are not represented in this scoped line-coverage percentage.

## What was corrected during original verification

- Supplier deadline vs terminal activity failure race: explicitly track the per-supplier cancellation scope and distinguish root user cancellation; added a real retry-budget regression.
- Duplicate Vite installs caused incompatible plugin types: aligned the version and used browser ESM source alias to reduce the final client bundle.
- Browser regular Chromium could not launch due environment permissions. Installed the official Playwright Chromium Headless Shell; final E2E execution passed. One initial browser assertion had a duplicate-text selector; it now uses an exact locator, not a weakened assertion.
- Initial package audit uncovered advisories; upgraded affected dependencies and re-ran all tests. Final audit reported zero.
- Standalone SDK Temporal launcher initially exited because an unresolved Promise alone did not keep Node alive. Added a controlled keepalive with signal cleanup and verified the complete standalone development flow.
- Coverage initially reported compiled workspace sources incorrectly; tests now resolve shared source for measurable scoped coverage.

Expected Temporal warning logs from intentionally failing activities and the unavailable-infrastructure test are normal; they are not test failures.

## Remaining external verification

- Actual Windows execution and Docker Desktop were not available here. PowerShell commands and the pinned official Docker image are documented. The real SDK-based local server, worker, API and frontend were executed in Linux.
- GitHub remote CI has not been run and reviewer access has not been granted. Create a GitHub repo, push the code, observe Actions, invite/confirm reviewer access, and submit the URL.
- This is a local fictional assessment demo, not a public production travel/booking service. The design and optional enhancements are original engineering choices; see DECISIONS.md.

Screenshots in docs/screenshots were captured from the actual running application during Playwright tests.
