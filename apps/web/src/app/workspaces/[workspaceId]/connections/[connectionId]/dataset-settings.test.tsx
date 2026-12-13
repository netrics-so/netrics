// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  ConnectionDataset,
  ConnectionRetention,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { freshnessLines } from "./connection-freshness";
import { DatasetsTable, type DatasetsTableProps } from "./datasets-table";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const toggle = vi.fn();
const refetch = vi.fn();
const impact = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  toggleConnectionDataset: (...args: unknown[]) => toggle(...args),
  getConnectionDatasetsInBrowser: (...args: unknown[]) => refetch(...args),
  connectionDatasetImpact: (...args: unknown[]) => impact(...args),
}));

// The Datasets tab's table (#964, #1023, plan Task 14), in English and
// German: a row per dataset with its switch, rows and retention; the row
// menu changes the retention and removes stored data. The journey
// (dataset-selection-journey) switches against the API.

const installs: ConnectionDataset = {
  key: "install_rows",
  name: "Install rows",
  optional: false,
  enabled: true,
  sourceId: "00000000-0000-4000-8000-000000000002",
  hasData: true,
  removable: true,
};
const earnings: ConnectionDataset = {
  key: "earning_rows",
  name: "Earnings rows",
  optional: true,
  enabled: false,
  sourceId: "00000000-0000-4000-8000-000000000001",
  hasData: true,
  removable: true,
};
const ratings: ConnectionDataset = {
  key: "rating_rows",
  name: "Rating rows",
  optional: true,
  enabled: true,
  sourceId: null,
  hasData: false,
  removable: false,
};

const RETENTION: ConnectionRetention = {
  datasets: [
    {
      key: "install_rows",
      name: "Install rows",
      personal: false,
      connectorDefaultDays: null,
      presetDays: null,
      days: null,
      source: "preset",
      effectiveDays: null,
      cappedByWorkspace: false,
    },
    {
      key: "earning_rows",
      name: "Earnings rows",
      personal: true,
      connectorDefaultDays: null,
      presetDays: 90,
      days: 90,
      source: "preset",
      effectiveDays: 90,
      cappedByWorkspace: false,
    },
  ],
  workspaceMaxDays: null,
  basis: "preset",
  chosenAt: null,
  chosenBy: null,
};

let notice: { kind: string; title: string } | null = null;
function Probe() {
  const current = useNoticeView().current?.notice ?? null;
  notice = current ? { kind: current.kind, title: current.title } : null;
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  toggle.mockReset();
  refetch.mockReset();
  impact.mockReset();
  notice = null;
  document.body.innerHTML = "";
});

async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function waitFor(condition: () => boolean, timeoutMs = 1000) {
  const until = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > until) throw new Error(`waitFor: ${condition}`);
    await settle(10);
  }
}

async function mount(
  props: Partial<DatasetsTableProps> = {},
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <DatasetsTable
        workspaceId="w"
        connectionId="c"
        datasets={[installs, earnings, ratings]}
        retention={RETENTION}
        canUpdate
        streams={false}
        rowCounts={{ install_rows: 1234, earning_rows: 5 }}
        {...props}
      />
      <Probe />
    </NotifyProvider>,
    locale,
  ));
}

/** The row of the dataset named `name` (in the one table shown). */
const row = (name: string) =>
  allByRole("row", undefined, byRole("table")).find((each) =>
    hasText(name, each),
  )!;

const bodyRowsOf = () =>
  allByRole("row", undefined, byRole("table")).filter(
    (each) => each.closest("tbody") !== null,
  );

/** Unmounts and clears what layers left in the body. */
async function unmountAll() {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
}
/** The switch of a dataset: named for it ("Sync <name>"). */
const switchOf = (name: string) =>
  byRole("switch", new RegExp(`^(Sync ${name}|${name} synchronisieren)$`));
const isOn = (control: HTMLElement) =>
  control.getAttribute("aria-checked") === "true";
const isReadOnly = (control: HTMLElement) =>
  control.getAttribute("aria-readonly") === "true";

async function openMenu(name: string) {
  const button = byRole(
    "button",
    new RegExp(`^(Actions for|Aktionen für) ${name}$`),
    row(name),
  );
  await act(async () => button.click());
  await waitFor(() => document.querySelector('[role="menu"]') !== null);
}
const menuItems = () =>
  allByRole("menuitem").map((item) => item.textContent?.trim());

describe("datasets table (#964, plan Task 14)", () => {
  it("lists required datasets as always synced, read-only, and optional ones with a switch", async () => {
    await mount();
    expect(hasText("Always synced", row("Install rows"))).toBe(true);
    expect(isReadOnly(switchOf("Install rows"))).toBe(true);
    expect(isOn(switchOf("Install rows"))).toBe(true);
    expect(
      hasText(
        "Not synced (turned off). Stored data stays readable.",
        row("Earnings rows"),
      ),
    ).toBe(true);
    expect(isOn(switchOf("Earnings rows"))).toBe(false);
    expect(isReadOnly(switchOf("Earnings rows"))).toBe(false);
    expect(isOn(switchOf("Rating rows"))).toBe(true);
    // Each switch has its own name ("Sync" shown), described by its
    // row's name and state.
    const control = switchOf("Rating rows");
    expect(
      document.getElementById(control.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toContain("Rating rows");
    // Rows; the retention is in the row's second line, at every width.
    expect(hasText("1,234", row("Install rows"))).toBe(true);
    expect(hasText("Kept 90 days", row("Earnings rows"))).toBe(true);
    expect(hasText("Kept until deleted", row("Install rows"))).toBe(true);
  });

  it("speaks German", async () => {
    await mount({}, "de");
    const table = byRole("table", "Datensätze dieser Quelle");
    expect(hasText("Wird immer synchronisiert", table)).toBe(true);
    expect(hasText("Nicht synchronisiert (ausgeschaltet).", table)).toBe(true);
    expect(hasText("Aufbewahrt: 90 Tage", table)).toBe(true);
  });

  it("keeps a custom API's last stream on, and is read-only with the reason for a viewer", async () => {
    await mount({
      datasets: [
        {
          ...ratings,
          key: "orders",
          name: "Orders",
          sourceId: "00000000-0000-4000-8000-000000000003",
          hasData: true,
        },
        { ...earnings, key: "refunds", name: "Refunds" },
      ],
      streams: true,
      retention: null,
    });
    expect(byRole("table", "Streams of this source")).toBeTruthy();
    expect(hasText("Synced (one stream stays on)", row("Orders"))).toBe(true);
    expect(isReadOnly(switchOf("Orders"))).toBe(true);
    await unmountAll();
    const reason =
      "Your role cannot change sources. Ask a workspace owner, admin or editor.";
    await mount({ canUpdate: false, readOnlyReason: reason });
    expect(isReadOnly(switchOf("Rating rows"))).toBe(true);
    expect(hasText(reason)).toBe(true);
    await openMenu("Earnings rows");
    const change = byRole("menuitem", /Change retention/);
    expect(change.getAttribute("aria-disabled")).toBe("true");
  });

  it("a dataset row with a 200-character name is cut with a title", async () => {
    const long = "D".repeat(200);
    await mount({ datasets: [{ ...ratings, name: long }] });
    const name = [
      ...row(long).querySelectorAll<HTMLElement>('[data-slot="truncate"]'),
    ].find((each) => each.textContent === long)!;
    expect(name).toBeTruthy();
    expect(name.className).toContain("text-ellipsis");
    Object.defineProperty(name, "scrollWidth", { value: 900 });
    Object.defineProperty(name, "clientWidth", { value: 200 });
    await act(async () => {
      name.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      name.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(name.getAttribute("title")).toBe(long);
  });

  it("a failed toggle puts the switch back and reports through notify", async () => {
    toggle.mockRejectedValue(new Error("refused"));
    refetch.mockRejectedValue(new Error("offline"));
    await mount();
    await act(async () => switchOf("Earnings rows").click());
    await waitFor(() => notice !== null);
    expect(notice!.kind).toBe("error");
    await waitFor(() => !isOn(switchOf("Earnings rows")));
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(toggle.mock.calls[0]!.slice(2)).toEqual(["earning_rows", true]);
  });

  it("a double click on a Switch sends one request", async () => {
    let resolve: (value: unknown) => void = () => {};
    toggle.mockReturnValue(new Promise((done) => (resolve = done)));
    await mount();
    const control = switchOf("Earnings rows");
    await act(async () => {
      control.click();
      control.click();
    });
    await settle(20);
    await act(async () => switchOf("Earnings rows").click());
    expect(toggle).toHaveBeenCalledTimes(1);
    await act(async () =>
      resolve({
        datasets: [installs, { ...earnings, enabled: true }, ratings],
      }),
    );
    await waitFor(() => notice?.kind === "success");
    expect(notice!.title).toBe(
      "Earnings rows is synced again. Its missed history is reloaded after the next sync.",
    );
    expect(isOn(switchOf("Earnings rows"))).toBe(true);
  });

  it("asks before turning a dataset off, with what reads it; Cancel keeps it on", async () => {
    impact.mockReturnValue(new Promise(() => {}));
    await mount();
    await act(async () => switchOf("Rating rows").click());
    await waitFor(
      () => queryByRole("dialog", "Turn off Rating rows?") !== null,
    );
    expect(hasText("Checking what reads it…")).toBe(true);
    await act(async () =>
      byRole(
        "button",
        "Cancel",
        byRole("dialog", "Turn off Rating rows?"),
      ).click(),
    );
    await settle(20);
    expect(toggle).not.toHaveBeenCalled();
    expect(isOn(switchOf("Rating rows"))).toBe(true);
  });
});

describe("what a row says about its data (fix round 1)", () => {
  it("a dataset never collected says so, and one with incomplete history is marked", async () => {
    await mount({
      datasets: [
        { ...installs, sourceId: null, hasData: false },
        earnings,
        ratings,
      ],
      incompleteKeys: ["rating_rows"],
    });
    // Both facts: why its switch cannot be turned off, and that nothing
    // is stored yet; the switch is described by them.
    expect(
      hasText("Always synced · Not collected yet", row("Install rows")),
    ).toBe(true);
    expect(isReadOnly(switchOf("Install rows"))).toBe(true);
    expect(accessibleDescription(switchOf("Install rows"))).toContain(
      "Always synced",
    );
    expect(hasText("history incomplete", row("Rating rows"))).toBe(true);
  });

  it("lets the row's line wrap (never cut to a tooltip on phones)", async () => {
    await mount({ incompleteKeys: ["earning_rows"] });
    const line = [...row("Earnings rows").querySelectorAll("*")].find(
      (element) =>
        element.children.length === 0 &&
        element.textContent?.includes("history incomplete"),
    )!;
    expect(line.closest('[data-slot="truncate"]')).toBeNull();
  });

  it("one dataset: one row, its switch and its menu", async () => {
    await mount({ datasets: [ratings] });
    expect(bodyRowsOf()).toHaveLength(1);
    expect(isOn(switchOf("Rating rows"))).toBe(true);
  });

  it("no menu where nothing in it could apply (no retention, nothing to remove)", async () => {
    await mount({ datasets: [installs, ratings], retention: null });
    expect(queryByRole("button", /^Actions for/)).toBeNull();
    await unmountAll();
    // Per row: only the turned-off dataset with stored data has a menu.
    await mount({ datasets: [installs, earnings, ratings], retention: null });
    expect(
      allByRole("button", /^Actions for/).map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual(["Actions for Earnings rows"]);
  });

  it("says when the row counts could not be loaded", async () => {
    await mount({ rowCounts: null, rowCountsFailed: true });
    expect(
      hasText("Row counts could not be loaded. Reload the page to try again."),
    ).toBe(true);
  });

  it("points to Latest observations only where that card is shown", async () => {
    await mount({ datasets: [], latestShown: true });
    expect(hasText("The newest show under Latest observations.")).toBe(true);
    await unmountAll();
    await mount({ datasets: [], latestShown: false });
    expect(hasText("Latest observations")).toBe(false);
    expect(hasText("This source keeps no data tables of its own.")).toBe(true);
  });
});

describe("removing a turned-off dataset's stored data (#1023)", () => {
  it("offers it in the row menu for a dataset turned off with stored data, to who may edit", async () => {
    await mount({
      datasets: [
        installs,
        earnings,
        {
          ...earnings,
          key: "empty",
          name: "Empty",
          hasData: false,
          removable: false,
        },
        // Nothing readable, but a staged report or an older generation.
        { ...earnings, key: "staged", name: "Staged", hasData: false },
      ],
    });
    await openMenu("Earnings rows");
    expect(menuItems()).toEqual(["Change retention…", "Remove stored data…"]);
    await unmountAll();
    for (const [name, offered] of [
      ["Staged", true],
      ["Empty", false],
      ["Install rows", false],
    ] as const) {
      await mount({
        datasets: [
          installs,
          {
            ...earnings,
            key: "empty",
            name: "Empty",
            hasData: false,
            removable: false,
          },
          { ...earnings, key: "staged", name: "Staged", hasData: false },
        ],
      });
      // A row without retention and nothing to remove has no menu at all.
      if (queryByRole("button", `Actions for ${name}`, row(name)) === null)
        expect(offered).toBe(false);
      else {
        await openMenu(name);
        expect(menuItems().includes("Remove stored data…")).toBe(offered);
      }
      await unmountAll();
    }
    await mount({}, "de");
    await openMenu("Earnings rows");
    expect(menuItems()).toContain("Gespeicherte Daten entfernen…");
  });
});

describe("freshness of a stream turned off (#964)", () => {
  it("says not synced instead of a date or a late warning", () => {
    const stream = {
      key: "earnings",
      name: "Earnings",
      kind: "periodic" as const,
      period: "month" as const,
      off: true,
      entries: [
        {
          resource: null,
          dataThrough: "2026-10-31",
          nextExpectedAt: "2026-11-05T00:00:00.000Z",
          checkedAt: "2026-12-01T00:00:00.000Z",
          advancedAt: null,
          late: false,
          overdue: false,
        },
      ],
    };
    const clock = {
      locale: "en" as const,
      now: Date.parse("2026-12-05T00:00:00Z"),
      timeZone: "UTC",
    };
    expect(freshnessLines([stream], null, {}, clock)).toEqual([
      {
        key: "earnings",
        resource: null,
        text: "Earnings not synced (turned off)",
        overdue: false,
      },
    ]);
    expect(
      freshnessLines([stream], null, {}, { ...clock, locale: "de" })[0]!.text,
    ).toBe("Earnings wird nicht synchronisiert (ausgeschaltet)");
  });
});
