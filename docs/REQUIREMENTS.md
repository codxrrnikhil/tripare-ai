# Requirements traceability

Source: Assessment - Fullstack Typescript(2).pdf, Hotel Rate Comparator using Temporal Workflows. The original PDF governs the assessment.

| ID  | PDF requirement                                         | Implementation                              | Verification                                    |
| --- | ------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------- |
| F1  | React TypeScript UI with city and dates                 | apps/web/src/App.tsx, packages/contracts    | browser search, validation                      |
| F2  | Form submits to backend                                 | apps/web/src/useSearch.ts                   | E2E real search                                 |
| F3  | Loading, success (name, price, supplier), clear failure | apps/web/src/App.tsx                        | browser scenario presets                        |
| B1  | Node.js TypeScript + Temporal SDK                       | apps/api, apps/worker                       | real workflow and API tests                     |
| B2  | /api/search-hotels                                      | apps/api/src/app.ts                         | real workflow/API test suite                    |
| B3  | Parallel supplier calls                                 | apps/worker/src/workflows.ts                | overlapping HTTP observed in scenario 01        |
| B4  | Error and timeout handling                              | apps/worker/src/workflows.ts, activities.ts | scenarios 04,05,08                              |
| B5  | Cheapest result                                         | packages/core/src/index.ts                  | unit tests, scenarios 01–03                     |
| S1  | /supplierA/hotels and /supplierB/hotels                 | apps/api/src/suppliers.ts                   | supplier integration                            |
| S2  | hotelId, name, price list                               | packages/contracts, suppliers.ts            | supplier integration, schema unit               |
| S3  | delays, timeouts, empty, server errors                  | suppliers.ts, scoped simulation             | supplier integration                            |
| T1  | A cheaper                                               | tests/workflow/hotel-search.test.ts case 01 | real workflow                                   |
| T2  | B cheaper                                               | case 02                                     | real workflow                                   |
| T3  | tie deterministic A                                     | case 03                                     | real workflow                                   |
| T4  | A fails, B succeeds                                     | case 04                                     | real workflow                                   |
| T5  | both fail                                               | case 05                                     | real workflow                                   |
| T6  | one empty                                               | case 06                                     | real workflow                                   |
| T7  | both empty, No hotels found                             | case 07                                     | real workflow                                   |
| T8  | >5s slow activity cancelled, proceed                    | case 08                                     | HTTP abort observed, no completed slow response |
| T9  | fails twice then succeeds                               | case 09                                     | actual HTTP attempts 1,2,3                      |
| T10 | user cancels request                                    | case 10                                     | both HTTP aborts, Temporal CANCELLED            |
| D1  | README setup and scripts                                | README.md, package.json                     | commands and local test report                  |
| D2  | scenario coverage and limitations                       | docs/TESTING.md, README                     | traceability                                    |
| D3  | GitHub repo read access to kaushal@tripare.com          | README submission                           | user performs/verifies GitHub invitation        |

Optional differentiators: real query visualization, sampled Temporal attempt count, Chaos Lab, responsive UI, dark mode, same-property savings, execution IDs, CI and documented assumptions. These do not substitute for any required test.
