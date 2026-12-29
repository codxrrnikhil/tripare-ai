import { z } from "zod";

export const suppliers = ["A", "B"] as const;
export type Supplier = (typeof suppliers)[number];
export const behaviorSchema = z.enum([
  "normal",
  "delay",
  "timeout",
  "empty",
  "error",
  "retry",
]);
export const simulationRuleSchema = z
  .object({
    behavior: behaviorSchema,
    delayMs: z.number().int().min(0).max(10000),
    profile: z.enum(["default", "low", "high", "equal"]),
  })
  .strict();
export const simulationSchema = z
  .object({ A: simulationRuleSchema, B: simulationRuleSchema })
  .strict();
export type SimulationRule = z.infer<typeof simulationRuleSchema>;
export type Simulation = z.infer<typeof simulationSchema>;
export const normalSimulation: Simulation = {
  A: { behavior: "normal", delayMs: 350, profile: "default" },
  B: { behavior: "normal", delayMs: 600, profile: "default" },
};

const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const timestamp = Date.parse(value + "T00:00:00Z");
    return (
      Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === value
    );
  }, "Enter a valid calendar date");
export const searchFieldsSchema = z
  .object({
    city: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[\p{L}\p{M}\d .,'’()-]+$/u, "Enter a valid city"),
    checkIn: calendarDate,
    checkOut: calendarDate,
  })
  .strict();
export const searchDatesSchema = searchFieldsSchema.refine(
  (v) => v.checkOut > v.checkIn,
  {
    message: "Check-out must be after check-in",
    path: ["checkOut"],
  },
);
export const searchRequestSchema = searchFieldsSchema
  .extend({
    searchId: z.string().uuid().optional(),
    simulation: simulationSchema.optional(),
  })
  .strict()
  .refine((v) => v.checkOut > v.checkIn, {
    message: "Check-out must be after check-in",
    path: ["checkOut"],
  });
export type SearchFields = z.infer<typeof searchFieldsSchema>;
export type SearchRequest = z.infer<typeof searchRequestSchema>;
export const hotelSchema = z
  .object({
    hotelId: z.string().min(1).max(100),
    name: z.string().min(1).max(160),
    price: z.number().int().positive().max(10000000),
  })
  .strict();
export const hotelListSchema = z.array(hotelSchema).max(500);
export type Hotel = z.infer<typeof hotelSchema>;
export type Offer = Hotel & { supplier: Supplier };
export type SupplierState =
  | "pending"
  | "running"
  | "success"
  | "empty"
  | "failed"
  | "timed_out"
  | "cancelled";
export type SupplierOutcome =
  | { supplier: Supplier; state: "success"; hotels: Hotel[]; attempts: number }
  | { supplier: Supplier; state: "empty"; hotels: []; attempts: number }
  | {
      supplier: Supplier;
      state: "failed" | "timed_out" | "cancelled";
      message: string;
    };
export type WorkflowState =
  | "running"
  | "comparing"
  | "completed"
  | "failed"
  | "cancelled";
export type TimelineEvent = {
  timestamp: number;
  type: WorkflowState | SupplierState;
  message: string;
  supplier?: Supplier;
};
export type WorkflowProgress = {
  searchId: string;
  status: WorkflowState;
  startedAt: number;
  finishedAt?: number;
  suppliers: Record<
    Supplier,
    {
      state: SupplierState;
      attempts?: number;
      hotels?: number;
      message?: string;
    }
  >;
  events: TimelineEvent[];
};
export type WorkflowInput = SearchFields & {
  searchId: string;
  simulation: Simulation;
};
export type ActivityInput = SearchFields & {
  searchId: string;
  supplier: Supplier;
  rule: SimulationRule;
};
export type ActivityOutput = { hotels: Hotel[]; attempts: number };
export type ResultBase = {
  searchId: string;
  currency: "INR";
  outcomes: SupplierOutcome[];
  progress: WorkflowProgress;
};
export type Comparison =
  | {
      status: "success";
      best: Offer;
      offers: Offer[];
      savings: { amount: number; percent: number; against: Offer } | null;
    }
  | { status: "no_hotels"; message: "No hotels found" }
  | { status: "error"; message: string };
export type SearchResult = ResultBase & Comparison;
export type ApiError = {
  code: string;
  message: string;
  searchId?: string;
  issues?: string[];
};
export const SUPPLIER_BUDGET_MS = 5000;
export const WORKFLOW_TYPE = "hotelSearchWorkflow";
export const PROGRESS_QUERY = "searchProgress";
