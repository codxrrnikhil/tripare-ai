import { Context } from "@temporalio/activity";
import { ApplicationFailure } from "@temporalio/common";
import { hotelListSchema } from "@staysync/contracts";
import type { ActivityInput, ActivityOutput } from "@staysync/contracts";

export function createActivities(baseUrl: string) {
  return {
    async fetchSupplier(input: ActivityInput): Promise<ActivityOutput> {
      const ctx = Context.current();
      const attempt = ctx.info.attempt;
      const url = new URL(`/supplier${input.supplier}/hotels`, baseUrl);
      url.search = new URLSearchParams({
        city: input.city,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        behavior: input.rule.behavior,
        delayMs: String(input.rule.delayMs),
        profile: input.rule.profile,
      }).toString();
      // Heartbeats carry cancellation from the server. Fetch receives the actual cancellation signal.
      ctx.heartbeat({ attempt });
      const timer = setInterval(() => ctx.heartbeat({ attempt }), 150);
      try {
        const response = await fetch(url, {
          signal: ctx.cancellationSignal,
          headers: {
            "x-search-id": input.searchId,
            "x-attempt": String(attempt),
          },
        });
        if (!response.ok) {
          throw ApplicationFailure.create({
            message: `Supplier ${input.supplier} returned HTTP ${response.status}`,
            type: "SupplierHttpError",
            nonRetryable: response.status < 500 && response.status !== 429,
          });
        }
        const parsed = hotelListSchema.safeParse(await response.json());
        if (!parsed.success)
          throw ApplicationFailure.nonRetryable(
            "Invalid supplier hotel data",
            "InvalidSupplierData",
          );
        return { hotels: parsed.data, attempts: attempt };
      } catch (error) {
        if (ctx.cancellationSignal.aborted) await ctx.cancelled;
        throw error;
      } finally {
        clearInterval(timer);
      }
    },
  };
}
export type Activities = ReturnType<typeof createActivities>;
