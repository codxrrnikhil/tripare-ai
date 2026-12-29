import { Context, ApplicationFailure } from "@temporalio/activity";
import {
  hotelsSchema,
  type Hotel,
  type Supplier,
  type WorkflowInput,
} from "../shared/contracts";

export interface ActivityResult {
  hotels: Hotel[];
  attempts: number;
}
export async function fetchSupplier(
  supplier: Supplier,
  input: WorkflowInput,
): Promise<ActivityResult> {
  const ctx = Context.current();
  const attempt = ctx.info.attempt;
  const base = process.env.SUPPLIER_BASE_URL ?? "http://127.0.0.1:4000";
  const url = new URL("/supplier" + supplier + "/hotels", base);
  for (const [key, value] of Object.entries(input.search))
    url.searchParams.set(key, value);
  url.searchParams.set("scenario", input.scenario);
  url.searchParams.set("attempt", String(attempt));
  ctx.heartbeat({ attempt, supplier });
  const heartbeat = setInterval(
    () => ctx.heartbeat({ attempt, supplier }),
    200,
  );
  try {
    const res = await fetch(url, {
      signal: ctx.cancellationSignal,
      headers: {
        "x-workflow-id": ctx.info.workflowExecution?.workflowId ?? "unknown",
      },
    });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500)
        throw ApplicationFailure.retryable(
          "Supplier temporarily unavailable",
          "SUPPLIER_HTTP",
        );
      throw ApplicationFailure.nonRetryable(
        "Supplier rejected the request",
        "SUPPLIER_REJECTED",
      );
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      if (ctx.cancellationSignal.aborted) throw ctx.cancellationSignal.reason;
      throw ApplicationFailure.nonRetryable(
        "Invalid supplier JSON",
        "INVALID_SUPPLIER_DATA",
      );
    }
    const parsed = hotelsSchema.safeParse(body);
    if (!parsed.success)
      throw ApplicationFailure.nonRetryable(
        "Invalid supplier hotel records",
        "INVALID_SUPPLIER_DATA",
      );
    return { hotels: parsed.data, attempts: attempt };
  } catch (error) {
    if (ctx.cancellationSignal.aborted) throw ctx.cancellationSignal.reason;
    if (error instanceof ApplicationFailure) throw error;
    throw ApplicationFailure.retryable(
      "Supplier request failed",
      "SUPPLIER_NETWORK",
    );
  } finally {
    clearInterval(heartbeat);
  }
}
