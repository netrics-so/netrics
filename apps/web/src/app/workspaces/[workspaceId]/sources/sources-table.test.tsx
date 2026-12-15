// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { formatsEn } from "@/messages/formats/en";
import { sourcesEn } from "@/messages/sources/en";

import {
  ConnectedList,
  ConnectedListSkeleton,
  type SourceRow,
} from "./sources-table";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace, refresh: () => {} }),
}));

const t = sourcesEn.sources.connectedList;

const row = (
  id: string,
  name: string,
  health: SourceRow["state"]["health"],
  setupPending = false,
): SourceRow => ({
  id,
  name,
  connectorId: id === "r" ? "railway" : "demo",
  connectorName: id === "r" ? "Railway" : "Demo",
  version: "1.0.0",
  setupPending,
  state: {
    health,
    authState: health === "auth_failed" ? "auth_failed" : "ok",
    lastSuccessAt: null,
    nextDueAt: null,
    rateLimitedUntil: null,
  },
});

const ROWS = [
  row("w", "Website", "ok"),
  row("r", "Railway apps", "auth_failed"),
  row("p", "Product", "pending", true),
];

const LOGOS = { railway: '<svg xmlns="http://www.w3.org/2000/svg"/>' };

let unmount: (() => Promise<void>) | null = null;
let writes: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  writes?.mockRestore();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

async function mount(query = "", rows = ROWS) {
  window.history.replaceState(null, "", `/workspaces/w1/sources${query}`);
  writes = vi.spyOn(window.history, "replaceState");
  ({ unmount } = await mountI18n(
    <ConnectedList workspaceId="w1" rows={rows} logos={LOGOS} canCreate />,
  ));
}

const url = () => window.location.pathname + window.location.search;

/** The rows' names: the first line of each name cell. */
const names = () =>
  [
    ...document.querySelectorAll(
      'tbody [data-slot="data-table-link"] [data-slot="data-table-name"] [data-slot="truncate"]:first-child',
    ),
  ].map((name) => name.textContent);
const tile = (label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
  ].find((button) => button.textContent?.startsWith(label))!;
const searchbox = () =>
  document.querySelector<HTMLInputElement>('input[type="search"]')!;
const count = () =>
  document.querySelector('[role="search"] [aria-live="polite"]')?.textContent;

async function type(value: string) {
  const input = searchbox();
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("ConnectedList", () => {
  it("gives way at the same widths as its skeleton, whatever the rows' states, and the skeleton has no Sort by control", async () => {
    const frame = () =>
      (document.querySelector('[data-slot="data-table"]') as HTMLElement).style
        .containerName;
    ({ unmount } = await mountI18n(<ConnectedListSkeleton />));
    const skeleton = frame();
    // Stacking, dropping and the chip under the name (#1180) alike.
    expect(skeleton).toMatch(/^dt-s-\d+ dt-d-\d+ dt-n-\d+$/);
    expect(
      document.querySelector('[data-slot="data-table-sort-by"]'),
    ).toBeNull();
    await unmount();
    for (const rows of [[ROWS[0]!], ROWS]) {
      await mount("", rows);
      expect(frame()).toBe(skeleton);
      await unmount!();
      unmount = null;
    }
  });

  it("a tile filters the rows, writes the URL in place, and its figure is the table's total", async () => {
    await mount("?keep=1");
    expect(names()).toEqual(["Product", "Railway apps", "Website"]);
    expect(tile(t.tiles.all).getAttribute("aria-pressed")).toBe("true");
    await act(async () => tile(t.tiles.attention).click());
    // The unfinished setup needs attention too (#1191), as in the badge.
    expect(names()).toEqual(["Product", "Railway apps"]);
    expect(tile(t.tiles.attention).textContent).toContain("2");
    expect(url()).toBe("/workspaces/w1/sources?keep=1&filter=attention");
    // In place, the way Next takes it over: state null, no navigation.
    expect(writes).toHaveBeenLastCalledWith(
      null,
      "",
      "/workspaces/w1/sources?keep=1&filter=attention",
    );
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    // Pressed again: back to All.
    await act(async () => tile(t.tiles.attention).click());
    expect(tile(t.tiles.all).getAttribute("aria-pressed")).toBe("true");
    expect(url()).toBe("/workspaces/w1/sources?keep=1");
  });

  it("starts from the URL's filter and search, and Clear filters empties both", async () => {
    await mount("?filter=healthy&q=zzz");
    expect(searchbox().value).toBe("zzz");
    expect(names()).toEqual([]);
    expect(document.body.textContent).toContain(t.filteredTitle);
    const clear = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.clearFilters,
    )!;
    await act(async () => clear.click());
    expect(names()).toHaveLength(3);
    expect(url()).toBe("/workspaces/w1/sources");
  });

  it("writes the search to the URL once typing pauses, not per keystroke; rows and count agree meanwhile", async () => {
    await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await type("r");
    await type("ra");
    await type("rai");
    expect(writes).not.toHaveBeenCalled();
    // Rows and the count follow the same search in the same render.
    expect(names()).toEqual(["Railway apps"]);
    expect(count()).toBe("1 of 3");
    await act(async () => vi.advanceTimersByTime(300));
    expect(writes).toHaveBeenCalledOnce();
    expect(url()).toBe("/workspaces/w1/sources?q=rai");
  });

  it("writes a pending search at once when the field loses the focus", async () => {
    await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await type("web");
    expect(url()).toBe("/workspaces/w1/sources");
    await act(async () => {
      searchbox().dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    expect(url()).toBe("/workspaces/w1/sources?q=web");
  });

  it("matches the search however the text is written", async () => {
    await mount("?q=RAILWAY");
    expect(names()).toEqual(["Railway apps"]);
  });

  it("takes each connector's logo from the map, once per connector", async () => {
    await mount();
    const images = document.querySelectorAll('tbody img[src^="data:"]');
    expect(images).toHaveLength(1);
  });

  it("says Paused for a source whose credentials failed, the reason readable under its name", async () => {
    await mount();
    const cells = [...document.querySelectorAll("tbody td")];
    expect(cells.some((cell) => cell.textContent === t.nextSyncPaused)).toBe(
      true,
    );
    // Not a hover-only title: text in the row, for keyboard and touch.
    const name = [
      ...document.querySelectorAll('[data-slot="data-table-name"]'),
    ].find((cell) => cell.textContent?.includes("Railway apps"));
    expect(name?.textContent).toContain(
      formatsEn.formats.nextSync.pausedCredentials,
    );
    expect(document.querySelector("tbody span[title]")).toBeNull();
    // Whole on phones, where the line under the name is cut.
    const detail = [
      ...document.querySelectorAll('[data-slot="data-table-detail"]'),
    ].find((cell) =>
      cell.textContent?.endsWith(formatsEn.formats.nextSync.pausedCredentials),
    );
    expect(detail).toBeDefined();
    // Shown, but announced once (the link's name holds it already).
    expect(
      detail?.querySelector('[aria-hidden="true"]')?.textContent,
    ).toContain(formatsEn.formats.nextSync.pausedCredentials);
    // The connector moved to the row's line ("Connector: Railway 0.1.0").
    const row = detail!.closest("tr")!;
    expect(
      [...row.querySelectorAll('[data-slot="data-table-secondary-item"]')].map(
        (item) => item.textContent?.split(":")[0],
      ),
    ).toEqual([t.columns.connector, t.columns.nextSync]);
  });

  it("puts the sort in the URL, and starts from it", async () => {
    await mount("?keep=1");
    const header = (label: string) =>
      [...document.querySelectorAll("thead button")].find(
        (button) => button.textContent === label,
      ) as HTMLButtonElement;
    await act(async () => header(t.columns.status).click());
    expect(url()).toBe("/workspaces/w1/sources?keep=1&sort=status");
    expect(names()[0]).toBe("Railway apps");
    await act(async () => header(t.columns.status).click());
    expect(url()).toBe("/workspaces/w1/sources?keep=1&sort=-status");
    expect(names()[0]).toBe("Website");
    await unmount?.();
    await mount("?sort=-name");
    expect(names()).toEqual(["Website", "Railway apps", "Product"]);
    expect(
      document
        .querySelector('th[aria-sort="descending"]')
        ?.textContent?.includes(t.columns.name),
    ).toBe(true);
  });

  it("pages a long list by 50, sorted across all pages; the page is in the URL and a filter goes back to page 1", async () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      row(`s${i}`, `Source ${String(120 - i).padStart(3, "0")}`, "ok"),
    );
    await mount("", many);
    expect(names()).toHaveLength(50);
    // Sorted before paging: page 1 starts with the first name of all.
    expect(names()[0]).toBe("Source 001");
    const nav = document.querySelector(`nav[aria-label="${t.pagesLabel}"]`);
    expect(nav?.textContent).toContain("1–50 of 120");
    const third = nav!.querySelector<HTMLAnchorElement>(
      `a[aria-label="${t.page.replace("{page}", "3")}"]`,
    )!;
    expect(third.getAttribute("href")).toBe("/workspaces/w1/sources?page=3");
    await act(async () => third.click());
    expect(names()).toHaveLength(20);
    expect(names()[0]).toBe("Source 101");
    expect(url()).toBe("/workspaces/w1/sources?page=3");
    expect(push).not.toHaveBeenCalled();
    await act(async () => tile(t.tiles.healthy).click());
    expect(url()).toBe("/workspaces/w1/sources?filter=healthy");
    expect(names()[0]).toBe("Source 001");
  });

  it("shows no pagination for one page, and clamps a page past the end", async () => {
    await mount("?page=9");
    expect(names()).toHaveLength(3);
    expect(
      document.querySelector(`nav[aria-label="${t.pagesLabel}"]`),
    ).toBeNull();
  });

  it("without sources: the first-use empty state, no tiles, Add source only for creators", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources");
    ({ unmount } = await mountI18n(
      <ConnectedList workspaceId="w1" rows={[]} logos={{}} canCreate={false} />,
    ));
    expect(document.body.textContent).toContain(t.emptyTitle);
    expect(document.querySelector("button[aria-pressed]")).toBeNull();
    expect(document.querySelector('a[href$="/connections/new"]')).toBeNull();
  });
});
