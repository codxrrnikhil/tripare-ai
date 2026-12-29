import { NativeConnection, Worker } from "@temporalio/worker";
import { createActivities } from "./activities";
import pino from "pino";

async function main() {
  const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
  const address = process.env.TEMPORAL_ADDRESS ?? "127.0.0.1:7233";
  const namespace = process.env.TEMPORAL_NAMESPACE ?? "default";
  const taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? "staysync-hotels";
  const connection = await NativeConnection.connect({ address });
  try {
    const worker = await Worker.create({
      connection,
      namespace,
      taskQueue,
      workflowsPath: require.resolve("./workflows"),
      activities: createActivities(
        process.env.SUPPLIER_BASE_URL ?? "http://127.0.0.1:3001",
      ),
    });
    logger.info({ address, namespace, taskQueue }, "Temporal worker online");
    // The SDK installs SIGINT/SIGTERM shutdown handlers in its runtime by default.
    await worker.run();
  } finally {
    await connection.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
