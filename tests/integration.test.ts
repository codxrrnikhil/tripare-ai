import { beforeAll, afterAll, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { startHarness, search, waitFor } from "./harness";
import type { SearchResponse } from "../packages/shared/contracts";
let h: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  h = await startHarness();
}, 120000);
afterAll(async () => {
  await h?.stop();
}, 30000);
function post(
  body: unknown,
  scenario = "normal",
  async = true,
  id = randomUUID(),
) {
  return fetch(h.base + "/api/search-hotels" + (async ? "?async=true" : ""), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-demo-scenario": scenario,
      "idempotency-key": id,
    },
    body: JSON.stringify(body),
  });
}
async function status(id: string): Promise<SearchResponse> {
  return fetch(h.base + "/api/search-hotels/" + id).then((r) => r.json());
}
it("health and required POST returns the best result synchronously", async () => {
  expect((await fetch(h.base + "/api/health")).status).toBe(200);
  const r = await post(search, "S02", false);
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({
    status: "COMPLETED",
    result: {
      kind: "success",
      best: { supplier: "B", name: "Harbor House Hotel", price: 5900 },
    },
  });
}, 20000);
it("invalid request and malformed dates produce 400", async () => {
  expect((await post({ ...search, checkOut: search.checkIn })).status).toBe(
    400,
  );
  expect((await post({ ...search, city: "" })).status).toBe(400);
  expect((await post({})).status).toBe(400);
});
it("duplicate key rejected, asynchronous status returns actual result", async () => {
  const id = randomUUID();
  const r = await post(search, "S03", true, id);
  expect(r.status).toBe(202);
  const { workflowId } = (await r.json()) as SearchResponse;
  expect((await post(search, "S03", true, id)).status).toBe(409);
  await waitFor(
    async () => (await status(workflowId)).status === "COMPLETED",
    10000,
  );
  expect(await status(workflowId)).toMatchObject({
    result: { kind: "success", best: { supplier: "A" } },
  });
}, 20000);
it("both failed returns HTTP 502 domain result", async () => {
  const r = await post(search, "S05", false);
  expect(r.status).toBe(502);
  expect(await r.json()).toMatchObject({ result: { kind: "unavailable" } });
}, 20000);
it("cancel API actually stops Temporal workflow mid-request", async () => {
  const r = await post(search, "S10");
  const { workflowId } = (await r.json()) as SearchResponse;
  await waitFor(
    () =>
      h.requests.filter((req) => req.workflowId === workflowId).length === 2,
  );
  expect(
    (
      await fetch(h.base + "/api/search-hotels/" + workflowId, {
        method: "DELETE",
      })
    ).status,
  ).toBe(202);
  await waitFor(
    async () => (await status(workflowId)).status === "CANCELLED",
    10000,
  );
  expect(await status(workflowId)).toMatchObject({ status: "CANCELLED" });
}, 20000);
it("supplier endpoints return expected schema, errors and empties", async () => {
  const q = new URLSearchParams({ ...search, scenario: "S07" });
  const r = await fetch(h.base + "/supplierA/hotels?" + q);
  expect(await r.json()).toEqual([]);
  q.set("scenario", "S04");
  expect((await fetch(h.base + "/supplierA/hotels?" + q)).status).toBe(500);
  q.set("scenario", "S01");
  expect(
    await fetch(h.base + "/supplierB/hotels?" + q).then((r) => r.json()),
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        hotelId: expect.any(String),
        name: expect.any(String),
        price: expect.any(Number),
      }),
    ]),
  );
}, 20000);
