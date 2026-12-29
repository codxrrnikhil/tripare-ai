import express, { type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import {
  type Client,
  type WorkflowHandle,
  WorkflowNotFoundError,
  WorkflowExecutionAlreadyStartedError,
} from "@temporalio/client";
import { z } from "zod";
import {
  searchSchema,
  scenarioSchema,
  TASK_QUEUE,
  type SearchResponse,
  type ExecutionStatus,
  type SearchState,
} from "../../packages/shared/contracts";
import type { hotelSearch } from "../../packages/temporal/workflows";
import { suppliers } from "./suppliers";

const queryName = "searchState";
const uuid = z.uuid();
const idSchema = z
  .string()
  .startsWith("hotel-search-")
  .refine((id) => uuid.safeParse(id.slice(13)).success);
type Handle = WorkflowHandle<typeof hotelSearch>;
function httpCode(response: SearchResponse) {
  if (response.status === "CANCELLED") return 409;
  if (
    ["FAILED", "TERMINATED", "TIMED_OUT", "UNKNOWN"].includes(response.status)
  )
    return 502;
  return response.result?.kind === "unavailable" ? 502 : 200;
}
export async function readStatus(handle: Handle): Promise<SearchResponse> {
  const description = await handle.describe();
  const status = description.status.name as ExecutionStatus;
  const response: SearchResponse = { workflowId: handle.workflowId, status };
  // Query may be temporarily unavailable before the worker's first workflow task.
  if (
    status === "RUNNING" ||
    status === "COMPLETED" ||
    status === "CANCELLED"
  ) {
    try {
      response.state = await handle.query<SearchState>(queryName);
    } catch {
      /* describe is still authoritative */
    }
  }
  if (status === "COMPLETED") response.result = await handle.result();
  if (status === "CANCELLED") response.message = "Search cancelled.";
  if (status === "FAILED" || status === "TIMED_OUT" || status === "TERMINATED")
    response.message = "Search could not complete. Please retry.";
  return response;
}
export function createApp(
  client: Client,
  options: {
    demoMode: boolean;
    taskQueue?: string;
    staticDir?: string;
    health?: () => Promise<unknown>;
  },
) {
  const app = express();
  const taskQueue = options.taskQueue ?? TASK_QUEUE;
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.get("/api/health", async (_req, res) => {
    try {
      if (options.health) await options.health();
      res.json({ status: "ok", demoMode: options.demoMode });
    } catch {
      res
        .status(503)
        .json({ status: "unavailable", demoMode: options.demoMode });
    }
  });
  app.use(suppliers(options.demoMode));
  app.post("/api/search-hotels", async (req, res) => {
    const parsed = searchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        message: "Invalid search details.",
        errors: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
      return;
    }
    const requested = req.get("x-demo-scenario") ?? "normal";
    const scenario = scenarioSchema.safeParse(requested);
    if (!scenario.success || (!options.demoMode && requested !== "normal")) {
      res.status(400).json({ message: "Scenario lab is disabled or invalid" });
      return;
    }
    const suppliedKey = req.get("idempotency-key");
    if (suppliedKey && !uuid.safeParse(suppliedKey).success) {
      res.status(400).json({ message: "Invalid idempotency key" });
      return;
    }
    const workflowId = "hotel-search-" + (suppliedKey ?? randomUUID());
    let handle: Handle;
    try {
      handle = (await client.workflow.start("hotelSearch", {
        taskQueue,
        workflowId,
        args: [{ search: parsed.data, scenario: scenario.data }],
        workflowIdReusePolicy: "REJECT_DUPLICATE",
        workflowExecutionTimeout: "30 seconds",
      })) as Handle;
    } catch (error) {
      if (error instanceof WorkflowExecutionAlreadyStartedError) {
        res.status(409).json({
          workflowId,
          message:
            "Search ID already exists. Check its status or start a new search.",
        });
        return;
      }
      throw error;
    }
    console.info(
      JSON.stringify({
        event: "search_started",
        workflowId,
        scenario: scenario.data,
      }),
    );
    res.setHeader("Location", "/api/search-hotels/" + workflowId);
    if (req.query.async === "true") {
      res
        .status(202)
        .json({ workflowId, status: "RUNNING" } satisfies SearchResponse);
      return;
    }
    const onClose = () => {
      if (!res.writableEnded) void handle.cancel().catch(() => undefined);
    };
    res.once("close", onClose);
    if (res.destroyed) onClose();
    try {
      try {
        await handle.result();
      } catch {
        /* describe captures the terminal state */
      }
      const response = await readStatus(handle);
      if (!res.destroyed) res.status(httpCode(response)).json(response);
    } finally {
      res.off("close", onClose);
    }
  });
  app.get("/api/search-hotels/:id", async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ message: "Invalid workflow ID" });
      return;
    }
    res.json(
      await readStatus(client.workflow.getHandle<typeof hotelSearch>(id.data)),
    );
  });
  app.delete("/api/search-hotels/:id", async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ message: "Invalid workflow ID" });
      return;
    }
    const handle = client.workflow.getHandle<typeof hotelSearch>(id.data);
    const description = await handle.describe();
    if (description.status.name !== "RUNNING") {
      res.json(await readStatus(handle));
      return;
    }
    await handle.cancel();
    console.info(
      JSON.stringify({ event: "cancellation_requested", workflowId: id.data }),
    );
    res.status(202).json({
      workflowId: id.data,
      status: "RUNNING",
      message: "Cancellation requested.",
    });
  });
  if (options.staticDir)
    app.use(
      express.static(options.staticDir, {
        setHeaders: (r) => r.removeHeader("Cache-Control"),
      }),
    );
  app.use((_req, res) => {
    res.status(404).json({ message: "Not found" });
  });
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (res.headersSent) {
      _next(err);
      return;
    }
    if (err instanceof WorkflowNotFoundError) {
      res.status(404).json({ message: "Search not found" });
      return;
    }
    if (
      err &&
      typeof err === "object" &&
      "status" in err &&
      err.status === 413
    ) {
      res.status(413).json({ message: "Request body exceeds the size limit" });
      return;
    }
    if (err instanceof SyntaxError && "status" in err && err.status === 400) {
      res.status(400).json({ message: "Invalid JSON" });
      return;
    }
    console.error(
      JSON.stringify({
        event: "api_error",
        name: err instanceof Error ? err.name : "UnknownError",
      }),
    );
    res
      .status(503)
      .json({ message: "Search service is unavailable. Please try again." });
  };
  app.use(errors);
  return app;
}
