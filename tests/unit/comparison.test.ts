import { describe, expect, it } from "vitest";
import { compareRates } from "@staysync/core";
import {
  hotelListSchema,
  searchRequestSchema,
} from "../../packages/contracts/src/index";
import type {
  Supplier,
  SupplierOutcome,
} from "../../packages/contracts/src/index";
const success = (
  supplier: Supplier,
  price: number,
  hotelId = "grove",
): SupplierOutcome => ({
  supplier,
  state: "success",
  hotels: [{ hotelId, name: "Grove", price }],
  attempts: 1,
});
const empty = (supplier: Supplier): SupplierOutcome => ({
  supplier,
  state: "empty",
  hotels: [],
  attempts: 1,
});
const failed = (supplier: Supplier): SupplierOutcome => ({
  supplier,
  state: "failed",
  message: "failure",
});
describe("deterministic comparison", () => {
  it("A cheaper", () =>
    expect(compareRates([success("A", 100), success("B", 200)])).toMatchObject({
      status: "success",
      best: { supplier: "A" },
      savings: { amount: 100, percent: 50 },
    }));
  it("B cheaper", () =>
    expect(compareRates([success("A", 200), success("B", 100)])).toMatchObject({
      status: "success",
      best: { supplier: "B" },
    }));
  it("ties prefer A independent of order", () =>
    expect(compareRates([success("B", 100), success("A", 100)])).toMatchObject({
      best: { supplier: "A" },
      savings: null,
    }));
  it("one fails", () =>
    expect(compareRates([failed("A"), success("B", 200)])).toMatchObject({
      status: "success",
      best: { supplier: "B" },
    }));
  it("both fail", () =>
    expect(compareRates([failed("A"), failed("B")])).toMatchObject({
      status: "error",
    }));
  it("one empty", () =>
    expect(compareRates([empty("A"), success("B", 200)])).toMatchObject({
      status: "success",
    }));
  it("both empty", () =>
    expect(compareRates([empty("A"), empty("B")])).toEqual({
      status: "no_hotels",
      message: "No hotels found",
    }));
  it("mixed empty and failure is not definitive no inventory", () =>
    expect(compareRates([empty("A"), failed("B")])).toMatchObject({
      status: "error",
    }));
  it("does not claim savings for different hotel IDs", () =>
    expect(
      compareRates([success("A", 100, "a"), success("B", 200, "b")]),
    ).toMatchObject({ savings: null }));
  it("uses deterministic secondary tie break and sorts all offers", () => {
    const a: SupplierOutcome = {
      supplier: "A",
      state: "success",
      attempts: 1,
      hotels: [
        { hotelId: "z", name: "Z", price: 100 },
        { hotelId: "a", name: "A", price: 100 },
      ],
    };
    expect(compareRates([a, empty("B")])).toMatchObject({
      best: { hotelId: "a" },
    });
  });
});
describe("validation", () => {
  const valid = {
    city: "New Delhi",
    checkIn: "2030-05-01",
    checkOut: "2030-05-03",
  };
  it("accepts valid input", () =>
    expect(searchRequestSchema.safeParse(valid).success).toBe(true));
  for (const checkIn of ["2030-02-30", "2030-13-01", "2030-05-04", "x"])
    it("rejects invalid date " + checkIn, () =>
      expect(searchRequestSchema.safeParse({ ...valid, checkIn }).success).toBe(
        false,
      ),
    );
  it("rejects same-day dates", () =>
    expect(
      searchRequestSchema.safeParse({ ...valid, checkOut: valid.checkIn })
        .success,
    ).toBe(false));
  it("rejects invalid city", () =>
    expect(
      searchRequestSchema.safeParse({ ...valid, city: "<script>" }).success,
    ).toBe(false));
  for (const price of [-1, 0, 1.5, Infinity, "100"])
    it("rejects invalid price " + price, () =>
      expect(
        hotelListSchema.safeParse([{ hotelId: "a", name: "a", price }]).success,
      ).toBe(false),
    );
  it("rejects malformed hotel payload", () =>
    expect(
      hotelListSchema.safeParse([{ hotelId: "a", price: 100 }]).success,
    ).toBe(false));
});
