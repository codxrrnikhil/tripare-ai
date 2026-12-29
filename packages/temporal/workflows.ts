import {
  ActivityCancellationType,
  CancellationScope,
  defineQuery,
  isCancellation,
  proxyActivities,
  setHandler,
  sleep,
} from "@temporalio/workflow";
import type * as activities from "./activities";
import type {
  SearchResult,
  SearchState,
  Supplier,
  SupplierReport,
  WorkflowInput,
} from "../shared/contracts";
import { MAX_ATTEMPTS, SUPPLIER_DEADLINE_MS } from "../shared/policy";
import { compareRates } from "../shared/compare";

// Keep workflow runtime imports pure: no schemas, I/O, random IDs, or Node APIs.
const { fetchSupplier } = proxyActivities<typeof activities>({
  startToCloseTimeout: "6 seconds",
  scheduleToCloseTimeout: "9 seconds",
  heartbeatTimeout: "1 second",
  cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
  retry: {
    maximumAttempts: MAX_ATTEMPTS,
    initialInterval: "200 milliseconds",
    backoffCoefficient: 2,
    maximumInterval: "1 second",
  },
});
export const searchStateQuery = defineQuery<SearchState>("searchState");

export async function hotelSearch(input: WorkflowInput): Promise<SearchResult> {
  const start = Date.now();
  const state: SearchState = {
    input: input.search,
    scenario: input.scenario,
    durationMs: 0,
    suppliers: [
      { supplier: "A", status: "pending", hotels: [] },
      { supplier: "B", status: "pending", hotels: [] },
    ],
  };
  setHandler(searchStateQuery, () => ({
    ...state,
    durationMs: state.result?.durationMs ?? Date.now() - start,
  }));
  const root = CancellationScope.current();
  async function runSupplier(
    supplier: Supplier,
    index: number,
  ): Promise<SupplierReport> {
    const started = Date.now();
    const scope = new CancellationScope();
    const timerScope = new CancellationScope();
    let deadline = false;
    state.suppliers[index] = { supplier, status: "running", hotels: [] };
    const timer = timerScope
      .run(async () => {
        await sleep(SUPPLIER_DEADLINE_MS);
        deadline = true;
        scope.cancel();
      })
      .catch((error) => {
        if (!isCancellation(error)) throw error;
      });
    try {
      const response = await scope.run(() => fetchSupplier(supplier, input));
      // An activity completing after the deadline does not re-enter the result set.
      if (root.consideredCancelled) throw await root.cancelRequested;
      if (deadline)
        return (state.suppliers[index] = {
          supplier,
          status: "timed_out",
          hotels: [],
          durationMs: Date.now() - started,
          message: "Five-second supplier deadline exceeded",
        });
      return (state.suppliers[index] = {
        supplier,
        status: response.hotels.length ? "success" : "empty",
        hotels: response.hotels,
        attempts: response.attempts,
        durationMs: Date.now() - started,
      });
    } catch (error) {
      if (root.consideredCancelled) {
        state.suppliers[index] = {
          supplier,
          status: "cancelled",
          hotels: [],
          durationMs: Date.now() - started,
          message: "Search cancelled",
        };
        throw error;
      }
      return (state.suppliers[index] = {
        supplier,
        status: deadline ? "timed_out" : "failed",
        hotels: [],
        durationMs: Date.now() - started,
        message: deadline
          ? "Five-second supplier deadline exceeded"
          : "Supplier unavailable or returned invalid data",
      });
    } finally {
      timerScope.cancel();
      await timer;
    }
  }
  // Both branches are started before waiting. allSettled ensures cancellation cleanup finishes in both.
  const settlements = await Promise.allSettled([
    runSupplier("A", 0),
    runSupplier("B", 1),
  ]);
  for (const item of settlements)
    if (item.status === "rejected") throw item.reason;
  if (root.consideredCancelled) await root.cancelRequested;
  const result: SearchResult = {
    ...compareRates(state.suppliers),
    suppliers: state.suppliers,
    durationMs: Date.now() - start,
  };
  state.result = result;
  return result;
}
