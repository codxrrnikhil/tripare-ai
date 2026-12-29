import { TestWorkflowEnvironment } from "@temporalio/testing";
const env = await TestWorkflowEnvironment.createLocal({
  server: { port: 7233, ui: true, uiPort: 8233 },
});
console.info(
  "Temporal development server running at 127.0.0.1:7233. UI: http://localhost:8233",
);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await env.teardown();
  process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
const keepAlive = setInterval(() => {}, 60_000);
keepAlive.ref();
