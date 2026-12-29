# Assessment traceability

Source: supplied assessment PDF (4 pages). Product additions are separate from PDF requirements.

| ID  | Mandatory requirement                                                                                                       | Implementation                                               | Tests                           |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------- |
| R01 | TypeScript React inputs: city, check-in, check-out, backend call                                                            | apps/web/src/App.tsx                                         | tests/e2e.spec.ts, unit.test.ts |
| R02 | Loading and result (name, price, supplier), clear errors                                                                    | apps/web/src/App.tsx                                         | tests/e2e.spec.ts               |
| R03 | Node TypeScript Temporal endpoint /api/search-hotels                                                                        | apps/api/app.ts, packages/temporal/workflows.ts              | integration.test.ts             |
| R04 | Both suppliers in parallel; independently handle errors/timeouts; choose cheapest                                           | packages/temporal/workflows.ts, compare.ts                   | workflow.test.ts, unit.test.ts  |
| R05 | /supplierA/hotels and /supplierB/hotels mock endpoints returning hotelId/name/price, configurable delay/error/empty/timeout | apps/api/suppliers.ts                                        | integration.test.ts             |
| R06 | Unit and real workflow tests: S01–S10                                                                                       | tests/unit.test.ts, workflow.test.ts                         | scenario matrix below           |
| R07 | README, frontend/backend/worker scripts, limitations/assumptions                                                            | README.md, package.json, docs/DECISIONS.md                   | manual                          |
| R08 | GitHub repo with read access to kaushal@tripare.com                                                                         | local Git repository; remote invitation requires credentials | manual                          |

| Scenario                        | Expected                                            | Unit | Real Temporal workflow |
| ------------------------------- | --------------------------------------------------- | ---- | ---------------------- |
| S01 A cheaper                   | A                                                   | S01  | S01                    |
| S02 B cheaper                   | B                                                   | S02  | S02                    |
| S03 equal                       | A                                                   | S03  | S03                    |
| S04 A fails                     | B                                                   | S04  | S04                    |
| S05 both fail                   | clear error                                         | S05  | S05                    |
| S06 one empty                   | available                                           | S06  | S06                    |
| S07 both empty                  | No hotels found                                     | S07  | S07                    |
| S08 slow >5s                    | cancel slow, use other                              | S08  | S08                    |
| S09 A fails twice then succeeds | A, attempt 3                                        | S09  | S09                    |
| S10 user cancels                | cancellation reaches activities, workflow cancelled | S10  | S10                    |

Optional brief enhancements: typed validation, asynchronous status route, scenario lab, query-derived inspector, responsive UI, health, integration/E2E, Compose and CI. No live rates, payments, accounts, or database.
