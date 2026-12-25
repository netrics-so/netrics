import type { Locator, Page } from "@playwright/test";

import { dashboardsDe } from "../../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../../apps/web/src/messages/dashboards/en.ts";
import { screensDe } from "../../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../../apps/web/src/messages/screens/en.ts";
import type { Locale } from "./labels.ts";

/*
 * The shared filter bar of the dashboard page and the Studio (web UI
 * redesign, stage 5, Task 18) for the journeys, by role and name: the
 * bar is a search landmark "Filters"; from 720 px each filter is a
 * button "Region: All" opening a popover (a dialog named after the
 * filter) with the filter's value field and Done; below 720 px one
 * button "Filters" opens a sheet with every filter.
 */

/** The bar's words in `locale`. */
export function filterBarText(locale: Locale): typeof dashboardsEn.filterBar {
  return (locale === "de" ? dashboardsDe : dashboardsEn)
    .filterBar as typeof dashboardsEn.filterBar;
}

/** The value field's words (the screen flyout's, which it mirrors). */
function valueText(locale: Locale): typeof screensEn.screens.flyout {
  return (locale === "de" ? screensDe : screensEn).screens
    .flyout as typeof screensEn.screens.flyout;
}

/** The filter bar (the page's, or the Studio's above the stage). */
export function filterBar(page: Page, locale: Locale): Locator {
  return page.getByRole("search", {
    name: filterBarText(locale).label,
    exact: true,
  });
}

/**
 * The buttons of the bar that open a filter's popover (they say whether
 * it is expanded): not Reset filters.
 */
export function filterTriggers(bar: Locator): Locator {
  return bar.getByRole("button").and(bar.locator("[aria-expanded]"));
}

function escapeText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A filter's button by the filter's label ("Region: …"). */
export function filterButton(bar: Locator, name: string): Locator {
  return filterTriggers(bar).filter({
    hasText: new RegExp(`^${escapeText(name)}: `),
  });
}

/** A filter's open popover (a dialog named after the filter). */
export function filterPopover(page: Page, name: string): Locator {
  return page.getByRole("dialog", { name, exact: true });
}

/** Opens a filter's popover from its button and returns the popover. */
export async function openFilter(
  page: Page,
  locale: Locale,
  name: string,
): Promise<Locator> {
  await filterButton(filterBar(page, locale), name).click();
  const popover = filterPopover(page, name);
  await popover.waitFor();
  return popover;
}

/**
 * A values filter's field inside `within` (a popover or the sheet): the
 * Combobox named after the filter.
 */
export function filterValuesField(within: Locator, name: string): Locator {
  return within.getByRole("combobox", { name, exact: true });
}

/** The options a values field's open list shows. */
export function filterValueOptions(page: Page): Locator {
  return page.getByRole("listbox").getByRole("option");
}

/**
 * Opens a values filter's list inside `within`, waits for its values and
 * returns them (close it with `closeValues`).
 */
export async function openValues(
  page: Page,
  within: Locator,
  name: string,
): Promise<Locator> {
  await filterValuesField(within, name).click();
  const options = filterValueOptions(page);
  await options.first().waitFor();
  return options;
}

/** Closes an open values list (Escape closes only it, not the popover). */
export async function closeValues(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await page.getByRole("listbox").waitFor({ state: "hidden" });
}

/**
 * Takes `value` as typed in a values field's search: the value as the
 * data lists it, else as typed ("Use “Example app”").
 */
export async function typeValue(
  page: Page,
  locale: Locale,
  value: string,
): Promise<void> {
  const words = valueText(locale);
  await page
    .getByRole("combobox", { name: words.valuesSearch, exact: true })
    .fill(value);
  await page
    .getByRole("option", {
      name: words.useValue.replace("{value}", value),
      exact: true,
    })
    .or(page.getByRole("option", { name: value, exact: true }))
    .first()
    .click();
}
