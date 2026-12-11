// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole } from "@/test/roles";

import { ObservationsTable, type ObservationRow } from "./observations-table";

// Latest observations on the Datasets tab (#623, plan Task 14): rows that
// differ only by their breakdown (downloads per country) must be told
// apart at every width, so the breakdown is part of the row's name cell,
// not a column that hides below 1020 px.

const row = (country: string, value: string): ObservationRow => ({
  id: `downloads/${country}`,
  metric: "Downloads",
  metricKey: "app_store.downloads",
  resource: "Weather app",
  breakdown: `Country ${country}`,
  day: "2026-12-09",
  value,
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("ObservationsTable", () => {
  it("puts each row's breakdown in its first cell, so rows per country differ at every width", async () => {
    ({ unmount } = await mountI18n(
      <ObservationsTable
        rows={[row("DE", "12"), row("FR", "40")]}
        emptyText="No observations ingested yet."
      />,
    ));
    const table = byRole("table", "Latest observations of this source");
    const firstCells = allByRole("row", undefined, table)
      .filter((each) => each.closest("tbody") !== null)
      .map(
        (each) =>
          allByRole("cell", undefined, each)[0]!.querySelector(
            '[data-slot="data-table-name"]',
          )!.textContent,
      );
    expect(firstCells).toEqual(["DownloadsCountry DE", "DownloadsCountry FR"]);
    // It wraps, never cut to a tooltip (phones).
    const line = [...table.querySelectorAll("*")].find(
      (element) =>
        element.children.length === 0 && element.textContent === "Country DE",
    )!;
    expect(line.closest('[data-slot="truncate"]')).toBeNull();
    // No column that hides by width holds it.
    expect(
      allByRole("columnheader", undefined, table).map((th) => th.textContent),
    ).not.toContain("Breakdown");
  });
});
