import { TestWorkflowEnvironment } from "@temporalio/testing";

async function main() {
  const env = await TestWorkflowEnvironment.createLocal({
    server: {
      ip: "127.0.0.1",
      port: 7233,
      ui: true,
      uiPort: 8233,
      startupTimeout: "30 seconds",
    },
  });
  console.log(
    "Temporal dev server: " + env.address + " | UI: http://localhost:8233",
  );
  console.log("Press Ctrl+C to stop. Development only; data is ephemeral.");
  // The SDK child and native handles may be unreferenced; a pending Promise alone does not keep Node alive.
  const keepAlive = setInterval(() => undefined, 60000);
  try {
    await new Promise<void>((resolve) => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
    });
  } finally {
    clearInterval(keepAlive);
    await env.teardown();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
