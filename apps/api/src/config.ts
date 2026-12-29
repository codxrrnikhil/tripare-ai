export function readConfig() {
  const port = Number(process.env.API_PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("API_PORT must be a valid TCP port");
  return {
    port,
    host: process.env.HOST ?? "127.0.0.1",
    address: process.env.TEMPORAL_ADDRESS ?? "127.0.0.1:7233",
    namespace: process.env.TEMPORAL_NAMESPACE ?? "default",
    taskQueue: process.env.TEMPORAL_TASK_QUEUE ?? "staysync-hotels",
    demo: process.env.DEMO_MODE === "true",
    origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  };
}
