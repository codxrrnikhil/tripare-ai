import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { resolve } from "node:path";
import { createApp } from "../apps/api/src/app";
import { createActivities } from "../apps/worker/src/activities";

async function main() {
  const env = await TestWorkflowEnvironment.createLocal();
  const port = Number(process.env.E2E_API_PORT ?? 3101);
  const queue = "staysync-browser-test";
  const worker = await Worker.create({
    connection: env.nativeConnection,
    taskQueue: queue,
    workflowsPath: resolve("apps/worker/src/workflows.ts"),
    activities: createActivities("http://127.0.0.1:" + port),
  });
  const app = createApp({
    client: env.client,
    taskQueue: queue,
    demo: true,
    origin: "http://127.0.0.1:5173",
  });
  const server = app.listen(port, "127.0.0.1", () =>
    console.log("Real Temporal E2E API ready on " + port),
  );
  await worker.run();
  server.closeAllConnections();
  await new Promise<void>((r) => server.close(() => r()));
  await env.teardown();
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
