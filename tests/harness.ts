import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { createApp } from "../apps/api/app";
import * as activities from "../packages/temporal/activities";
import type { AddressInfo } from "node:net";

export const search = {
  city: "Goa",
  checkIn: "2027-01-10",
  checkOut: "2027-01-12",
};
export async function startHarness(
  options: { port?: number; staticDir?: string } = {},
) {
  const env = await TestWorkflowEnvironment.createLocal();
  const taskQueue = "test-" + randomUUID();
  const app = createApp(env.client, {
    demoMode: true,
    taskQueue,
    staticDir: options.staticDir,
  });
  const requests: {
    path: string;
    workflowId: string;
    attempt: number;
    started: number;
    ended?: number;
    aborted?: boolean;
  }[] = [];
  const server = createServer((req, res) => {
    if (req.url?.startsWith("/supplier")) {
      const url = new URL(req.url, "http://localhost");
      const event = {
        path: url.pathname,
        workflowId: String(req.headers["x-workflow-id"] ?? ""),
        attempt: Number(url.searchParams.get("attempt")),
        started: Date.now(),
      } as (typeof requests)[number];
      requests.push(event);
      res.once("close", () => {
        event.ended = Date.now();
        event.aborted = !res.writableEnded;
      });
    }
    app(req, res);
  });
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 0, "127.0.0.1", resolve),
  );
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const previous = process.env.SUPPLIER_BASE_URL;
  process.env.SUPPLIER_BASE_URL = base;
  let worker: Worker | undefined;
  let running: Promise<void> | undefined;
  try {
    worker = await Worker.create({
      connection: env.nativeConnection,
      taskQueue,
      activities,
      workflowsPath: fileURLToPath(
        new URL("../packages/temporal/workflows.ts", import.meta.url),
      ),
      maxHeartbeatThrottleInterval: "250 milliseconds",
    });
    running = worker.run();
  } catch (error) {
    await closeServer(server);
    await env.teardown();
    throw error;
  }
  const stop = async () => {
    try {
      worker.shutdown();
      await running;
    } finally {
      await closeServer(server);
      await env.teardown();
      if (previous === undefined) delete process.env.SUPPLIER_BASE_URL;
      else process.env.SUPPLIER_BASE_URL = previous;
    }
  };
  return { env, taskQueue, base, requests, stop };
}
async function closeServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((e) => (e ? reject(e) : resolve()));
    server.closeAllConnections();
  });
}
export async function waitFor(
  check: () => boolean | Promise<boolean>,
  timeout = 5000,
) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("Condition was not met in " + timeout + " ms");
}
