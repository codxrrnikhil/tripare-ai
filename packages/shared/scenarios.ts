import type { Hotel, Scenario, Supplier } from "./contracts";

type Plan = {
  delayMs: number;
  hotels: Hotel[];
  failThroughAttempt: number;
  malformed?: unknown;
};
const inventory = (price: number): Hotel[] => [
  { hotelId: "harbor-house", name: "Harbor House Hotel", price },
  { hotelId: "olive-grove", name: "The Olive Grove", price: price + 1250 },
  { hotelId: "azure-residency", name: "Azure Residency", price: price + 2350 },
];
export function supplierPlan(scenario: Scenario, supplier: Supplier): Plan {
  const plan: Plan = {
    delayMs: supplier === "A" ? 650 : 1050,
    hotels: inventory(supplier === "A" ? 6400 : 7200),
    failThroughAttempt: 0,
  };
  switch (scenario) {
    case "S02":
      plan.hotels = inventory(supplier === "A" ? 7900 : 5900);
      break;
    case "S03":
      plan.hotels = inventory(6400);
      break;
    case "S04":
      if (supplier === "A") plan.failThroughAttempt = 99;
      break;
    case "S05":
      plan.failThroughAttempt = 99;
      break;
    case "S06":
      if (supplier === "A") plan.hotels = [];
      break;
    case "S07":
      plan.hotels = [];
      break;
    case "S08":
      if (supplier === "A") plan.delayMs = 8500;
      break;
    case "S09":
      if (supplier === "A") {
        plan.failThroughAttempt = 2;
        plan.delayMs = 250;
      }
      break;
    case "S10":
      plan.delayMs = 4000;
      break;
    case "both-timeout":
      plan.delayMs = 8500;
      break;
    case "reverse-failure":
      if (supplier === "B") plan.failThroughAttempt = 99;
      break;
    case "empty-failure":
      if (supplier === "A") plan.hotels = [];
      else plan.failThroughAttempt = 99;
      break;
    case "malformed":
      if (supplier === "A") plan.malformed = { hotels: "bad" };
      break;
    case "invalid-price":
      if (supplier === "A")
        plan.malformed = [{ hotelId: "bad", name: "Bad rate", price: -100 }];
      break;
  }
  return plan;
}
export function fixtureOutcome(
  scenario: Scenario,
  supplier: Supplier,
  attempt: number,
) {
  const plan = supplierPlan(scenario, supplier);
  return { ...plan, fails: attempt <= plan.failThroughAttempt };
}
export const LAB_SCENARIOS: {
  id: Scenario;
  label: string;
  expectation: string;
}[] = [
  { id: "S01", label: "A has lower rates", expectation: "Supplier A wins" },
  { id: "S02", label: "B has lower rates", expectation: "Supplier B wins" },
  { id: "S03", label: "Equal rates", expectation: "Supplier A wins the tie" },
  {
    id: "S04",
    label: "Supplier A fails",
    expectation: "B returns a valid rate",
  },
  {
    id: "S05",
    label: "Both suppliers fail",
    expectation: "Clear unavailable error",
  },
  {
    id: "S06",
    label: "One supplier empty",
    expectation: "Use the available result",
  },
  { id: "S07", label: "Both suppliers empty", expectation: "No hotels found" },
  {
    id: "S08",
    label: "Slow supplier (>5s)",
    expectation: "Cancel A; return B",
  },
  {
    id: "S09",
    label: "Two transient errors",
    expectation: "A succeeds on attempt 3",
  },
  {
    id: "S10",
    label: "Cancel mid-search",
    expectation: "Start, then press Cancel search",
  },
];
