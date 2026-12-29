import { normalSimulation } from "@staysync/contracts";
import type {
  Simulation,
  SimulationRule,
  SearchResult,
} from "@staysync/contracts";

const config = (
  a: Partial<SimulationRule> = {},
  b: Partial<SimulationRule> = {},
): Simulation => ({
  A: { ...normalSimulation.A, ...a },
  B: { ...normalSimulation.B, ...b },
});
export type Scenario = {
  id: number;
  name: string;
  description: string;
  expected: string;
  simulation: Simulation;
  matches: (r: SearchResult | null, status: string) => boolean;
};
export const scenarios: Scenario[] = [
  {
    id: 1,
    name: "Supplier A wins",
    description: "Both suppliers respond. A returns the lower rate.",
    expected: "Supplier A selected",
    simulation: config({ profile: "low" }, { profile: "high" }),
    matches: (r) => r?.status === "success" && r.best.supplier === "A",
  },
  {
    id: 2,
    name: "Supplier B wins",
    description: "Reverse the price advantage.",
    expected: "Supplier B selected",
    simulation: config({ profile: "high" }, { profile: "low" }),
    matches: (r) => r?.status === "success" && r.best.supplier === "B",
  },
  {
    id: 3,
    name: "Equal prices",
    description: "Identical rates, deterministic winner.",
    expected: "Supplier A selected",
    simulation: config({ profile: "equal" }, { profile: "equal" }),
    matches: (r) => r?.status === "success" && r.best.supplier === "A",
  },
  {
    id: 4,
    name: "One supplier fails",
    description: "A returns HTTP 500 on all attempts.",
    expected: "Supplier B selected",
    simulation: config({ behavior: "error" }),
    matches: (r) =>
      r?.status === "success" &&
      r.best.supplier === "B" &&
      r.outcomes[0]?.state === "failed",
  },
  {
    id: 5,
    name: "Both suppliers fail",
    description: "Both activities exhaust their retries.",
    expected: "Clear error",
    simulation: config({ behavior: "error" }, { behavior: "error" }),
    matches: (r) =>
      r?.status === "error" && r.outcomes.every((o) => o.state === "failed"),
  },
  {
    id: 6,
    name: "One supplier empty",
    description: "A has no inventory, B has valid rates.",
    expected: "Supplier B selected",
    simulation: config({ behavior: "empty" }),
    matches: (r) => r?.status === "success" && r.best.supplier === "B",
  },
  {
    id: 7,
    name: "No inventory",
    description: "Both suppliers return an empty list.",
    expected: "No hotels found",
    simulation: config({ behavior: "empty" }, { behavior: "empty" }),
    matches: (r) => r?.status === "no_hotels",
  },
  {
    id: 8,
    name: "Slow supplier",
    description: "A exceeds the 5-second activity budget.",
    expected: "A timed out; B selected",
    simulation: config({ behavior: "timeout" }),
    matches: (r) =>
      r?.status === "success" &&
      r.best.supplier === "B" &&
      r.outcomes[0]?.state === "timed_out",
  },
  {
    id: 9,
    name: "Retry & recover",
    description: "A fails twice before succeeding.",
    expected: "A succeeds on attempt 3",
    simulation: config(
      { behavior: "retry", profile: "low" },
      { profile: "high" },
    ),
    matches: (r) =>
      r?.status === "success" &&
      r.best.supplier === "A" &&
      r.outcomes[0]?.state === "success" &&
      r.outcomes[0].attempts === 3,
  },
  {
    id: 10,
    name: "User cancellation",
    description: "Start both slow activities, then click Cancel search.",
    expected: "Workflow cancelled",
    simulation: config(
      { behavior: "delay", delayMs: 4500 },
      { behavior: "delay", delayMs: 4500 },
    ),
    matches: (_r, status) => status === "cancelled",
  },
];
