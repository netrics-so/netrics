import type { BrowserContext, Page } from "@playwright/test";

import { checkAreaPage, openAreaPage } from "./area-page.ts";
import {
  seedDataWorkspace,
  type DataSeedOptions,
  type DataWorkspace,
} from "./data-seed.ts";
import type { Variant } from "./variants.ts";

/**
 * How data.visual.spec.ts opens a seeded Data page and snaps its whole
 * content: the general harness (area-page.ts) on the Data seed, under the
 * names the spec has always used, so no snapshot moves.
 */
export { CONTENT } from "./area-page.ts";

/**
 * A seeded workspace (`seed`: what the state needs), opened at `path`
 * (below the workspace) in the variant's size and theme, with the page's
 * clock at the seed's.
 */
export function openDataPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: DataWorkspace) => string,
  seed: Omit<DataSeedOptions, "locale"> = {},
): Promise<DataWorkspace> {
  return openAreaPage(
    page,
    context,
    v,
    (page, locale) => seedDataWorkspace(page, { ...seed, locale }),
    (workspace) => `/workspaces/${workspace.workspaceId}${path(workspace)}`,
  );
}

/**
 * Snaps the whole content as `name` (its full height; nothing in it
 * reacts to the pointer meanwhile), then, once per state in Chromium, axe
 * and the 320 px check.
 */
export const checkDataPage: typeof checkAreaPage = checkAreaPage;
