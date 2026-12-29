import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("explore search returns a real best offer and workflow timeline", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Find your stay. Skip the guesswork." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Find best rate" }).click();
  await expect(
    page.getByText("BEST AVAILABLE RATE", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "The Grove • Goa" }),
  ).toBeVisible();
  await expect(page.getByText("Best available rate selected")).toBeVisible();
  await expect(page.getByText("Save ₹900 per night")).toBeVisible();
  await expect(page.getByText("EXECUTION ID")).toBeVisible();
  if (process.env.CAPTURE_SCREENSHOTS === "true") {
    await mkdir("docs/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/screenshots/search.png",
      fullPage: true,
      animations: "disabled",
    });
  }
});
test("changing destination changes hotels and price, while changing dates does not change the nightly rate", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("City", { exact: true }).fill("Mumbai");
  await page.getByRole("button", { name: "Find best rate" }).click();
  await expect(
    page.getByRole("heading", { name: "Harbour Finch • Mumbai" }),
  ).toBeVisible();
  await expect(page.getByText("₹6,200", { exact: true })).toHaveCount(2);
  await page.getByLabel("Check-in date", { exact: true }).fill("2030-06-01");
  await page.getByLabel("Check-out date", { exact: true }).fill("2030-06-04");
  await page.getByRole("button", { name: "Find best rate" }).click();
  await expect(
    page.getByRole("heading", { name: "Harbour Finch • Mumbai" }),
  ).toBeVisible();
  await expect(page.getByText("₹6,200", { exact: true })).toHaveCount(2);
  await page.getByLabel("City", { exact: true }).fill("Bathinda");
  await page.getByRole("button", { name: "Find best rate" }).click();
  await expect(
    page.getByRole("heading", { name: "Mustard Trail Inn • Bathinda" }),
  ).toBeVisible();
  await expect(page.getByText("₹1,950", { exact: true })).toHaveCount(2);
  // A B-win destination must not break the existing forced A retry preset.
  await page.getByRole("button", { name: "Chaos Lab", exact: true }).click();
  await page.getByRole("button", { name: /Retry & recover/ }).click();
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.getByText("Observed outcome matched")).toBeVisible();
  await expect(page.getByText("Attempt 3 · 3 offers")).toBeVisible();
});
test("validation blocks invalid dates", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Check-in date", { exact: true }).fill("2030-06-10");
  await page.getByLabel("Check-out date", { exact: true }).fill("2030-06-09");
  await page.getByRole("button", { name: "Find best rate" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Check-out must be after check-in",
  );
});
test("recruiter can run real preset scenarios", async ({ page }) => {
  test.setTimeout(90000);
  await page.goto("/");
  await page.getByRole("button", { name: "Chaos Lab", exact: true }).click();
  for (const preset of [
    "Supplier B wins",
    "Equal prices",
    "One supplier fails",
    "Both suppliers fail",
    "One supplier empty",
    "No inventory",
    "Retry & recover",
    "Slow supplier",
  ]) {
    await page.getByRole("button", { name: new RegExp(preset) }).click();
    await page.getByRole("button", { name: "Run scenario" }).click();
    await expect(page.getByText("Observed outcome matched")).toBeVisible();
    if (preset === "Retry & recover") {
      await expect(page.getByText("Attempt 3 · 3 offers")).toBeVisible();
      if (process.env.CAPTURE_SCREENSHOTS === "true") {
        await mkdir("docs/screenshots", { recursive: true });
        await page.screenshot({
          path: "docs/screenshots/chaos-lab.png",
          fullPage: true,
          animations: "disabled",
        });
      }
    }
    if (preset === "Slow supplier")
      await expect(page.getByText("Timed out", { exact: true })).toBeVisible();
  }
  // Cases include retries and a real 5-second timer; this is an E2E demonstration.
});
test("cancel a real workflow and verify cancellation outcome", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Chaos Lab", exact: true }).click();
  await page.getByRole("button", { name: /User cancellation/ }).click();
  await page.getByRole("button", { name: "Run scenario" }).click();
  await expect(page.getByText("In progress", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Cancel search" }).click();
  await expect(
    page.getByRole("heading", { name: "Search cancelled" }),
  ).toBeVisible();
  await expect(page.getByText("Observed outcome matched")).toBeVisible();
});
test("mobile layout is responsive and dark mode is operable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Find best rate" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  if (process.env.CAPTURE_SCREENSHOTS === "true") {
    await mkdir("docs/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/screenshots/mobile.png",
      fullPage: true,
      animations: "disabled",
    });
  }
});
