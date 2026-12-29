import { z } from "zod";

export const searchSchema = z
  .object({
    city: z
      .string()
      .trim()
      .min(2, "Enter a city (at least 2 characters).")
      .max(100),
    checkIn: z.iso.date(),
    checkOut: z.iso.date(),
  })
  .strict()
  .refine(({ checkIn, checkOut }) => checkOut > checkIn, {
    message: "Check-out must be after check-in.",
    path: ["checkOut"],
  });
export type SearchInput = z.infer<typeof searchSchema>;
export const hotelSchema = z
  .object({
    hotelId: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    price: z.number().finite().positive().max(1_000_000),
  })
  .strict();
export const hotelsSchema = z.array(hotelSchema).max(500);
export type Hotel = z.infer<typeof hotelSchema>;
export type Supplier = "A" | "B";
export type Offer = Hotel & { supplier: Supplier };
export type SupplierStatus =
  | "pending"
  | "running"
  | "success"
  | "empty"
  | "failed"
  | "timed_out"
  | "cancelled";
export interface SupplierReport {
  supplier: Supplier;
  status: SupplierStatus;
  hotels: Hotel[];
  durationMs?: number;
  attempts?: number;
  message?: string;
}
export type Decision =
  | { kind: "success"; best: Offer; partial: boolean }
  | { kind: "empty"; message: "No hotels found" }
  | { kind: "unavailable"; message: string };
export type SearchResult = Decision & {
  suppliers: SupplierReport[];
  durationMs: number;
};
export type SearchState = {
  input: SearchInput;
  scenario: Scenario;
  suppliers: SupplierReport[];
  durationMs: number;
  result?: SearchResult;
};
export type Scenario =
  | "normal"
  | "S01"
  | "S02"
  | "S03"
  | "S04"
  | "S05"
  | "S06"
  | "S07"
  | "S08"
  | "S09"
  | "S10"
  | "both-timeout"
  | "reverse-failure"
  | "empty-failure"
  | "malformed"
  | "invalid-price";
export const scenarios = [
  "normal",
  "S01",
  "S02",
  "S03",
  "S04",
  "S05",
  "S06",
  "S07",
  "S08",
  "S09",
  "S10",
  "both-timeout",
  "reverse-failure",
  "empty-failure",
  "malformed",
  "invalid-price",
] as const;
export const scenarioSchema = z.enum(scenarios);
export type WorkflowInput = { search: SearchInput; scenario: Scenario };
export type ExecutionStatus =
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "TERMINATED"
  | "TIMED_OUT"
  | "CONTINUED_AS_NEW"
  | "UNKNOWN";
export interface SearchResponse {
  workflowId: string;
  status: ExecutionStatus;
  state?: SearchState;
  result?: SearchResult;
  message?: string;
}
export { TASK_QUEUE, SUPPLIER_DEADLINE_MS, MAX_ATTEMPTS } from "./policy";

const reportSchema = z.object({
  supplier: z.enum(["A", "B"]),
  status: z.enum([
    "pending",
    "running",
    "success",
    "empty",
    "failed",
    "timed_out",
    "cancelled",
  ]),
  hotels: hotelsSchema,
  durationMs: z.number().nonnegative().optional(),
  attempts: z.number().int().positive().optional(),
  message: z.string().optional(),
});
const resultBase = {
  suppliers: z.array(reportSchema),
  durationMs: z.number().nonnegative(),
};
export const resultSchema = z.discriminatedUnion("kind", [
  z.object({
    ...resultBase,
    kind: z.literal("success"),
    best: hotelSchema.extend({ supplier: z.enum(["A", "B"]) }),
    partial: z.boolean(),
  }),
  z.object({
    ...resultBase,
    kind: z.literal("empty"),
    message: z.literal("No hotels found"),
  }),
  z.object({
    ...resultBase,
    kind: z.literal("unavailable"),
    message: z.string(),
  }),
]);
export const searchResponseSchema = z.object({
  workflowId: z.string(),
  status: z.enum([
    "RUNNING",
    "COMPLETED",
    "FAILED",
    "CANCELLED",
    "TERMINATED",
    "TIMED_OUT",
    "CONTINUED_AS_NEW",
    "UNKNOWN",
  ]),
  state: z
    .object({
      input: searchSchema,
      scenario: scenarioSchema,
      suppliers: z.array(reportSchema),
      durationMs: z.number().nonnegative(),
      result: resultSchema.optional(),
    })
    .optional(),
  result: resultSchema.optional(),
  message: z.string().optional(),
});
