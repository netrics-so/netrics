// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import type { StudioLoad } from "../../context/studio-load";
import { accessibleDescription, allByRole, byRole } from "@/test/roles";

import {
  ID,
  click,
  inspector,
  settle,
  stubStudioBrowser,
  undoAll,
} from "../test-studio";
import { openOn, tabPanel } from "./family-test-harness";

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

/*
 * A status board's fields (spec "Per type"; web UI redesign, stage 5,
 * in the real Studio, by role and name.
 */

const status = (connectionIds: string[] | null) =>
  ({
    type: "status",
    id: ID(11),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    options: { connectionIds, showAge: true },
  }) as unknown as DashboardWidget;

/** Thirteen connections, "Source 01" to "Source 13". */
const connections = Object.fromEntries(
  Array.from({ length: 13 }, (_, index) => [
    ID(100 + index),
    {
      name: `Source ${String(index + 1).padStart(2, "0")}`,
      connectorId: "demo",
      state: { status: "ok" },
    },
  ]),
);
const load = { connections } as unknown as Partial<StudioLoad>;

describe("a status board's Data tab", () => {
  it("Sources: all, or chosen ones as checkboxes, the first twelve ticked", async () => {
    unmount = await openOn(status(null), "Data", load);
    const sources = byRole("radiogroup", "Sources", tabPanel());
    expect(
      byRole("radio", "All sources", sources).getAttribute("aria-checked"),
    ).toBe("true");
    expect(allByRole("checkbox", undefined, tabPanel())).toHaveLength(0);
    await click(byRole("radio", "Chosen sources", sources));
    const chosen = byRole("group", "Sources shown", tabPanel());
    expect(accessibleDescription(chosen)).toContain("Up to 12");
    const boxes = allByRole("checkbox", undefined, chosen);
    expect(boxes).toHaveLength(13);
    expect(
      boxes.filter((box) => box.getAttribute("aria-checked") === "true"),
    ).toHaveLength(12);
  });

  it("at twelve the others are disabled with the limit as their reason; unticking the last shows all", async () => {
    const twelve = Array.from({ length: 12 }, (_, index) => ID(100 + index));
    unmount = await openOn(status(twelve), "Data", load);
    const chosen = byRole("group", "Sources shown", tabPanel());
    const last = byRole("checkbox", "Source 13", chosen);
    expect(last.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(last)).toContain("12 sources at most");
    await unmount();
    document.body.innerHTML = "";
    unmount = await openOn(status([ID(100)]), "Data", load);
    await click(
      byRole(
        "checkbox",
        "Source 01",
        byRole("group", "Sources shown", tabPanel()),
      ),
    );
    const all = byRole("radio", "All sources", tabPanel());
    expect(all.getAttribute("aria-checked")).toBe("true");
    // The list went with the focus in it: the focus is on the choice
    // that now holds, so the change is heard.
    await settle(20);
    expect(document.activeElement).toBe(all);
  });

  it("without connections, Chosen sources is disabled and says why", async () => {
    unmount = await openOn(status(null), "Data", {
      connections: {},
    } as Partial<StudioLoad>);
    const radio = byRole("radio", "Chosen sources", tabPanel());
    expect(
      radio.getAttribute("aria-disabled") ??
        String(radio.hasAttribute("data-disabled")),
    ).toBe("true");
    expect(tabPanel().textContent).toContain("No sources connected yet.");
  });
});

describe("a status board's Style tab", () => {
  it("Show age is a switch", async () => {
    unmount = await openOn(status(null), "Style", load);
    const age = byRole("switch", "Show age", tabPanel());
    expect(age.getAttribute("aria-checked")).toBe("true");
    await click(age);
    expect(document.body.textContent).toContain("Unsaved changes");
  });
});

describe("one Undo per action in the status editor (#1466)", () => {
  it("Chosen sources, one source unticked and Show age need three Undos", async () => {
    unmount = await openOn(status(null), "Data", load);
    await click(
      byRole("radio", "Chosen sources", byRole("radiogroup", "Sources")),
    );
    const chosen = byRole("group", "Sources shown", tabPanel());
    await click(allByRole("checkbox", undefined, chosen)[0]!);
    await click(byRole("tab", /^Style/, inspector()));
    await click(byRole("switch", "Show age", tabPanel()));
    expect(await undoAll()).toBe(3);
  });
});
