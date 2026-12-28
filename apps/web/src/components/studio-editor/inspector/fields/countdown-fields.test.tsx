// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
} from "@/test/roles";

import {
  ID,
  click,
  inspector,
  settle,
  stubStudioBrowser,
  type,
  focusOn,
  undoAll,
} from "../test-studio";
import {
  captureSaves,
  openOn,
  studioBar,
  tabPanel,
} from "./family-test-harness";
import { choose } from "@/test/interact";

/*
 * A countdown's fields (spec "Per type"; web UI redesign, stage 5, Task
 * 17), in the real Studio, by role and name: Date and Time, a moment that
 * is not one yet held as unfinished, the Time zone, and its Style.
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

const countdown = {
  type: "countdown",
  id: ID(11),
  x: 0,
  y: 0,
  w: 3,
  h: 2,
  title: null,
  options: {
    target: "2027-03-01T09:30",
    timeZone: null,
    showTarget: true,
    doneText: null,
  },
} as unknown as DashboardWidget;

// A date and a time field have no role of their own: found by label.
const date = () => byLabel("Date", tabPanel()) as HTMLInputElement;
const time = () => byLabel("Time", tabPanel()) as HTMLInputElement;

describe("a countdown's Content tab", () => {
  it("Date and Time in a group named by the target, and the time zone the workspace's first", async () => {
    unmount = await openOn(countdown, "Content", { timeZone: "Europe/Berlin" });
    const group = byRole("group", "Counts down to", tabPanel());
    expect(group.contains(date())).toBe(true);
    expect(date().value).toBe("2027-03-01");
    expect(time().value).toBe("09:30");
    const zone = byRole("combobox", "Time zone", tabPanel());
    expect(zone.textContent).toContain("Workspace (Europe/Berlin)");
    await click(zone);
    const options = allByRole("option").map((option) =>
      option.textContent?.trim(),
    );
    expect(options[0]).toBe("Workspace (Europe/Berlin)");
    expect(options).not.toContain("Europe/Berlin");
  });

  it("a changed time is the new target", async () => {
    unmount = await openOn(countdown, "Content");
    const sent = captureSaves();
    await type(time(), "18:00");
    await click(byRole("button", "Save", studioBar()));
    await settle(50);
    const body = JSON.parse(sent[0]!) as {
      slides: { widgets: { options: { target: string } }[] }[];
    };
    expect(body.slides[0]!.widgets[0]!.options.target).toBe("2027-03-01T18:00");
  });

  it("a cleared date is held: the field says so, Save leads to it, and a new date clears it", async () => {
    unmount = await openOn(countdown, "Content");
    await type(date(), "");
    expect(date().getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(date())).toContain("2000 to 2100");
    expect(date().value).toBe("");
    const sent = captureSaves();
    await click(byRole("button", "Save", studioBar()));
    await settle();
    expect(sent).toHaveLength(0);
    await click(byRole("link", "Enter the date and time it counts down to."));
    await settle(50);
    expect(document.activeElement).toBe(date());
    await type(date(), "2027-04-02");
    expect(date().getAttribute("aria-invalid")).not.toBe("true");
    await click(byRole("button", "Save", studioBar()));
    await settle(50);
    expect(sent).toHaveLength(1);
  });

  it("a cleared time leads to the Time field; the held text goes with a type change", async () => {
    unmount = await openOn(countdown, "Content");
    await type(time(), "");
    expect(time().getAttribute("aria-invalid")).toBe("true");
    await click(byRole("button", "Save", studioBar()));
    await settle();
    await click(byRole("link", "Enter the date and time it counts down to."));
    await settle(50);
    expect(document.activeElement).toBe(time());
    await click(byRole("combobox", "Type", inspector()));
    await click(byRole("option", /^Clock/));
    await click(byRole("button", "Save", studioBar()));
    await settle();
    expect(document.body.textContent).not.toContain(
      "Enter the date and time it counts down to.",
    );
  });
});

describe("a countdown's Style tab", () => {
  it("Show target and the text when reached, with Now as its placeholder", async () => {
    unmount = await openOn(countdown, "Style");
    expect(
      byRole("switch", "Show target", tabPanel()).getAttribute("aria-checked"),
    ).toBe("true");
    const done = byRole(
      "textbox",
      "Text when reached",
      tabPanel(),
    ) as HTMLInputElement;
    expect(done.placeholder).toBe("Now");
    expect(done.maxLength).toBe(40);
  });
});

describe("one Undo per action in the countdown editor (#1466)", () => {
  it("the target typed joins one step; the time zone, Show target and the text when reached are one each", async () => {
    unmount = await openOn(countdown, "Content");
    await focusOn(date());
    await type(date(), "2027-03-02");
    await type(date(), "2027-03-12");
    await choose(byRole("combobox", "Time zone", tabPanel()), "Europe/Berlin");
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("switch", "Show target", tabPanel()));
    const done = byRole("textbox", "Text when reached", tabPanel());
    await focusOn(done);
    await type(done, "G");
    await type(done, "Go");
    expect(await undoAll()).toBe(4);
  });
});
