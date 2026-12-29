import type { Decision, Offer, SupplierReport } from "./contracts";

export function compareRates(reports: SupplierReport[]): Decision {
  const offers: Offer[] = reports.flatMap((report) =>
    report.status === "success"
      ? report.hotels.map((hotel) => ({ ...hotel, supplier: report.supplier }))
      : [],
  );
  offers.sort(
    (a, b) =>
      a.price - b.price ||
      (a.supplier === b.supplier
        ? a.hotelId < b.hotelId
          ? -1
          : a.hotelId > b.hotelId
            ? 1
            : 0
        : a.supplier === "A"
          ? -1
          : 1),
  );
  const best = offers[0];
  if (best)
    return {
      kind: "success",
      best,
      partial: reports.some((r) => !["success", "empty"].includes(r.status)),
    };
  if (reports.every((r) => r.status === "empty"))
    return { kind: "empty", message: "No hotels found" };
  return {
    kind: "unavailable",
    message:
      "No available rates. One or more suppliers could not complete the search.",
  };
}
