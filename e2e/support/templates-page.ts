import type { Page } from "@playwright/test";

import { dashboardsDe } from "../../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../../apps/web/src/messages/dashboards/en.ts";
import { fill, type Locale } from "./labels.ts";

/**
 * The Templates index (stage 3, plan Task 21) as the journeys find it:
 * its cards by title, its Installed table's rows, row links and menus,
 * by role and name in `locale`.
 */

export const templatesText = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function templates(page: Page, locale: Locale) {
  const t = templatesText(locale);
  const p = t.templatesPage;
  const grid = page.getByRole("list", { name: p.start.label });
  const table = page.getByRole("table", { name: p.table.label });
  const titles = {
    stores: t.storeTemplate.title,
    developer: t.developerTemplate.title,
    overview: p.cards.overview.title,
    brand: p.cards.brand.title,
    blank: p.cards.blank.title,
  };
  return {
    p,
    u: t.storeUpdate,
    titles,
    grid,
    table,
    // A card is one link named by its title first (a disabled one is a
    // role="link" without href).
    card: (title: string) =>
      grid.getByRole("link", { name: new RegExp(`^${escape(title)}`) }),
    row: (name: string) => table.getByRole("row", { name: new RegExp(name) }),
    rowLink: (name: string) =>
      table.getByRole("link", { name: new RegExp(`^${escape(name)}`) }),
    rowMenu: (name: string) =>
      table.getByRole("button", { name: fill(p.menuLabel, { name }) }),
  };
}
