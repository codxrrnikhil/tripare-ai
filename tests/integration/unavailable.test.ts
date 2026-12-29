import { describe, expect, it } from "vitest";
import { Client, Connection } from "@temporalio/client";
import request from "supertest";
import { createServer } from "node:net";
import { createApp } from "../../apps/api/src/app";

describe("API resilience when infrastructure is down", () => {
  it("liveness stays available and search returns a bounded clear 503", async () => {
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
    const address = probe.address();
    if (!address || typeof address === "string")
      throw new Error("missing port");
    const port = address.port;
    await new Promise<void>((r) => probe.close(() => r()));
    const connection = Connection.lazy({
      address: "127.0.0.1:" + port,
      connectTimeout: "500 milliseconds",
    });
    try {
      const app = createApp({
        client: new Client({ connection }),
        taskQueue: "unavailable",
        demo: false,
        origin: "http://localhost:5173",
      });
      await request(app).get("/api/health").expect(200);
      const response = await request(app)
        .post("/api/search-hotels")
        .send({ city: "Goa", checkIn: "2030-05-01", checkOut: "2030-05-03" })
        .expect(503);
      expect(response.body.code).toBe("WORKFLOW_UNAVAILABLE");
    } finally {
      await connection.close();
    }
  });
});
