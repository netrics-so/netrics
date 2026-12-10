// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { sourcesEn } from "@/messages/sources/en";

import { ConnectedList, type SourceRow } from "./sources-table";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspaces/w1/sources",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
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
  connectorName: id === "r" ? "Railway" : "Demo",
  version: "1.0.0",
  logo: null,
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

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

/** The row links' names (without the decorative connector mark). */
const names = () =>
  [...document.querySelectorAll('tbody [data-slot="data-table-link"]')].map(
    (link) => {
      const copy = link.cloneNode(true) as Element;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
      return copy.textContent;
    },
  );
const tile = (label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
  ].find((button) => button.textContent?.startsWith(label))!;

describe("ConnectedList", () => {
  it("a tile filters the rows, mirrors the URL, and its figure is the table's total", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources?keep=1");
    ({ unmount } = await mountI18n(
      <ConnectedList
        workspaceId="w1"
        rows={ROWS}
        initial={{ filter: "all", search: "" }}
        canCreate
      />,
    ));
    expect(names()).toEqual(["Product", "Railway apps", "Website"]);
    expect(tile(t.tiles.all).getAttribute("aria-pressed")).toBe("true");
    await act(async () => tile(t.tiles.attention).click());
    expect(names()).toEqual(["Railway apps"]);
    expect(tile(t.tiles.attention).textContent).toContain("1");
    expect(window.location.pathname + window.location.search).toBe(
      "/workspaces/w1/sources?keep=1&filter=attention",
    );
    // Pressed again: back to All.
    await act(async () => tile(t.tiles.attention).click());
    expect(tile(t.tiles.all).getAttribute("aria-pressed")).toBe("true");
    expect(window.location.search).toBe("?keep=1");
  });

  it("starts from the URL's filter and search, and offers Clear filters when nothing matches", async () => {
    ({ unmount } = await mountI18n(
      <ConnectedList
        workspaceId="w1"
        rows={ROWS}
        initial={{ filter: "healthy", search: "zzz" }}
        canCreate
      />,
    ));
    expect(names()).toEqual([]);
    expect(document.body.textContent).toContain(t.filteredTitle);
    const clear = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.clearFilters,
    )!;
    await act(async () => clear.click());
    expect(names()).toHaveLength(3);
  });

  it("without sources: the first-use empty state, no tiles, Add source only for creators", async () => {
    ({ unmount } = await mountI18n(
      <ConnectedList
        workspaceId="w1"
        rows={[]}
        initial={{ filter: "all", search: "" }}
        canCreate={false}
      />,
    ));
    expect(document.body.textContent).toContain(t.emptyTitle);
    expect(document.querySelector("button[aria-pressed]")).toBeNull();
    expect(document.querySelector('a[href$="/connections/new"]')).toBeNull();
  });
});
