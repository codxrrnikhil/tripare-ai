import { resolve } from "node:path";
import { startHarness } from "./harness";
const harness = await startHarness({
  port: 4173,
  staticDir: resolve("apps/web/dist"),
});
console.info("StaySync E2E server ready on http://127.0.0.1:4173");
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await harness.stop();
  process.exit(0);
}
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
