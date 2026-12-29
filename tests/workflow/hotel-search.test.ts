import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { Server } from "node:http";
import request from "supertest";
import { createApp } from "../../apps/api/src/app";
import { createActivities } from "../../apps/worker/src/activities";
import type { SupplierObservation } from "../../apps/api/src/suppliers";
import {
  normalSimulation,
  PROGRESS_QUERY,
  WORKFLOW_TYPE,
} from "@staysync/contracts";
import type {
  SearchResult,
  Simulation,
  SimulationRule,
  WorkflowInput,
  WorkflowProgress,
} from "@staysync/contracts";

const queue = "staysync-test";
let env: TestWorkflowEnvironment;
let worker: Worker;
let running: Promise<void>;
let server: Server;
const observations: SupplierObservation[] = [];
const fields = { city: "Delhi", checkIn: "2030-05-01", checkOut: "2030-05-03" };
function sim(
  a: Partial<SimulationRule> = {},
  b: Partial<SimulationRule> = {},
): Simulation {
  return {
    A: { ...normalSimulation.A, delayMs: 80, ...a },
    B: { ...normalSimulation.B, delayMs: 120, ...b },
  };
}
function input(simulation = sim()): WorkflowInput {
  return { ...fields, searchId: randomUUID(), simulation };
}
async function start(input: WorkflowInput) {
  return env.client.workflow.start(WORKFLOW_TYPE, {
    workflowId: input.searchId,
    taskQueue: queue,
    args: [input],
    workflowExecutionTimeout: "20 seconds",
  });
}
async function execute(simulation = sim()) {
  const data = input(simulation);
  const handle = await start(data);
  return (await handle.result()) as SearchResult;
}
async function until(predicate: () => boolean, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (!predicate() && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 30));
  expect(predicate()).toBe(true);
}
const events = (id: string, supplier: "A" | "B", event: string) =>
  observations.filter(
    (o) => o.searchId === id && o.supplier === supplier && o.event === event,
  );

beforeAll(async () => {
  env = await TestWorkflowEnvironment.createLocal();
  const app = createApp({
    client: env.client,
    taskQueue: queue,
    demo: true,
    origin: "http://localhost:5173",
    observe: (o) => observations.push(o),
  });
  server = await new Promise<Server>((r) => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No HTTP port");
  worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue: queue,
    workflowsPath: resolve("apps/worker/src/workflows.ts"),
    activities: createActivities("http://127.0.0.1:" + address.port),
  });
  running = worker.run();
});
afterAll(async () => {
  if (worker) {
    worker.shutdown();
    await running;
  }
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((r) => server.close(() => r()));
  }
  if (env) await env.teardown();
});

describe("10 mandatory real Temporal scenarios", () => {
  it("01 A cheaper; suppliers genuinely overlap", async () => {
    const result = await execute(sim({ delayMs: 250 }, { delayMs: 250 }));
    expect(result).toMatchObject({
      status: "success",
      best: { supplier: "A" },
    });
    const a = events(result.searchId, "A", "started")[0],
      b = events(result.searchId, "B", "started")[0];
    const ac = events(result.searchId, "A", "completed")[0],
      bc = events(result.searchId, "B", "completed")[0];
    expect(
      a && b && ac && bc && Math.max(a.at, b.at) < Math.min(ac.at, bc.at),
    ).toBe(true);
  });
  it("02 B cheaper", async () =>
    expect(
      await execute(sim({ profile: "high" }, { profile: "low" })),
    ).toMatchObject({ status: "success", best: { supplier: "B" } }));
  it("03 same price selects A", async () =>
    expect(
      await execute(
        sim({ profile: "equal" }, { profile: "equal", delayMs: 0 }),
      ),
    ).toMatchObject({ status: "success", best: { supplier: "A" } }));
  it("04 A fails and B succeeds", async () =>
    expect(await execute(sim({ behavior: "error" }))).toMatchObject({
      status: "success",
      best: { supplier: "B" },
      outcomes: [{ state: "failed" }, { state: "success" }],
    }));
  it("05 both fail", async () =>
    expect(
      await execute(sim({ behavior: "error" }, { behavior: "error" })),
    ).toMatchObject({ status: "error" }));
  it("06 one empty", async () =>
    expect(await execute(sim({ behavior: "empty" }))).toMatchObject({
      status: "success",
      best: { supplier: "B" },
    }));
  it("07 both empty", async () =>
    expect(
      await execute(sim({ behavior: "empty" }, { behavior: "empty" })),
    ).toMatchObject({ status: "no_hotels", message: "No hotels found" }));
  it("08 deadline cancels actual HTTP activity, proceeds with B", async () => {
    const begin = Date.now();
    const result = await execute(sim({ behavior: "timeout" }));
    expect(result).toMatchObject({
      status: "success",
      best: { supplier: "B" },
      outcomes: [{ state: "timed_out" }, { state: "success" }],
    });
    await until(() => events(result.searchId, "A", "aborted").length === 1);
    expect(events(result.searchId, "A", "completed")).toHaveLength(0);
    expect(events(result.searchId, "A", "started")).toHaveLength(1);
    expect(Date.now() - begin).toBeGreaterThanOrEqual(4900);
    expect(Date.now() - begin).toBeLessThan(8500);
  });
  it("09 retry twice then success uses real Temporal attempts", async () => {
    const result = await execute(sim({ behavior: "retry" }));
    expect(result).toMatchObject({
      status: "success",
      best: { supplier: "A" },
      outcomes: [{ state: "success", attempts: 3 }, { state: "success" }],
    });
    expect(
      events(result.searchId, "A", "started").map((o) => o.attempt),
    ).toEqual([1, 2, 3]);
  });
  it("10 user cancellation stops both in-flight HTTP requests", async () => {
    const data = input(
      sim(
        { behavior: "delay", delayMs: 4000 },
        { behavior: "delay", delayMs: 4000 },
      ),
    );
    const handle = await start(data);
    await until(
      () =>
        events(data.searchId, "A", "started").length === 1 &&
        events(data.searchId, "B", "started").length === 1,
    );
    await handle.cancel();
    await expect(handle.result()).rejects.toThrow();
    await until(
      () =>
        events(data.searchId, "A", "aborted").length === 1 &&
        events(data.searchId, "B", "aborted").length === 1,
    );
    expect((await handle.describe()).status.name).toBe("CANCELLED");
  });
  it("overall budget also limits retries", async () => {
    const result = await execute(sim({ behavior: "retry", delayMs: 2800 }));
    expect(result).toMatchObject({
      status: "success",
      best: { supplier: "B" },
      outcomes: [{ state: "timed_out" }, { state: "success" }],
    });
    expect(events(result.searchId, "A", "completed").length).toBeLessThan(3);
    await until(() => events(result.searchId, "A", "aborted").length === 1);
  });
});
describe("real API -> Temporal -> HTTP suppliers", () => {
  it("normal searches across all ten cities return different best offers through real Temporal", async () => {
    const expected = [
      ["Mumbai", "Harbour Finch • Mumbai", 6200, "B"],
      ["Delhi", "Marigold Courtyard • Delhi", 3900, "A"],
      ["Pune", "Hillfinch House • Pune", 3420, "B"],
      ["Banglore", "Orchid Nook • Bangalore", 4900, "B"],
      ["Goa", "The Grove • Goa", 4290, "A"],
      ["Chennai", "Coral Court • Chennai", 4550, "A"],
      ["Hyderabad", "Deccan Lantern • Hyderabad", 4380, "B"],
      ["Jaipur", "Rose Jharokha • Jaipur", 3200, "A"],
      ["Udaipur", "Lake Lantern • Udaipur", 2940, "A"],
      ["Bathinda", "Mustard Trail Inn • Bathinda", 1950, "B"],
    ] as const;
    const results = await Promise.all(
      expected.map(async ([city, name, price, supplier]) => {
        const res = await request(server)
          .post("/api/search-hotels")
          .send({ ...fields, city })
          .expect(200);
        expect(res.body).toMatchObject({
          status: "success",
          best: { name, price, supplier },
        });
        expect(res.body.offers).toHaveLength(6);
        return res.body.best;
      }),
    );
    expect(new Set(results.map((best) => best.name)).size).toBe(10);
    expect(new Set(results.map((best) => best.price)).size).toBe(10);
  });

  it("health and invalid requests", async () => {
    await request(server)
      .get("/api/health")
      .expect(200, { status: "ok", service: "staysync-api" });
    await request(server)
      .post("/api/search-hotels")
      .send({ city: "x" })
      .expect(400);
  });
  it("valid search and completed progress", async () => {
    const res = await request(server)
      .post("/api/search-hotels")
      .send({ ...fields, simulation: sim() })
      .expect(200);
    expect(res.body).toMatchObject({
      status: "success",
      best: { supplier: "A" },
    });
    const progress = await request(server)
      .get("/api/search-hotels/" + res.body.searchId)
      .expect(200);
    expect(progress.body.status).toBe("completed");
  });
  it("partial failure", async () =>
    expect(
      (
        await request(server)
          .post("/api/search-hotels")
          .send({ ...fields, simulation: sim({ behavior: "error" }) })
          .expect(200)
      ).body.best.supplier,
    ).toBe("B"));
  it("both fail with error HTTP status", async () => {
    await request(server)
      .post("/api/search-hotels")
      .send({
        ...fields,
        simulation: sim({ behavior: "error" }, { behavior: "error" }),
      })
      .expect(502);
  });
  it("no inventory returns explicit result", async () =>
    expect(
      (
        await request(server)
          .post("/api/search-hotels")
          .send({
            ...fields,
            simulation: sim({ behavior: "empty" }, { behavior: "empty" }),
          })
          .expect(200)
      ).body.message,
    ).toBe("No hotels found"));
  it("timeout fallback through API", async () =>
    expect(
      (
        await request(server)
          .post("/api/search-hotels")
          .send({ ...fields, simulation: sim({ behavior: "timeout" }) })
          .expect(200)
      ).body.outcomes[0].state,
    ).toBe("timed_out"));
  it("explicit cancellation via API and real cancelled state", async () => {
    const data = input(
      sim(
        { behavior: "delay", delayMs: 4000 },
        { behavior: "delay", delayMs: 4000 },
      ),
    );
    const result = request(server)
      .post("/api/search-hotels")
      .send(data)
      .then((r) => r);
    await until(
      () =>
        events(data.searchId, "A", "started").length === 1 &&
        events(data.searchId, "B", "started").length === 1,
    );
    const progress = await request(server)
      .get("/api/search-hotels/" + data.searchId)
      .expect(200);
    expect((progress.body as WorkflowProgress).suppliers.A.state).toBe(
      "running",
    );
    await request(server)
      .delete("/api/search-hotels/" + data.searchId)
      .expect(202);
    expect((await result).body.code).toBe("SEARCH_CANCELLED");
    await until(
      () =>
        events(data.searchId, "A", "aborted").length === 1 &&
        events(data.searchId, "B", "aborted").length === 1,
    );
  });
  it("concurrent searches isolated", async () => {
    const [a, b] = await Promise.all([
      request(server)
        .post("/api/search-hotels")
        .send({ ...fields, simulation: sim() })
        .expect(200),
      request(server)
        .post("/api/search-hotels")
        .send({
          ...fields,
          simulation: sim({ profile: "high" }, { profile: "low" }),
        })
        .expect(200),
    ]);
    expect(a.body.searchId).not.toBe(b.body.searchId);
    expect(a.body.best.supplier).toBe("A");
    expect(b.body.best.supplier).toBe("B");
  });

  it("duplicate search ID does not cancel the original execution", async () => {
    const data = input(
      sim(
        { behavior: "delay", delayMs: 800 },
        { behavior: "delay", delayMs: 800 },
      ),
    );
    const first = request(server)
      .post("/api/search-hotels")
      .send(data)
      .then((r) => r);
    await until(() => events(data.searchId, "A", "started").length === 1);
    await request(server).post("/api/search-hotels").send(data).expect(409);
    expect((await first).body.status).toBe("success");
  });
  it("rejects simulation when demo mode is disabled", async () => {
    const app = createApp({
      client: env.client,
      taskQueue: queue,
      demo: false,
      origin: "http://localhost:5173",
    });
    await request(app)
      .post("/api/search-hotels")
      .send({ ...fields, simulation: sim() })
      .expect(403);
  });
  it("disconnect cancels real workflow", async () => {
    const data = input(
      sim(
        { behavior: "delay", delayMs: 4000 },
        { behavior: "delay", delayMs: 4000 },
      ),
    );
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("address missing");
    const controller = new AbortController();
    const fetchResult = fetch(
      "http://127.0.0.1:" + addr.port + "/api/search-hotels",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: controller.signal,
      },
    ).catch(() => undefined);
    await until(
      () =>
        events(data.searchId, "A", "started").length === 1 &&
        events(data.searchId, "B", "started").length === 1,
    );
    controller.abort();
    await fetchResult;
    await until(
      () =>
        events(data.searchId, "A", "aborted").length === 1 &&
        events(data.searchId, "B", "aborted").length === 1,
    );
    const handle = env.client.workflow.getHandle(data.searchId);
    await expect(handle.result()).rejects.toThrow();
    expect((await handle.query<WorkflowProgress>(PROGRESS_QUERY)).status).toBe(
      "cancelled",
    );
  });
});
