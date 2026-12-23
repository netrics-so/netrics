import type { Locator } from "@playwright/test";

/**
 * The triggers of a shared filter bar (`filters`, its region): the
 * buttons that say whether their popover is expanded, and not a button
 * inside an open popover (the group named after its filter), such as
 * "Browse values", which says so too. By role and attributes only.
 */
export function filterTriggers(filters: Locator): Locator {
  return filters
    .getByRole("button")
    .and(filters.locator('[aria-expanded]:not([role="group"] *)'));
}
