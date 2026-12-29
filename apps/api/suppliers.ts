import express from "express";
import { scenarioSchema, searchSchema } from "../../packages/shared/contracts";
import { fixtureOutcome } from "../../packages/shared/scenarios";

export function suppliers(demoMode: boolean) {
  const router = express.Router();
  router.get(["/supplierA/hotels", "/supplierB/hotels"], (req, res) => {
    const supplier = req.path.startsWith("/supplierA") ? "A" : "B";
    const search = searchSchema.safeParse({
      city: req.query.city,
      checkIn: req.query.checkIn,
      checkOut: req.query.checkOut,
    });
    const scenario = scenarioSchema.safeParse(req.query.scenario ?? "normal");
    const attempt = Number(req.query.attempt ?? 1);
    if (
      !search.success ||
      !scenario.success ||
      (!demoMode && scenario.data !== "normal") ||
      !Number.isInteger(attempt) ||
      attempt < 1 ||
      attempt > 3
    ) {
      res.status(400).json({ message: "Invalid supplier request" });
      return;
    }
    const plan = fixtureOutcome(scenario.data, supplier, attempt);
    const timer = setTimeout(() => {
      if (res.destroyed) return;
      if (plan.fails)
        res.status(500).json({ message: "Simulated supplier failure" });
      else res.json(plan.malformed ?? plan.hotels);
    }, plan.delayMs);
    res.once("close", () => clearTimeout(timer));
  });
  return router;
}
