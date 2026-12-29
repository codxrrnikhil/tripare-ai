import "dotenv/config";
import { Client, Connection } from "@temporalio/client";
import { createApp } from "./app";
import { resolve } from "node:path";

async function main() {
  const connection = await Connection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? "127.0.0.1:7233",
    connectTimeout: "5s",
  });
  const client = new Client({
    connection,
    namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
  });
  const app = createApp(client, {
    demoMode: process.env.DEMO_MODE === "true",
    staticDir: resolve("apps/web/dist"),
    health: () => connection.workflowService.getSystemInfo({}),
  });
  const port = Number(process.env.PORT ?? 4000);
  const server = app.listen(port, process.env.API_HOST ?? "127.0.0.1", () =>
    console.info(JSON.stringify({ event: "api_listening", port })),
  );
  const shutdown = () => {
    server.close(() => {
      void connection.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
