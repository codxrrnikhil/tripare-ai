import {
  ActivityCancellationType,
  CancellationScope,
  defineQuery,
  isCancellation,
  proxyActivities,
  setHandler,
} from "@temporalio/workflow";
import type {
  ActivityOutput,
  SearchResult,
  Supplier,
  SupplierOutcome,
  TimelineEvent,
  WorkflowInput,
  WorkflowProgress,
} from "@staysync/contracts";
import { PROGRESS_QUERY, SUPPLIER_BUDGET_MS } from "@staysync/contracts";
import { compareRates } from "@staysync/core";
import type { Activities } from "./activities";

const activityOptions = {
  startToCloseTimeout: "7 seconds",
  scheduleToCloseTimeout: "8 seconds",
  heartbeatTimeout: "1 second",
  cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
  retry: {
    maximumAttempts: 3,
    initialInterval: "150 milliseconds",
    backoffCoefficient: 2,
    maximumInterval: "300 milliseconds",
  },
} as const;
export const searchProgress = defineQuery<WorkflowProgress>(PROGRESS_QUERY);

export async function hotelSearchWorkflow(
  input: WorkflowInput,
): Promise<SearchResult> {
  const root = CancellationScope.current();
  const progress: WorkflowProgress = {
    searchId: input.searchId,
    status: "running",
    startedAt: Date.now(),
    suppliers: { A: { state: "pending" }, B: { state: "pending" } },
    events: [],
  };
  const record = (
    type: TimelineEvent["type"],
    message: string,
    supplier?: Supplier,
  ) => {
    progress.events.push({
      timestamp: Date.now(),
      type,
      message,
      ...(supplier === undefined ? {} : { supplier }),
    });
  };
  setHandler(searchProgress, () => progress);
  record("running", "Temporal workflow started");

  async function runSupplier(supplier: Supplier): Promise<SupplierOutcome> {
    progress.suppliers[supplier] = { state: "running" };
    record("running", `Supplier ${supplier} activity scheduled`, supplier);
    const { fetchSupplier } = proxyActivities<Activities>({
      ...activityOptions,
      activityId: "supplier-" + supplier,
    });
    const deadline = new CancellationScope({
      cancellable: true,
      timeout: SUPPLIER_BUDGET_MS,
    });
    try {
      const result: ActivityOutput = await deadline.run(() =>
        fetchSupplier({
          searchId: input.searchId,
          city: input.city,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          supplier,
          rule: input.simulation[supplier],
        }),
      );
      if (deadline.consideredCancelled) await deadline.cancelRequested;
      const state = result.hotels.length ? "success" : "empty";
      progress.suppliers[supplier] = {
        state,
        attempts: result.attempts,
        hotels: result.hotels.length,
      };
      record(
        state,
        `Supplier ${supplier} returned ${result.hotels.length} offers on attempt ${result.attempts}`,
        supplier,
      );
      return state === "success"
        ? { supplier, state, hotels: result.hotels, attempts: result.attempts }
        : { supplier, state, hotels: [], attempts: result.attempts };
    } catch (error) {
      if (root.consideredCancelled) {
        progress.suppliers[supplier] = { state: "cancelled" };
        record("cancelled", `Supplier ${supplier} cancelled`, supplier);
        await root.cancelRequested;
        throw error;
      }
      if (deadline.consideredCancelled || isCancellation(error)) {
        progress.suppliers[supplier] = {
          state: "timed_out",
          message: "Five-second supplier deadline exceeded",
        };
        record(
          "timed_out",
          `Supplier ${supplier} deadline reached; activity cancellation acknowledged`,
          supplier,
        );
        return {
          supplier,
          state: "timed_out",
          message: "Five-second supplier deadline exceeded",
        };
      }
      progress.suppliers[supplier] = {
        state: "failed",
        message: "Supplier activity failed",
      };
      record("failed", `Supplier ${supplier} activity failed`, supplier);
      return { supplier, state: "failed", message: "Supplier activity failed" };
    }
  }
  try {
    const settled = await Promise.allSettled([
      runSupplier("A"),
      runSupplier("B"),
    ]);
    for (const result of settled)
      if (result.status === "rejected") throw result.reason;
    const outcomes = settled.flatMap((r) =>
      r.status === "fulfilled" ? [r.value] : [],
    );
    if (root.consideredCancelled) await root.cancelRequested;
    progress.status = "comparing";
    record("comparing", "Comparing available valid rates");
    const comparison = compareRates(outcomes);
    progress.status = comparison.status === "error" ? "failed" : "completed";
    progress.finishedAt = Date.now();
    record(
      progress.status,
      comparison.status === "success"
        ? "Best available rate selected"
        : comparison.message,
    );
    return {
      searchId: input.searchId,
      currency: "INR",
      outcomes,
      progress,
      ...comparison,
    };
  } catch (error) {
    if (isCancellation(error) || root.consideredCancelled) {
      progress.status = "cancelled";
      progress.finishedAt = Date.now();
      record("cancelled", "Workflow cancelled after supplier cleanup");
    }
    throw error;
  }
}
