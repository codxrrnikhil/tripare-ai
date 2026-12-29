# Testing and verification

Run from repository root. Node 24, npm ci. Tests construct their own real development server from the official Temporal testing SDK (not mocked, no time skipping). First run downloads the executable and needs network. CI installs browser via Playwright.

| Command                  | Tests                                                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run test:unit        | comparison, deterministic lexicographic tie-break, savings assumptions, date and hotel validation; isolated React component tests                                                                     |
| npm run test:integration | actual Express supplier routes, normal/error/empty/retry/delay/timeout behavior and isolation                                                                                                         |
| npm run test:workflow    | 10 required real Temporal cases plus total retry deadline; API tests for health, validation, success, partial failure, both failure, empty, timeout, cancellation, concurrent requests and disconnect |
| npm run test:e2e         | Playwright search and timeline, invalid dates, scenario presets, cancellation, mobile/dark mode                                                                                                       |
| npm run test:coverage    | V8 report for pure logic and supplier routes; workflow/browser coverage measured by assertions rather than line coverage                                                                              |
| npm test                 | all of the above except coverage                                                                                                                                                                      |

Do not start the regular frontend at 5173 while running E2E. E2E uses API 3101 and its own SDK Temporal server. Playwright HTML report in playwright-report; open via npx playwright show-report. Workflows use real clock time to cover 5-second budget.

## Critical verification details

- Parallelism: actual HTTP started events from both suppliers precede either completion.
- Deadline: slow HTTP request closes before completed; Temporal result has timed_out state, fast supplier is selected. Acknowledgement may extend total response beyond 5 seconds.
- Retries: actual HTTP observations show attempts [1,2,3] and the activity result records third attempt.
- Cancellation: request both activities in flight, cancel via Temporal or Express DELETE, verify both mock HTTP requests abort, confirmed temporal CANCELLED state.
- Disconnect: abort an HTTP client and confirm workflow cancellation and both underlying HTTP aborts.
- No randomness in fixture outcomes. UUIDs are unique IDs, not random test outcomes.
- Interactive Chaos Lab reports outcome matching separately; only executed automated tests count as automated evidence.

See VERIFICATION.md for actual run results.

## Destination inventory regression

The supplier HTTP tests verify all ten configured destinations against both suppliers and two different date ranges, spelling aliases, identical hotel identity across suppliers, fixed simulation price profiles and generic fallback. The real API/Temporal suite searches all ten destinations; the browser suite also verifies changing city changes results, dates do not alter nightly prices and Retry & recover still matches its expected outcome on a B-win destination.
