// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncRun } from "@netrics/contracts";

import { UrlStateProvider } from "@/components/data-area/use-url-state";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { allByRole, byRole, hasText, queryByRole } from "@/test/roles";

import { ConnectionRunsTable } from "./connection-runs-table";
import { clampedRunsPage, connectionRunsHref, runsPageOf } from "./runs-page";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: () => {}, refresh: () => {} }),
}));

// The Sync tab's run history (plan Task 14): paged on the server, 25 to a
// page, `?page=` beside `?tab=sync`, with the Sync health table's words.

const BASE = "/workspaces/w/connections/c";
const NOW = Date.parse("2026-12-10T12:00:00Z");

function run(i: number, overrides: Partial<SyncRun> = {}): SyncRun {
  const started = new Date(NOW - (i + 1) * 3_600_000).toISOString();
  return {
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    mode: "incremental",
    status: "succeeded",
    requestedFrom: started,
    requestedTo: started,
    cursorBefore: null,
    cursorAfter: null,
    attempt: 1,
    startedAt: started,
    finishedAt: new Date(Date.parse(started) + 65_000).toISOString(),
    errorClass: null,
    errorMessage: null,
    errorCode: null,
    observationsWritten: 1200,
    ...overrides,
  };
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  window.history.replaceState(null, "", `${BASE}?tab=sync&page=2`);
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  push.mockReset();
  vi.useRealTimers();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

async function mount(
  props: Partial<Parameters<typeof ConnectionRunsTable>[0]> = {},
  locale: "en" | "de" = "en",
) {
  ({ unmount } = await mountI18n(
    <UrlStateProvider>
      <ConnectionRunsTable
        basePath={BASE}
        runs={Array.from({ length: 25 }, (_, i) => run(25 + i))}
        page={2}
        total={62}
        pageSize={25}
        rowCounts
        emptyText="No sync runs yet — the initial backfill is queued."
        {...props}
      />
    </UrlStateProvider>,
    locale,
  ));
}

const table = () => byRole("table", "Sync runs of this source");
const bodyRows = () =>
  allByRole("row", undefined, table()).filter(
    (row) => row.closest("tbody") !== null,
  );

describe("the Sync tab's runs (plan Task 14)", () => {
  it("reads ?page= like Sync health: digits from 1, anything else is the first", () => {
    expect(runsPageOf({ tab: "sync", page: "3" })).toBe(3);
    for (const page of ["0", "-1", "abc", "1.5", undefined])
      expect(runsPageOf({ page })).toBe(1);
    expect(runsPageOf({ page: ["2", "3"] })).toBe(1);
  });

  it("the runs table with ?page past the end shows the last page", () => {
    // 62 runs are three pages: page 9 goes to 3, a page that exists stays.
    expect(clampedRunsPage(9, 62, 25)).toBe(3);
    expect(clampedRunsPage(3, 62, 25)).toBeNull();
    expect(clampedRunsPage(1, 62, 25)).toBeNull();
    // No runs: one empty page.
    expect(clampedRunsPage(2, 0, 25)).toBe(1);
    expect(clampedRunsPage(1, 0, 25)).toBeNull();
    // Its URL keeps the tab; the first page has no page parameter.
    expect(connectionRunsHref(BASE, 3)).toBe(`${BASE}?tab=sync&page=3`);
    expect(connectionRunsHref(BASE, 1)).toBe(`${BASE}?tab=sync`);
  });

  it("lists the page's runs with the Sync health columns but the source, and pages with ?tab=sync&page=", async () => {
    await mount();
    expect(bodyRows()).toHaveLength(25);
    const headers = allByRole("columnheader", undefined, table()).map((th) =>
      th.textContent?.trim(),
    );
    // The error is no column: a failed run's whole error is a line
    // under its start.
    expect(headers).toEqual([
      "Started",
      "Result",
      "Mode",
      "Duration",
      "Rows written",
    ]);
    expect(hasText("1 min 5 s", bodyRows()[0]!)).toBe(true);
    expect(hasText("1,200", bodyRows()[0]!)).toBe(true);
    expect(hasText("62 runs")).toBe(true);
    const pages = byRole("navigation", "Pages of runs");
    expect(hasText("26–50 of 62", pages)).toBe(true);
    const next = byRole("link", "Next", pages);
    expect(next.getAttribute("href")).toBe(`${BASE}?tab=sync&page=3`);
    await click(next);
    expect(push).toHaveBeenCalledWith(`${BASE}?tab=sync&page=3`, {
      scroll: false,
    });
    const previous = byRole("link", "Previous", pages);
    expect(previous.getAttribute("href")).toBe(`${BASE}?tab=sync`);
  });

  it("shows a failed run's error with the provider's words in English, marked as such", async () => {
    await mount(
      {
        runs: [
          run(0, {
            status: "failed",
            errorClass: "transient",
            errorMessage: "Railway is not answering right now (503).",
          }),
        ],
        page: 1,
        total: 1,
        rowCounts: false,
      },
      "de",
    );
    const table = byRole("table", "Synchronisierungsläufe dieser Quelle");
    expect(hasText("Fehlgeschlagen", table)).toBe(true);
    // In the row's first cell, whole, the provider's words marked English.
    const row = allByRole("row", undefined, table).find(
      (each) => each.closest("tbody") !== null,
    )!;
    const first = allByRole("cell", undefined, row)[0]!;
    expect(first.textContent).toContain(
      "Vorübergehender Fehler: Railway is not answering right now (503).",
    );
    const english = first.querySelector('[lang="en"]');
    expect(english?.textContent).toBe(
      "Railway is not answering right now (503).",
    );
    // Whole in the text, not in a title.
    expect(first.querySelector('[title*="Railway"]')).toBeNull();
    // A custom API writes no observations: no row count.
    expect(
      queryByRole("columnheader", "Geschriebene Zeilen", table),
    ).toBeNull();
    // One page: no pagination.
    expect(queryByRole("navigation", "Seiten der Läufe")).toBeNull();
  });

  it("offers Show the whole error by the error's rendered height: over four lines yes, within them no", async () => {
    // jsdom has no layout: an error line is as tall as its text needs,
    // 20 px a line at about 60 characters, in a box clamped to 4 lines.
    const lines = (element: HTMLElement) =>
      Math.ceil((element.textContent ?? "").length / 60);
    const height = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return lines(this) * 20;
      });
    const box = vi
      .spyOn(HTMLElement.prototype, "clientHeight", "get")
      .mockImplementation(function (this: HTMLElement) {
        return Math.min(lines(this), 4) * 20;
      });
    const words = (n: number) =>
      Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
    const short = words(40); // about 160 characters: 3 lines
    const long = words(80); // about 350 characters: 6 lines
    try {
      await mount({
        runs: [
          run(0, {
            status: "failed",
            errorClass: "contract",
            errorMessage: short,
          }),
          run(1, {
            status: "failed",
            errorClass: "contract",
            errorMessage: long,
          }),
        ],
        page: 1,
        total: 2,
      });
      const [shortRow, longRow] = bodyRows();
      expect(hasText(short, shortRow!)).toBe(true);
      expect(
        queryByRole("button", "Show the whole error", shortRow!),
      ).toBeNull();
      const more = byRole("button", "Show the whole error", longRow!);
      expect(more.getAttribute("aria-expanded")).toBe("false");
      // The whole text is in the row (clamped until opened).
      expect(hasText(long, longRow!)).toBe(true);
      await click(more);
      expect(
        byRole("button", "Show less", longRow!).getAttribute("aria-expanded"),
      ).toBe("true");
    } finally {
      height.mockRestore();
      box.mockRestore();
    }
  });

  it("says why there is no run yet", async () => {
    await mount({ runs: [], page: 1, total: 0 });
    // Inside the table's frame.
    expect(hasText("No sync runs yet — the initial backfill is queued.")).toBe(
      true,
    );
    expect(bodyRows()).toHaveLength(0);
    expect(queryByRole("navigation", "Pages of runs")).toBeNull();
  });
});
