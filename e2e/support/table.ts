import type { Locator } from "@playwright/test";

/**
 * The body rows of a table found by role (`getByRole("table", { name })`):
 * its rows without the header row, which holds the column headers.
 */
export function bodyRows(table: Locator): Locator {
  return table
    .getByRole("row")
    .filter({ hasNot: table.page().getByRole("columnheader") });
}
