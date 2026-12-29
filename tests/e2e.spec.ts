import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
test("normal search, real result and actual workflow details", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Search service online")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (process.env.CAPTURE_SCREENSHOTS === "true") {
    mkdirSync("docs/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/screenshots/desktop.png",
      fullPage: true,
    });
  }
  await page.getByLabel("Destination").fill("Mumbai");
  await page.getByRole("button", { name: "Search hotels" }).click();
  await expect(page.getByText("Finding your best rate")).toBeVisible();
  await expect(page.getByText("Best available rate")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Harbor House Hotel" }),
  ).toBeVisible();
  await expect(page.locator(".rate-line strong")).toContainText("6,400");
  await page.getByRole("button", { name: /Workflow inspector/ }).click();
  await page.getByRole("button", { name: "Execution details" }).click();
  await expect(page.locator(".execution-details code")).toContainText(
    "hotel-search-",
  );
  await expect(page.locator(".execution-details")).toContainText("COMPLETED");
  if (process.env.CAPTURE_SCREENSHOTS === "true") {
    mkdirSync("docs/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/screenshots/desktop-result.png",
      fullPage: true,
    });
  }
});
test("S07 empty, S05 total failure, and S08 partial timeout", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Developer scenario lab/ }).click();
  await page.getByRole("button", { name: /Both suppliers empty/ }).click();
  await expect(
    page.getByRole("heading", { name: "No hotels found" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Both suppliers fail/ }).click();
  await expect(
    page.getByRole("heading", { name: "No available rates" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Slow supplier/ }).click();
  await expect(
    page.getByText("Partial result:", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Timed out", { exact: true })).toBeVisible();
  await expect(page.locator(".winning-supplier")).toContainText("Supplier B");
});
test("cancel active workflow through UI then retry", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Developer scenario lab/ }).click();
  await page.getByRole("button", { name: /Cancel mid-search/ }).click();
  await expect(page.getByText("Finding your best rate")).toBeVisible();
  await expect(page.getByText("Fetching rates", { exact: true })).toHaveCount(
    2,
  );
  await expect(
    page.getByRole("button", { name: "Cancel search", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Cancel search", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Search cancelled" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Reset to normal/ }).click();
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByText("Best available rate")).toBeVisible();
});
test("invalid dates and responsive mobile / tablet layouts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByLabel("Destination")).toBeVisible();
  const date = await page.getByLabel("Check-in").inputValue();
  await page.getByLabel("Check-out").fill(date);
  await page.getByRole("button", { name: "Search hotels" }).click();
  await expect(
    page.getByText("Check-out must be after check-in."),
  ).toBeVisible();
  await page.reload();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (process.env.CAPTURE_SCREENSHOTS === "true") {
    mkdirSync("docs/screenshots", { recursive: true });
    await page.screenshot({
      path: "docs/screenshots/mobile.png",
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 768, height: 1024 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  if (process.env.CAPTURE_SCREENSHOTS === "true")
    await page.screenshot({
      path: "docs/screenshots/tablet.png",
      fullPage: true,
    });
});

test("network error is announced and retry recovers", async ({ page }) => {
  await page.goto("/");
  await page.route("**/api/search-hotels?async=true", (route) => route.abort());
  await page.getByRole("button", { name: "Search hotels" }).click();
  await expect(
    page.getByRole("heading", { name: "Couldn’t reach the search service" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.unroute("**/api/search-hotels?async=true");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Best available rate")).toBeVisible();
});
