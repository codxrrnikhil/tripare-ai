// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import App from "../../apps/web/src/App";
import type { SearchResult } from "@staysync/contracts";

const originalScroll = HTMLElement.prototype.scrollIntoView;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollIntoView = originalScroll;
});
function setup(
  response?: SearchResult | { code: string; message: string },
  demo = true,
) {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const fetchMock = vi.fn(async (url: string) => {
    if (url === "/api/config")
      return new Response(JSON.stringify({ demoEnabled: demo }));
    if (url === "/api/search-hotels")
      return new Response(
        JSON.stringify(
          response ?? { code: "UNAVAILABLE", message: "Service unavailable" },
        ),
      );
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<App />);
  return fetchMock;
}
describe("React user-facing components (isolated HTTP test doubles)", () => {
  it("exposes required accessible search inputs", () => {
    setup();
    expect(screen.getByLabelText("City")).toBeTruthy();
    expect(screen.getByLabelText("Check-in date")).toBeTruthy();
    expect(screen.getByLabelText("Check-out date")).toBeTruthy();
  });
  it("rejects invalid date order without making a search call", async () => {
    const mock = setup();
    fireEvent.change(screen.getByLabelText("Check-in date"), {
      target: { value: "2030-05-05" },
    });
    fireEvent.change(screen.getByLabelText("Check-out date"), {
      target: { value: "2030-05-04" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find best rate" }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Check-out must be after check-in",
    );
    expect(mock.mock.calls.some(([url]) => url === "/api/search-hotels")).toBe(
      false,
    );
  });
  it("renders API failure message, not a fake hotel", async () => {
    setup({ code: "WORKFLOW_UNAVAILABLE", message: "Temporal unavailable" });
    fireEvent.click(screen.getByRole("button", { name: "Find best rate" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Temporal unavailable",
      ),
    );
    expect(
      screen.queryByText("BEST AVAILABLE RATE", { exact: true }),
    ).toBeNull();
  });
  it("keeps Chaos Lab disabled when server disables demo", async () => {
    setup(undefined, false);
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Chaos Lab" }) as HTMLButtonElement)
          .disabled,
      ).toBe(true),
    );
  });
});
