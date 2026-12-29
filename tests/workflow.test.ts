import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import type { Scenario, SearchState } from "../packages/shared/contracts";
import type { hotelSearch } from "../packages/temporal/workflows";
import { startHarness, search, waitFor } from "./harness";

let harness: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  harness = await startHarness();
}, 120000);
afterAll(async () => {
  await harness?.stop();
}, 30000);
const run = async (scenario: Scenario) =>
  harness.env.client.workflow.start<typeof hotelSearch>("hotelSearch", {
    workflowId: "workflow-test-" + randomUUID(),
    taskQueue: harness.taskQueue,
    args: [{ scenario, search }],
    workflowExecutionTimeout: "30 seconds",
  });
describe("Real Temporal workflow + HTTP activity scenarios", () => {
  it.each([
    ["S01", "A"],
    ["S02", "B"],
    ["S03", "A"],
    ["S04", "B"],
    ["S06", "B"],
  ] as const)(
    "%s returns Supplier %s",
    async (scenario, supplier) => {
      const handle = await run(scenario);
      const result = await handle.result();
      expect(result).toMatchObject({ kind: "success", best: { supplier } });
      if (scenario === "S04")
        expect(result).toMatchObject({
          partial: true,
          suppliers: [{ status: "failed" }, { status: "success" }],
        });
      if (scenario === "S06") expect(result.suppliers[0]?.status).toBe("empty");
    },
    20000,
  );
  it("S05 both fail, 3 bounded attempts each", async () => {
    const handle = await run("S05");
    expect(await handle.result()).toMatchObject({
      kind: "unavailable",
      suppliers: [{ status: "failed" }, { status: "failed" }],
    });
    for (const s of ["A", "B"])
      expect(
        harness.requests
          .filter(
            (r) =>
              r.workflowId === handle.workflowId &&
              r.path.includes("supplier" + s),
          )
          .map((r) => r.attempt),
      ).toEqual([1, 2, 3]);
  }, 20000);
  it("S07 both empty", async () => {
    const handle = await run("S07");
    expect(await handle.result()).toMatchObject({
      kind: "empty",
      message: "No hotels found",
      suppliers: [{ status: "empty" }, { status: "empty" }],
    });
  }, 20000);
  it("S08 actually cancels slow activity and aborts HTTP, returns B", async () => {
    const h = await run("S08");
    const result = await h.result();
    expect(result).toMatchObject({
      kind: "success",
      best: { supplier: "B" },
      partial: true,
      suppliers: [{ status: "timed_out" }, { status: "success" }],
    });
    await waitFor(() =>
      harness.requests.some(
        (r) =>
          r.workflowId === h.workflowId &&
          r.path.includes("supplierA") &&
          r.aborted === true,
      ),
    );
    const history = await h.fetchHistory();
    expect(
      history.events?.some(
        (e) => !!e.activityTaskCancelRequestedEventAttributes,
      ),
    ).toBe(true);
    expect(
      history.events?.some((e) => !!e.activityTaskCanceledEventAttributes),
    ).toBe(true);
    expect(result.suppliers[0]?.durationMs).toBeGreaterThanOrEqual(5000);
    expect(result.suppliers[0]?.durationMs).toBeLessThan(8000);
  }, 20000);
  it("S09 Temporal retries twice then succeeds within deadline", async () => {
    const h = await run("S09");
    expect(await h.result()).toMatchObject({
      kind: "success",
      best: { supplier: "A" },
      suppliers: [{ attempts: 3, status: "success" }, { status: "success" }],
    });
    expect(
      harness.requests
        .filter(
          (r) => r.workflowId === h.workflowId && r.path.includes("supplierA"),
        )
        .map((r) => r.attempt),
    ).toEqual([1, 2, 3]);
  }, 20000);
  it("S10 client cancellation is terminal, cancels both outbound HTTP requests", async () => {
    const h = await run("S10");
    await waitFor(
      () =>
        harness.requests.filter((r) => r.workflowId === h.workflowId).length ===
        2,
    );
    const state = await h.query<SearchState>("searchState");
    expect(state.suppliers.map((s) => s.status)).toEqual([
      "running",
      "running",
    ]);
    await h.cancel();
    await expect(h.result()).rejects.toThrow();
    expect((await h.describe()).status.name).toBe("CANCELLED");
    await waitFor(
      () =>
        harness.requests.filter(
          (r) => r.workflowId === h.workflowId && r.aborted === true,
        ).length === 2,
    );
    const history = await h.fetchHistory();
    expect(
      history.events?.filter(
        (e) => !!e.activityTaskCancelRequestedEventAttributes,
      ),
    ).toHaveLength(2);
    expect(
      history.events?.some((e) => !!e.workflowExecutionCanceledEventAttributes),
    ).toBe(true);
  }, 20000);
  it("parallel scheduling confirmed by overlapping HTTP requests and history", async () => {
    const h = await run("S01");
    await h.result();
    const requests = harness.requests.filter(
      (r) => r.workflowId === h.workflowId,
    );
    expect(requests).toHaveLength(2);
    const [a, b] = requests;
    expect(a!.started).toBeLessThan(b!.ended!);
    expect(b!.started).toBeLessThan(a!.ended!);
    const events = (await h.fetchHistory()).events ?? [];
    const scheduled = events
      .map((e, i) => (e.activityTaskScheduledEventAttributes ? i : -1))
      .filter((i) => i >= 0);
    const firstCompleted = events.findIndex(
      (e) => !!e.activityTaskCompletedEventAttributes,
    );
    expect(scheduled).toHaveLength(2);
    expect(Math.max(...scheduled)).toBeLessThan(firstCompleted);
  }, 20000);
  it.each([
    "malformed",
    "invalid-price",
    "reverse-failure",
    "empty-failure",
    "both-timeout",
  ] as const)(
    "handles %s",
    async (scenario) => {
      const h = await run(scenario);
      const result = await h.result();
      if (scenario === "empty-failure" || scenario === "both-timeout")
        expect(result.kind).toBe("unavailable");
      else
        expect(result).toMatchObject({
          kind: "success",
          partial: true,
          best: { supplier: scenario === "reverse-failure" ? "A" : "B" },
        });
      if (scenario === "malformed" || scenario === "invalid-price")
        expect(
          harness.requests.filter(
            (r) =>
              r.workflowId === h.workflowId && r.path.includes("supplierA"),
          ),
        ).toHaveLength(1);
    },
    20000,
  );
  it("concurrent searches independent; deterministic tie result", async () => {
    const [a, b, c] = await Promise.all([run("S03"), run("S02"), run("S03")]);
    const results = await Promise.all([a.result(), b.result(), c.result()]);
    expect(
      results.map((r) => (r.kind === "success" ? r.best.supplier : "no rate")),
    ).toEqual(["A", "B", "A"]);
    expect(results[0]?.kind === "success" && results[0].best).toEqual(
      results[2]?.kind === "success" && results[2].best,
    );
  }, 20000);
});
