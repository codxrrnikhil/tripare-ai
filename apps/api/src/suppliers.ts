import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  searchDatesSchema,
  simulationRuleSchema,
  normalSimulation,
} from "@staysync/contracts";
import type { Hotel, Supplier, SimulationRule } from "@staysync/contracts";

export type SupplierObservation = {
  searchId: string;
  supplier: Supplier;
  attempt: number;
  event: "started" | "completed" | "aborted";
  at: number;
};
type Observer = (event: SupplierObservation) => void;

// Three fictional hotels per destination. The two suppliers share hotel IDs
// so the existing comparator can calculate same-property savings correctly.
// Rates are fixed per city, independent of dates or request order.
type CityHotel = readonly [
  hotelId: string,
  name: string,
  supplierA: number,
  supplierB: number,
];
type CityInventory = { name: string; hotels: readonly CityHotel[] };
const cityInventory = new Map<string, CityInventory>([
  [
    "mumbai",
    {
      name: "Mumbai",
      hotels: [
        ["mumbai-harbour-finch", "Harbour Finch", 6800, 6200],
        ["mumbai-monsoon-quay", "Monsoon Quay", 7520, 7870],
        ["mumbai-lantern-bay", "Lantern Bay", 8900, 8430],
      ],
    },
  ],
  [
    "delhi",
    {
      name: "Delhi",
      hotels: [
        ["delhi-courtyard", "Marigold Courtyard", 3900, 4500],
        ["delhi-saffron-arch", "Saffron Arch", 5150, 4790],
        ["delhi-moonlit-veranda", "Moonlit Veranda", 6300, 6570],
      ],
    },
  ],
  [
    "pune",
    {
      name: "Pune",
      hotels: [
        ["pune-hillfinch", "Hillfinch House", 3650, 3420],
        ["pune-rainstone", "Rainstone Retreat", 4480, 4750],
        ["pune-banyan-lane", "Banyan Lane", 5300, 5690],
      ],
    },
  ],
  [
    "bangalore",
    {
      name: "Bangalore",
      hotels: [
        ["bangalore-orchid-nook", "Orchid Nook", 5450, 4900],
        ["bangalore-verde", "Verde Terrace", 6290, 5980],
        ["bangalore-indigo-canopy", "Indigo Canopy", 7190, 7650],
      ],
    },
  ],
  [
    "goa",
    {
      name: "Goa",
      hotels: [
        ["grove", "The Grove", 4290, 5190],
        ["atlas", "Atlas House", 5140, 6040],
        ["haven", "Haven Retreat", 6090, 6990],
      ],
    },
  ],
  [
    "chennai",
    {
      name: "Chennai",
      hotels: [
        ["chennai-coral-court", "Coral Court", 4550, 5100],
        ["chennai-seabreeze-arc", "Seabreeze Arc", 5890, 5490],
        ["chennai-pearl-promenade", "Pearl Promenade", 6740, 6990],
      ],
    },
  ],
  [
    "hyderabad",
    {
      name: "Hyderabad",
      hotels: [
        ["hyderabad-deccan-lantern", "Deccan Lantern", 4870, 4380],
        ["hyderabad-amber-dome", "Amber Dome", 5590, 5740],
        ["hyderabad-nizam-grove", "Nizam Grove", 6890, 6540],
      ],
    },
  ],
  [
    "jaipur",
    {
      name: "Jaipur",
      hotels: [
        ["jaipur-rose-jharokha", "Rose Jharokha", 3200, 3800],
        ["jaipur-sandstone-sparrow", "Sandstone Sparrow", 4350, 4090],
        ["jaipur-pink-lotus", "Pink Lotus Terrace", 5150, 5490],
      ],
    },
  ],
  [
    "udaipur",
    {
      name: "Udaipur",
      hotels: [
        ["udaipur-lake-lantern", "Lake Lantern", 2940, 3540],
        ["udaipur-moonwater", "Moonwater Haveli", 4140, 3890],
        ["udaipur-silver-quay", "Silver Quay", 4920, 5320],
      ],
    },
  ],
  [
    "bathinda",
    {
      name: "Bathinda",
      hotels: [
        ["bathinda-mustard-inn", "Mustard Trail Inn", 2180, 1950],
        ["bathinda-wheatfield", "Wheatfield Courtyard", 2850, 2690],
        ["bathinda-evening-arch", "Evening Arch", 3540, 3690],
      ],
    },
  ],
]);

export function fixture(
  city: string,
  supplier: Supplier,
  profile: SimulationRule["profile"],
): Hotel[] {
  const normalized = city.trim().toLowerCase();
  const key =
    normalized === "banglore" || normalized === "bengaluru"
      ? "bangalore"
      : normalized;
  const inventory = cityInventory.get(key);
  // Preserve the previous generic inventory for other destinations.
  const hotels: readonly CityHotel[] = inventory?.hotels ?? [
    ["grove", "The Grove", 4290, 5190],
    ["atlas", "Atlas House", 5140, 6040],
    ["haven", "Haven Retreat", 6090, 6990],
  ];
  const fixedPrice =
    profile === "low"
      ? 3690
      : profile === "high"
        ? 6290
        : profile === "equal"
          ? 4590
          : undefined;
  // Fixed Chaos Lab profiles remain independent of the destination.
  return hotels.map(([hotelId, name, aPrice, bPrice], index) => ({
    hotelId,
    name: `${name} • ${inventory?.name ?? city}`,
    price:
      fixedPrice === undefined
        ? supplier === "A"
          ? aPrice
          : bPrice
        : fixedPrice + ([0, 850, 1800][index] ?? 0),
  }));
}

function respond(
  req: Request,
  res: Response,
  supplier: Supplier,
  demo: boolean,
  observe: Observer,
) {
  const parsed = searchDatesSchema.safeParse({
    city: req.query.city,
    checkIn: req.query.checkIn,
    checkOut: req.query.checkOut,
  });
  if (!parsed.success) {
    res
      .status(400)
      .json({ code: "INVALID_SEARCH", message: "Invalid city or dates" });
    return;
  }
  const defaultRule = normalSimulation[supplier];
  const rule = simulationRuleSchema.safeParse({
    behavior: req.query.behavior ?? defaultRule.behavior,
    delayMs:
      req.query.delayMs === undefined
        ? defaultRule.delayMs
        : Number(req.query.delayMs),
    profile: req.query.profile ?? defaultRule.profile,
  });
  const attemptResult = z.coerce
    .number()
    .int()
    .min(1)
    .max(3)
    .safeParse(req.header("x-attempt") ?? "1");
  if (!rule.success || !attemptResult.success) {
    res.status(400).json({
      code: "INVALID_SIMULATION",
      message: "Invalid simulation controls",
    });
    return;
  }
  const custom =
    rule.data.behavior !== defaultRule.behavior ||
    rule.data.delayMs !== defaultRule.delayMs ||
    rule.data.profile !== defaultRule.profile;
  if (custom && !demo) {
    res.status(403).json({
      code: "DEMO_DISABLED",
      message: "Simulation controls are disabled",
    });
    return;
  }
  const searchId = req.header("x-search-id") ?? "direct";
  const attempt = attemptResult.data;
  const event = (kind: SupplierObservation["event"]) =>
    observe({ searchId, supplier, attempt, event: kind, at: Date.now() });
  event("started");
  const delay =
    rule.data.behavior === "timeout"
      ? Math.max(7000, rule.data.delayMs)
      : rule.data.delayMs;
  const timer = setTimeout(() => {
    if (res.destroyed) return;
    event("completed");
    if (
      rule.data.behavior === "error" ||
      (rule.data.behavior === "retry" && attempt < 3)
    ) {
      res.status(500).json({
        code: "MOCK_SUPPLIER_ERROR",
        message: "Simulated supplier failure",
      });
      return;
    }
    res.json(
      rule.data.behavior === "empty"
        ? []
        : fixture(parsed.data.city, supplier, rule.data.profile),
    );
  }, delay);
  res.once("close", () => {
    clearTimeout(timer);
    if (!res.writableEnded) event("aborted");
  });
}

export function supplierRouter(
  demo: boolean,
  observe: Observer = () => undefined,
): Router {
  const router = Router();
  for (const supplier of ["A", "B"] as const) {
    router.get(`/supplier${supplier}/hotels`, (req, res) =>
      respond(req, res, supplier, demo, observe),
    );
  }
  return router;
}
