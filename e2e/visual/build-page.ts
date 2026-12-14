import type { BrowserContext, Locator, Page } from "@playwright/test";

import { checkAreaPage, openAreaPage } from "./area-page.ts";
import {
  seedBuildWorkspace,
  type BuildSeedOptions,
  type BuildWorkspace,
} from "./build-seed.ts";
import type { Variant } from "./variants.ts";

/**
 * How build.visual.spec.ts opens a Build page on its seed (build-seed.ts)
 * and snaps it: the general harness (area-page.ts) on the Build seed.
 */

/**
 * A seeded workspace (`seed`: what the state needs), opened at `path`
 * (from the origin, as openAreaPage: `(s) => `/workspaces/${s.workspaceId}/screens``
 * or `/devices/approve?code=…`) in the variant's size and theme, with the
 * page's clock at the seed's.
 */
export function openBuildPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: BuildWorkspace) => string,
  seed: Omit<BuildSeedOptions, "locale"> = {},
): Promise<BuildWorkspace> {
  return openAreaPage(
    page,
    context,
    v,
    (page, locale) => seedBuildWorkspace(page, { ...seed, locale }),
    path,
  );
}

/** Snaps a Build state and checks it (checkAreaPage). */
export const checkBuildPage: typeof checkAreaPage = checkAreaPage;

/**
 * The archived original's name (`installs: ["updated"]`): the server names
 * it with the day of the swap, "Games (archived 2026-12-14)" or "Spiele
 * (archiviert 2026-12-14)", and refuses to rename an archived dashboard
 * (409 dashboard_archived), so a state that shows it masks it.
 */
export function maskArchivedName(page: Page): Locator[] {
  return [page.getByText(/\((?:archived|archiviert) \d{4}-\d{2}-\d{2}\)/)];
}
