// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { allByRole, byRole, queryByRole } from "@/test/roles";

import { ID, click, stubStudioBrowser, undoAll } from "../test-studio";
import { openOn, tabPanel } from "./family-test-harness";

/*
 * A clock's fields (spec "Per type"; web UI redesign, stage 5, Task 17),
 * in the real Studio, by role and name.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubStudioBrowser());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const clock = (showDate = false) =>
  ({
    type: "clock",
    id: ID(11),
    x: 0,
    y: 0,
    w: 2,
    h: 1,
    title: null,
    options: {
      showDate,
      hour12: true,
      timeZone: "America/New_York",
      dateStyle: "short",
      showZone: false,
    },
  }) as unknown as DashboardWidget;

describe("a clock's Content tab", () => {
  it("Time zone: the screen's own first, the workspace's next, the stored one chosen", async () => {
    unmount = await openOn(clock(), "Content", { timeZone: "Europe/Berlin" });
    const zone = byRole("combobox", "Time zone", tabPanel());
    expect(zone.textContent).toContain("America/New York");
    await click(zone);
    const options = allByRole("option").map((option) =>
      option.textContent?.trim(),
    );
    expect(options[0]).toBe("Local time of the screen");
    expect(options[1]).toBe("Europe/Berlin");
    await click(byRole("option", "Local time of the screen"));
    expect(byRole("combobox", "Time zone", tabPanel()).textContent).toContain(
      "Local time of the screen",
    );
    expect(document.body.textContent).toContain("Unsaved changes");
  });
});

describe("a clock's Style tab", () => {
  it("Hours, Show date (with its format only with a date) and Show time zone", async () => {
    unmount = await openOn(clock(), "Style");
    const hours = byRole("radiogroup", "Hours", tabPanel());
    expect(byRole("radio", "12 h", hours).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(queryByRole("combobox", "Date format", tabPanel())).toBeNull();
    await click(byRole("switch", "Show date", tabPanel()));
    expect(byRole("combobox", "Date format", tabPanel()).textContent).toContain(
      "Short (Sat 4 Oct)",
    );
    expect(
      byRole("switch", "Show time zone", tabPanel()).getAttribute(
        "aria-checked",
      ),
    ).toBe("false");
  });
});

describe("one Undo per action in the clock editor (#1466)", () => {
  it("Hours, Show date and Show time zone need three Undos", async () => {
    unmount = await openOn(clock(), "Style");
    await click(byRole("radio", "24 h", byRole("radiogroup", "Hours")));
    await click(byRole("switch", "Show date", tabPanel()));
    await click(byRole("switch", "Show time zone", tabPanel()));
    expect(await undoAll()).toBe(3);
  });
});
