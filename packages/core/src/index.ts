import type { Comparison, Offer, SupplierOutcome } from "@staysync/contracts";

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** This comparator must remain deterministic in the Temporal workflow sandbox. */
export function compareOffers(a: Offer, b: Offer): number {
  return (
    a.price - b.price ||
    compareText(a.supplier, b.supplier) ||
    compareText(a.hotelId, b.hotelId) ||
    compareText(a.name, b.name)
  );
}

export function compareRates(outcomes: SupplierOutcome[]): Comparison {
  const offers = outcomes
    .flatMap((outcome) =>
      outcome.state === "success"
        ? outcome.hotels.map((hotel) => ({
            ...hotel,
            supplier: outcome.supplier,
          }))
        : [],
    )
    .sort(compareOffers);
  const best = offers[0];
  if (!best) {
    if (outcomes.length === 2 && outcomes.every((o) => o.state === "empty")) {
      return { status: "no_hotels", message: "No hotels found" };
    }
    return {
      status: "error",
      message: "No usable hotel rates. One or more suppliers are unavailable.",
    };
  }
  const alternative = offers.find(
    (o) => o.hotelId === best.hotelId && o.supplier !== best.supplier,
  );
  const savings =
    alternative && alternative.price > best.price
      ? {
          amount: alternative.price - best.price,
          percent:
            Math.round(
              ((alternative.price - best.price) * 1000) / alternative.price,
            ) / 10,
          against: alternative,
        }
      : null;
  return { status: "success", best, offers, savings };
}
