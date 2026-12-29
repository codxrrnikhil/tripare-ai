import "dotenv/config";
import { NativeConnection, Worker } from "@temporalio/worker";
import { fileURLToPath } from "node:url";
import * as activities from "../../packages/temporal/activities";
import { TASK_QUEUE } from "../../packages/shared/contracts";

async function main() {
  const connection = await NativeConnection.connect({
    address: process.env.TEMPORAL_ADDRESS ?? "127.0.0.1:7233",
  });
  try {
    const worker = await Worker.create({
      connection,
      namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
      taskQueue: TASK_QUEUE,
      workflowsPath: fileURLToPath(
        new URL("../../packages/temporal/workflows.ts", import.meta.url),
      ),
      activities,
      maxHeartbeatThrottleInterval: "250 milliseconds",
      shutdownGraceTime: "10 seconds",
    });
    console.info(
      JSON.stringify({ event: "worker_ready", taskQueue: TASK_QUEUE }),
    );
    await worker.run();
  } finally {
    await connection.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
