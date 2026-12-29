import { Client, Connection } from "@temporalio/client";
import pino from "pino";
import { createApp } from "./app";
import { readConfig } from "./config";
const config = readConfig();
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const connection = Connection.lazy({
  address: config.address,
  connectTimeout: "4 seconds",
});
const client = new Client({ connection, namespace: config.namespace });
const app = createApp({
  client,
  taskQueue: config.taskQueue,
  demo: config.demo,
  origin: config.origin,
});
const server = app.listen(config.port, config.host, () =>
  logger.info(
    { port: config.port, host: config.host, demo: config.demo },
    "API listening",
  ),
);
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  server.close(() => {
    void connection
      .close()
      .catch((error: unknown) =>
        logger.error({ error: String(error) }, "Connection close failed"),
      );
  });
  server.closeAllConnections();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
