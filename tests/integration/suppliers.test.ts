import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { supplierRouter } from "../../apps/api/src/suppliers";
const app = express().use(supplierRouter(true));
const query = {
  city: "Delhi",
  checkIn: "2030-06-01",
  checkOut: "2030-06-05",
  delayMs: 0,
};
describe("mock supplier HTTP APIs", () => {
  it("returns exact required hotel shape for both", async () => {
    for (const supplier of ["A", "B"]) {
      const res = await request(app)
        .get("/supplier" + supplier + "/hotels")
        .query(query)
        .expect(200);
      expect(res.body[0]).toEqual({
        hotelId: "delhi-courtyard",
        name: "Marigold Courtyard • Delhi",
        price: supplier === "A" ? 3900 : 4500,
      });
    }
  });
  it("empty response", async () =>
    expect(
      (
        await request(app)
          .get("/supplierA/hotels")
          .query({ ...query, behavior: "empty" })
          .expect(200)
      ).body,
    ).toEqual([]));
  it("server failure", async () => {
    await request(app)
      .get("/supplierA/hotels")
      .query({ ...query, behavior: "error" })
      .expect(500);
  });
  it("fail twice then succeed with attempt-specific input", async () => {
    for (const i of [1, 2, 3])
      await request(app)
        .get("/supplierA/hotels")
        .query({ ...query, behavior: "retry" })
        .set("x-attempt", String(i))
        .expect(i < 3 ? 500 : 200);
  });
  it("delay actually waits", async () => {
    const start = Date.now();
    await request(app)
      .get("/supplierB/hotels")
      .query({ ...query, behavior: "delay", delayMs: 150 })
      .expect(200);
    expect(Date.now() - start).toBeGreaterThanOrEqual(140);
  });
  it("timeout mock exceeds five seconds", async () => {
    const start = Date.now();
    await request(app)
      .get("/supplierA/hotels")
      .query({ ...query, behavior: "timeout" })
      .expect(200);
    expect(Date.now() - start).toBeGreaterThanOrEqual(6900);
  });
  it("concurrent requests isolate attempts and prices", async () => {
    const [a, b] = await Promise.all([
      request(app)
        .get("/supplierA/hotels")
        .query({ ...query, behavior: "retry", profile: "low" })
        .set("x-attempt", "3")
        .expect(200),
      request(app)
        .get("/supplierA/hotels")
        .query({ ...query, behavior: "retry", profile: "high" })
        .set("x-attempt", "1")
        .expect(500),
    ]);
    expect(a.body[0].price).toBe(3690);
    expect(b.body.code).toBe("MOCK_SUPPLIER_ERROR");
  });
  it("rejects invalid parameters", async () => {
    await request(app)
      .get("/supplierA/hotels")
      .query({ ...query, delayMs: 99999 })
      .expect(400);
  });
  it("demo mode off rejects customized behavior", async () => {
    await request(express().use(supplierRouter(false)))
      .get("/supplierA/hotels")
      .query({ ...query, behavior: "error" })
      .expect(403);
  });
});

describe("destination-specific inventory", () => {
  const cities = [
    ["Mumbai", "Harbour Finch • Mumbai", 6800, 6200],
    ["Delhi", "Marigold Courtyard • Delhi", 3900, 4500],
    ["Pune", "Hillfinch House • Pune", 3650, 3420],
    ["Banglore", "Orchid Nook • Bangalore", 5450, 4900],
    ["Goa", "The Grove • Goa", 4290, 5190],
    ["Chennai", "Coral Court • Chennai", 4550, 5100],
    ["Hyderabad", "Deccan Lantern • Hyderabad", 4870, 4380],
    ["Jaipur", "Rose Jharokha • Jaipur", 3200, 3800],
    ["Udaipur", "Lake Lantern • Udaipur", 2940, 3540],
    ["Bathinda", "Mustard Trail Inn • Bathinda", 2180, 1950],
  ] as const;

  it.each(cities)(
    "%s returns its own hotels and fixed prices for any valid dates",
    async (city, name, aPrice, bPrice) => {
      const get = (supplier: "A" | "B", dates = query) =>
        request(app)
          .get("/supplier" + supplier + "/hotels")
          .query({ ...dates, city })
          .expect(200);
      const [a, b, laterA, laterB] = await Promise.all([
        get("A"),
        get("B"),
        get("A", { ...query, checkIn: "2031-12-01", checkOut: "2031-12-09" }),
        get("B", { ...query, checkIn: "2031-12-01", checkOut: "2031-12-09" }),
      ]);
      expect(a.body).toHaveLength(3);
      expect(b.body).toHaveLength(3);
      expect(a.body[0]).toMatchObject({ name, price: aPrice });
      expect(b.body[0]).toMatchObject({ name, price: bPrice });
      expect(
        a.body.map((h: { hotelId: string; name: string }) => [
          h.hotelId,
          h.name,
        ]),
      ).toEqual(
        b.body.map((h: { hotelId: string; name: string }) => [
          h.hotelId,
          h.name,
        ]),
      );
      expect(laterA.body).toEqual(a.body);
      expect(laterB.body).toEqual(b.body);
    },
  );

  it("accepts Banglore, Bangalore, Bengaluru and case-insensitive city spellings", async () => {
    const responses = await Promise.all(
      ["Banglore", "Bangalore", "BENGALURU", "  banglore  "].map((city) =>
        request(app)
          .get("/supplierA/hotels")
          .query({ ...query, city })
          .expect(200),
      ),
    );
    for (const response of responses)
      expect(response.body).toEqual(responses[0]?.body);
  });

  it("keeps fixed scenario price profiles and corresponding hotel identity for B-win cities", async () => {
    for (const [profile, expected] of [
      ["low", 3690],
      ["equal", 4590],
      ["high", 6290],
    ] as const) {
      const [a, b] = await Promise.all(
        ["A", "B"].map((supplier) =>
          request(app)
            .get("/supplier" + supplier + "/hotels")
            .query({ ...query, city: "Mumbai", profile })
            .expect(200),
        ),
      );
      expect(a?.body).toEqual(b?.body);
      expect(a?.body[0]).toMatchObject({
        name: "Harbour Finch • Mumbai",
        price: expected,
      });
    }
  });
  it("retains generic fallback for cities outside the fixture catalog", async () => {
    const res = await request(app)
      .get("/supplierA/hotels")
      .query({ ...query, city: "Shimla" })
      .expect(200);
    expect(res.body[0]).toMatchObject({
      hotelId: "grove",
      name: "The Grove • Shimla",
      price: 4290,
    });
  });
});
