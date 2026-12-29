import { describe, it, expect } from "vitest";
import { compareRates } from "../packages/shared/compare";
import {
  searchSchema,
  hotelsSchema,
  type Scenario,
  type Supplier,
  type SupplierReport,
} from "../packages/shared/contracts";
import { fixtureOutcome, supplierPlan } from "../packages/shared/scenarios";

const report = (
  scenario: Scenario,
  supplier: Supplier,
  attempt = 1,
): SupplierReport => {
  const p = fixtureOutcome(scenario, supplier, attempt);
  return {
    supplier,
    hotels: p.fails || p.delayMs > 5000 ? [] : p.hotels,
    status:
      p.delayMs > 5000
        ? "timed_out"
        : p.fails
          ? "failed"
          : p.hotels.length
            ? "success"
            : "empty",
  };
};
const decision = (scenario: Scenario) =>
  compareRates([report(scenario, "A"), report(scenario, "B")]);
describe("Scenario decision rules / deterministic fixture unit tests", () => {
  it.each([
    ["S01", "A"],
    ["S02", "B"],
    ["S03", "A"],
    ["S04", "B"],
    ["S06", "B"],
    ["S08", "B"],
  ] as const)("%s selects %s", (scenario, winner) => {
    expect(decision(scenario)).toMatchObject({
      kind: "success",
      best: { supplier: winner },
    });
  });
  it("S05 no available rates after both failures", () =>
    expect(decision("S05")).toMatchObject({ kind: "unavailable" }));
  it("S07 both empty", () =>
    expect(decision("S07")).toEqual({
      kind: "empty",
      message: "No hotels found",
    }));
  it("S09 exactly two transient failures; succeeds on third and wins", () => {
    expect(fixtureOutcome("S09", "A", 1).fails).toBe(true);
    expect(fixtureOutcome("S09", "A", 2).fails).toBe(true);
    expect(fixtureOutcome("S09", "A", 3).fails).toBe(false);
    expect(
      compareRates([report("S09", "A", 3), report("S09", "B")]),
    ).toMatchObject({ kind: "success", best: { supplier: "A" } });
  });
  it("S10 fixture provides a cancellation window for both suppliers and no false result after cancel", () => {
    expect(supplierPlan("S10", "A").delayMs).toBeGreaterThan(1000);
    expect(supplierPlan("S10", "B").delayMs).toBeGreaterThan(1000);
    expect(
      compareRates([
        { supplier: "A", status: "cancelled", hotels: [] },
        { supplier: "B", status: "cancelled", hotels: [] },
      ]).kind,
    ).not.toBe("success");
  });
  it("reverse failure and partial empty/failure", () => {
    expect(decision("reverse-failure")).toMatchObject({
      kind: "success",
      best: { supplier: "A" },
      partial: true,
    });
    expect(decision("empty-failure").kind).toBe("unavailable");
  });
  it("both timeout", () =>
    expect(decision("both-timeout").kind).toBe("unavailable"));
  it("same supplier non-locale deterministic tie", () => {
    expect(
      compareRates([
        {
          supplier: "A",
          status: "success",
          hotels: [
            { hotelId: "z", name: "Z", price: 100 },
            { hotelId: "a", name: "A", price: 100 },
          ],
        },
      ]),
    ).toMatchObject({ kind: "success", best: { hotelId: "a" } });
  });
});
describe("Input and supplier validation", () => {
  const valid = {
    city: "  Goa  ",
    checkIn: "2027-01-10",
    checkOut: "2027-01-11",
  };
  it("valid dates and trims city", () =>
    expect(searchSchema.parse(valid).city).toBe("Goa"));
  it.each([
    { city: "" },
    { city: undefined },
    { checkOut: "2027-01-09" },
    { checkOut: "2027-01-10" },
    { checkIn: "2027-02-30" },
    { checkIn: "tomorrow" },
  ])("reject invalid search %j", (patch) =>
    expect(searchSchema.safeParse({ ...valid, ...patch }).success).toBe(false),
  );
  it.each([-1, 0, NaN, Infinity, "123"])("rejects bad price %j", (price) =>
    expect(
      hotelsSchema.safeParse([{ hotelId: "1", name: "Hotel", price }]).success,
    ).toBe(false),
  );
  it("rejects malformed inventory", () =>
    expect(hotelsSchema.safeParse({ hotels: [] }).success).toBe(false));
});

import { MockActivityEnvironment } from "@temporalio/testing";
import { vi } from "vitest";
import { fetchSupplier } from "../packages/temporal/activities";
it("S10 activity passes the actual cancellation signal to the HTTP request", async () => {
  const env = new MockActivityEnvironment();
  let signal: AbortSignal | null | undefined;
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(
    (_url, options) =>
      new Promise((_resolve, reject) => {
        signal = options?.signal;
        signal?.addEventListener("abort", () => reject(signal?.reason), {
          once: true,
        });
      }),
  );
  try {
    const pending = env.run(fetchSupplier, "A", {
      scenario: "S10",
      search: { city: "Goa", checkIn: "2027-01-10", checkOut: "2027-01-12" },
    });
    await vi.waitFor(() => expect(signal).toBeDefined());
    env.cancel();
    await expect(pending).rejects.toThrow();
    expect(signal?.aborted).toBe(true);
  } finally {
    spy.mockRestore();
  }
});
