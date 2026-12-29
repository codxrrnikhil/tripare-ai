import express from "express";
import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import {
  CancelledFailure,
  WorkflowExecutionAlreadyStartedError,
  WorkflowFailedError,
  WorkflowNotFoundError,
} from "@temporalio/client";
import type { Client, WorkflowHandle } from "@temporalio/client";
import { z } from "zod";
import pino from "pino";
import {
  normalSimulation,
  PROGRESS_QUERY,
  searchRequestSchema,
  WORKFLOW_TYPE,
} from "@staysync/contracts";
import type {
  ApiError,
  SearchResult,
  WorkflowInput,
  WorkflowProgress,
} from "@staysync/contracts";
import { supplierRouter } from "./suppliers";
import type { SupplierObservation } from "./suppliers";

export type AppOptions = {
  client: Client;
  taskQueue: string;
  demo: boolean;
  origin: string;
  observe?: (event: SupplierObservation) => void;
};
const idSchema = z.string().uuid();
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const fail = (res: Response, status: number, body: ApiError) =>
  res.status(status).json(body);

export function createApp(options: AppOptions) {
  const app = express();
  const pending = new Map<string, Promise<WorkflowHandle>>();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (req.headers.origin === options.origin) {
      res.setHeader("Access-Control-Allow-Origin", options.origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "staysync-api" });
  });
  app.get("/api/config", (_req, res) => {
    res.json({ demoEnabled: options.demo });
  });
  app.use(supplierRouter(options.demo, options.observe));
  const handleFor = async (searchId: string) =>
    pending.get(searchId) ?? options.client.workflow.getHandle(searchId);
  const cancel = async (searchId: string) =>
    options.client.withDeadline(Date.now() + 4000, async () =>
      (await handleFor(searchId)).cancel(),
    );

  app.post("/api/search-hotels", async (req, res) => {
    const validation = searchRequestSchema.safeParse(req.body);
    if (!validation.success) {
      fail(res, 400, {
        code: "INVALID_SEARCH",
        message: "Check your city and travel dates.",
        issues: validation.error.issues.map((i) => i.message),
      });
      return;
    }
    const { simulation, searchId: suppliedId, ...fields } = validation.data;
    if (simulation && !options.demo) {
      fail(res, 403, {
        code: "DEMO_DISABLED",
        message: "Simulation controls are disabled.",
      });
      return;
    }
    const searchId = suppliedId ?? randomUUID();
    if (pending.has(searchId)) {
      fail(res, 409, {
        code: "DUPLICATE_SEARCH",
        message: "This search ID is already in use.",
        searchId,
      });
      return;
    }
    const input: WorkflowInput = {
      searchId,
      ...fields,
      simulation: simulation ?? normalSimulation,
    };
    let ended = false;
    let ownedHandle: WorkflowHandle | undefined;
    // Never cancel an unrelated workflow on a duplicate-ID connection.
    const start = options.client.withDeadline(Date.now() + 4000, () =>
      options.client.workflow.start(WORKFLOW_TYPE, {
        taskQueue: options.taskQueue,
        workflowId: searchId,
        args: [input],
        workflowIdReusePolicy: "REJECT_DUPLICATE",
        workflowExecutionTimeout: "20 seconds",
      }),
    );
    pending.set(searchId, start);
    res.once("close", () => {
      if (!ended && !res.writableEnded) {
        void start
          .then((handle) =>
            options.client.withDeadline(Date.now() + 4000, () =>
              handle.cancel(),
            ),
          )
          .catch((error) =>
            logger.warn(
              { searchId, error: String(error) },
              "Disconnect cancellation unavailable",
            ),
          );
      }
    });
    try {
      ownedHandle = await start;
      logger.info({ searchId }, "Search workflow started");
      const result = (await ownedHandle.result()) as SearchResult;
      ended = true;
      if (!res.destroyed)
        res.status(result.status === "error" ? 502 : 200).json(result);
    } catch (error) {
      ended = true;
      if (res.destroyed) return;
      if (error instanceof WorkflowExecutionAlreadyStartedError) {
        fail(res, 409, {
          code: "DUPLICATE_SEARCH",
          message: "This search ID is already in use.",
          searchId,
        });
        return;
      }
      if (
        error instanceof WorkflowFailedError &&
        error.cause instanceof CancelledFailure
      ) {
        fail(res, 409, {
          code: "SEARCH_CANCELLED",
          message: "Search cancelled.",
          searchId,
        });
        return;
      }
      logger.error({ searchId, error: String(error) }, "Search unavailable");
      fail(res, 503, {
        code: "WORKFLOW_UNAVAILABLE",
        message:
          "Search service temporarily unavailable. Check Temporal and the worker.",
        searchId,
      });
    } finally {
      if (pending.get(searchId) === start) pending.delete(searchId);
    }
  });

  app.get("/api/search-hotels/:id", async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      fail(res, 400, { code: "INVALID_ID", message: "Invalid search ID" });
      return;
    }
    try {
      const handle = await handleFor(id.data);
      const progress = await options.client.withDeadline(
        Date.now() + 2000,
        () => handle.query<WorkflowProgress>(PROGRESS_QUERY),
      );
      // Pending activity attempts are observed from Temporal itself, not inferred from elapsed time.
      if (progress.status === "running") {
        try {
          const description = await options.client.withDeadline(
            Date.now() + 1000,
            () => handle.describe(),
          );
          for (const supplier of ["A", "B"] as const) {
            const activity = description.raw.pendingActivities?.find(
              (a) => a.activityId === "supplier-" + supplier,
            );
            if (
              progress.suppliers[supplier].state === "running" &&
              activity &&
              activity.attempt &&
              activity.attempt > 0
            ) {
              progress.suppliers[supplier].attempts = activity.attempt;
            }
          }
        } catch {
          /* Optional sampled telemetry: workflow query is still valid. */
        }
      }
      res.json(progress);
    } catch (error) {
      if (error instanceof WorkflowNotFoundError || pending.has(id.data)) {
        fail(res, 404, {
          code: "SEARCH_NOT_READY",
          message: "Search not ready yet",
        });
        return;
      }
      // Never report manufactured telemetry.
      fail(res, 503, {
        code: "PROGRESS_UNAVAILABLE",
        message: "Workflow progress temporarily unavailable",
      });
    }
  });

  app.delete("/api/search-hotels/:id", async (req, res) => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) {
      fail(res, 400, { code: "INVALID_ID", message: "Invalid search ID" });
      return;
    }
    try {
      await cancel(id.data);
      res
        .status(202)
        .json({ searchId: id.data, status: "cancellation_requested" });
    } catch (error) {
      if (error instanceof WorkflowNotFoundError) {
        fail(res, 404, {
          code: "SEARCH_NOT_FOUND",
          message: "Search not found",
        });
        return;
      }
      logger.warn(
        { searchId: id.data, error: String(error) },
        "Cancellation request failed",
      );
      fail(res, 503, {
        code: "CANCEL_UNAVAILABLE",
        message: "Unable to request cancellation. Please try again.",
      });
    }
  });
  app.use((_req, res) => {
    fail(res, 404, { code: "NOT_FOUND", message: "Endpoint not found" });
  });
  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (error instanceof SyntaxError) {
        fail(res, 400, { code: "INVALID_JSON", message: "Malformed JSON" });
        return;
      }
      logger.error({ error: String(error) }, "Unhandled API error");
      fail(res, 500, {
        code: "INTERNAL_ERROR",
        message: "Unexpected server error",
      });
    },
  );
  return app;
}
