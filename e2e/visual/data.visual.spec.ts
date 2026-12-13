import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { layoutBeforeAndAfterHydration } from "../support/first-paint.ts";
import { clientRendered } from "../support/client-rendered.ts";
import { hydrated } from "../support/hydrated.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  CONNECTED_COUNTS,
  seedDataWorkspace,
  type DataSeedOptions,
  type DataWorkspace,
} from "./data-seed.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
  forEachPageVariant,
  SIZES,
  snap,
  useSize,
  variant,
  type Variant,
} from "./variants.ts";

/**
 * The rebuilt Data pages (stage 2, plan Task 11 on), one state per test
 * in the reduced page matrix (forEachPageVariant: 10 baselines a state).
 *
 * - The seeded Data workspace (data-seed.ts) with only what the state
 *   shows (`seed` options), the browser's clock pinned to the seed's, so
 *   relative times and figures are the same in every run.
 * - The snapshot is the whole page content, its full scroll height:
 *   the content container is let out to the page's height for the shot
 *   (FULL_CONTENT), so rows, footers and empty states below the fold are
 *   in the picture at every size. The shell has its own checks
 *   (shell.visual.spec.ts).
 * - Checks that do not change with the engine run once per state, in
 *   Chromium: axe on the content at laptop in each theme (contrast
 *   differs by theme) and on the phone in light (another layout), and
 *   the 320 px sideways-overflow check once (phone, light).
 *
 * A later page task adds its state here: a test in forEachPageVariant
 * that calls openDataPage with its path and seed options, waits for what
 * makes the page ready, then checkDataPage.
 *
 * Test ids and CSS locators only (the container's Firefox crashes on
 * role queries, gallery.visual.spec.ts).
 */
const CONTENT = '[data-testid="content"]';

/**
 * Lets the content container grow to its content for a snapshot: the
 * shell's fixed height and the container's own scrolling would cut the
 * picture at the viewport.
 */
const FULL_CONTENT = `
  html, body, [data-testid="shell"] {
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
  }
  ${CONTENT} {
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
  }
  /* The page scrolls under the pointer for the shot: no hover state. */
  ${CONTENT}, ${CONTENT} * {
    pointer-events: none !important;
  }
`;

/**
 * For a page taller than the viewport with a primary action: PageHeader's
 * pinned bar watches the title in the container that no longer scrolls
 * for the shot, and Firefox may pin it meanwhile. The page is shown from
 * its top, where the bar is not pinned.
 */
const UNPINNED = `
  [data-testid="page-bar"] {
    visibility: hidden !important;
  }
`;

/**
 * For a wizard (Add source): its footer is pinned to the bottom of the
 * container that no longer scrolls for the shot, where it would cover
 * the step. It is shown after the step, where it ends.
 */
const WIZARD = `
  [data-slot="wizard-footer"] {
    position: static !important;
  }
`;

/**
 * A seeded workspace (`seed`: what the state needs), opened at `path`
 * (below the workspace) in the variant's size and theme, with the page's
 * clock at the seed's.
 */
async function openDataPage(
  page: Page,
  context: BrowserContext,
  v: Variant,
  path: (seed: DataWorkspace) => string,
  seed: Omit<DataSeedOptions, "locale"> = {},
): Promise<DataWorkspace> {
  await useSize(page, v);
  const workspace = await seedDataWorkspace(page, {
    ...seed,
    locale: v.locale,
  });
  await context.addCookies([
    { name: THEME_COOKIE, value: v.theme, url: ORIGIN },
  ]);
  // Timers keep running; only the time stands still.
  await page.clock.setFixedTime(workspace.clock);
  await page.goto(`/workspaces/${workspace.workspaceId}${path(workspace)}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", v.theme);
  await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
  return workspace;
}

/**
 * Snaps the whole content as `name` (its full height; nothing in it
 * reacts to the pointer meanwhile), then, once per state in Chromium, axe
 * and the 320 px check.
 */
async function checkDataPage(
  page: Page,
  name: string,
  v: Variant,
  options: { unpinned?: boolean; window?: boolean; wizard?: boolean } = {},
) {
  // `window`: a page that fills the height and scrolls in its own panes
  // (an editor's frame) is snapped as the window shows it.
  const full = options.window
    ? null
    : await page.addStyleTag({
        content:
          FULL_CONTENT +
          (options.unpinned ? UNPINNED : "") +
          (options.wizard ? WIZARD : ""),
      });
  await snap(page, name, v, page.getByTestId("content"));
  await full?.evaluate((style) => (style as Element).remove());

  if (test.info().project.name !== "chromium") return;
  if (v.size.name === "laptop" || v.id === "phone-en-light")
    await expectNoA11yViolations(page, [], [CONTENT]);
  if (v.id === "phone-en-light") {
    await page.setViewportSize({ width: 320, height: v.size.height });
    await expectNoHorizontalOverflow(page);
  }
}

forEachPageVariant((v) => {
  test(`sync-health ${v.id}`, async ({ page, context }) => {
    const seed = await openDataPage(page, context, v, () => "/sync");
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(
      seed.runs.byRange["24h"].runs,
    );
    // Hydrated: the relative times follow the browser's (pinned) clock.
    await clientRendered(table);
    await checkDataPage(page, "sync-health", v);
  });
});

// Seven days: more runs than a page, so the Pagination controls (previous,
// next, page entries; only previous and next on phones) are in the picture.
forEachPageVariant((v) => {
  test(`sync-health-paged ${v.id}`, async ({ page, context }) => {
    const seed = await openDataPage(page, context, v, () => "/sync?range=7d");
    expect(seed.runs.byRange["7d"].runs).toBeGreaterThan(25);
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(25);
    await expect(
      page.locator(`${CONTENT} [data-slot="pagination"] a`).first(),
    ).toBeAttached();
    await clientRendered(table);
    await checkDataPage(page, "sync-health-paged", v);
  });
});

// The Connected list: seven sources, at least two per tile (healthy,
// needs attention, setting up), one with a 60-character name, no runs.
forEachPageVariant((v) => {
  test(`connected ${v.id}`, async ({ page, context }) => {
    await openDataPage(page, context, v, () => "/sources", {
      runs: false,
      connected: true,
    });
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(
      CONNECTED_COUNTS.all,
    );
    // Hydrated: the relative words follow the browser's (pinned) clock,
    // not the server's.
    await clientRendered(table);
    await checkDataPage(page, "connected", v);
  });
});

// The Connected list in German on a phone and a tablet (Chromium, light):
// its longest chip, "Anmeldung fehlgeschlagen", beside its names in
// stacked rows (#1160); the other data pages are English only.
for (const size of SIZES.filter(
  (s) => s.name === "phone" || s.name === "tablet",
)) {
  const v = variant(size, "de", "light");
  test(`connected ${v.id}`, async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "German data pages: Chromium only");
    await openDataPage(page, context, v, () => "/sources", {
      runs: false,
      connected: true,
    });
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(
      CONNECTED_COUNTS.all,
    );
    await clientRendered(table);
    await checkDataPage(page, "connected", v);
  });
}

// The Connected list after deleting an Apple Ads connection: the lasting
// banner with the longest text and the link to Apple Ads above the list.
forEachPageVariant((v) => {
  test(`connected-banner ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      () => "/sources?keyRemoved=apple-ads",
      {
        runs: false,
        connected: true,
      },
    );
    await expect(page.locator(`${CONTENT} [data-slot="banner"]`)).toBeVisible();
    const table = page.locator(`${CONTENT} table`);
    await clientRendered(table);
    await checkDataPage(page, "connected-banner", v);
  });
});

// A source's page, Overview tab (plan Task 13): the failing Railway
// source, so the header, its one problem banner with the fix button, the
// tiles, the account, and the newest runs with the provider's errors
// (one 200 characters without a space, cut) are in the picture.
forEachPageVariant((v) => {
  test(`connection-overview ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/connections/${seed.connectionIds!.failing}`,
    );
    await expect(page.locator(`${CONTENT} [data-slot="banner"]`)).toHaveCount(
      1,
    );
    const runs = page.locator(`${CONTENT} table`);
    await expect(runs.locator('[data-slot="data-table-row"]')).toHaveCount(5);
    // Hydrated: the relative words follow the browser's (pinned) clock.
    await clientRendered(runs);
    await checkDataPage(page, "connection-overview", v);
  });
});

// Data & measures: the Tables list of a workspace with sources and a
// reference table (Sales EU), and the model "Sales overview" counted in
// its tab.
forEachPageVariant((v) => {
  test(`data-workspace ${v.id}`, async ({ page, context }) => {
    await openDataPage(page, context, v, () => "/data", {
      runs: false,
      data: true,
    });
    const table = page.locator(`${CONTENT} table`);
    await expect(
      table.locator('[data-slot="data-table-row"]').first(),
    ).toBeVisible();
    await expect(
      page.locator(`${CONTENT} [data-slot="link-tab"][aria-current="page"]`),
    ).toBeVisible();
    await checkDataPage(page, "data-workspace", v, { unpinned: true });
  });
});

// The preparation editor (?preparation=, Task 27): "Clean sales", four
// steps of Sales EU with the last selected, beside its sample; below
// 1020 px the steps' tab. The frame fills the window, its panes scroll.
forEachPageVariant((v) => {
  test(`preparation-editor ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/data?preparation=${seed.preparationId!}`,
      { sources: false, runs: false, data: true, preparation: true },
    );
    await expect(page.locator(`${CONTENT} h1`)).toHaveText("Clean sales");
    // The first check is back: the steps take clicks, the sample shows.
    await expect(
      page.locator(`${CONTENT} [aria-current="step"]:not(:disabled)`),
    ).toBeVisible();
    const table = page.locator(`${CONTENT} table`);
    await expect(table).not.toHaveAttribute("aria-busy", "true");
    if (v.size.width >= 1020)
      await expect(
        table.getByText("DE", { exact: true }).first(),
      ).toBeVisible();
    await checkDataPage(page, "preparation-editor", v, { window: true });
  });
});

// The model editor (?model=, Task 30): "Sales overview", one table (Sales
// EU), a dimension and a measure, at its Tables tab (the Measures and
// Dimensions bodies are legacy until Task 31) beside the preview before a
// first preview; below 1020 px the model's tab. The frame fills the
// window, its panes scroll.
forEachPageVariant((v) => {
  test(`model-editor ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/data?model=${seed.modelId!}`,
      { sources: false, runs: false, data: true },
    );
    await expect(page.locator(`${CONTENT} h1`)).toHaveText("Sales overview");
    // Hydrated (the parts' tabs answer): the Tables tab, the first.
    // (English: the reduced matrix; not the Model/Preview tabs.)
    const tables = page
      .locator(`${CONTENT} [role="tablist"][aria-label="Parts of the model"]`)
      .locator('[role="tab"]')
      .first();
    await expect(tables).toBeVisible();
    await expect(async () => {
      await tables.click();
      await expect(tables).toHaveAttribute("aria-selected", "true", {
        timeout: 500,
      });
    }).toPass();
    // Nothing keeps the focus ring or a hover on the tab for the shot.
    await page.mouse.move(0, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect(
      page.locator(`${CONTENT} [data-slot="empty-state"]`).last(),
    ).toBeAttached();
    await checkDataPage(page, "model-editor", v, { window: true });
  });
});

// The reference table editor (?reference=, Task 32): Sales EU, its
// fields (the key marked, the types as Selects) beside its rows in the
// editable grid; below 1020 px the fields' tab. The frame fills the
// window, its panes scroll.
forEachPageVariant((v) => {
  test(`reference-editor ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/data?reference=${encodeURIComponent(seed.referenceTableId!)}`,
      { sources: false, runs: false, data: true },
    );
    await expect(page.locator(`${CONTENT} h1`)).toHaveText("Sales EU");
    // The rows are loaded into the grid (attached: below 1020 px it is
    // the hidden tab).
    await expect(
      page.locator(`${CONTENT} [role="grid"] [role="row"]`),
    ).toHaveCount(5);
    await expect(
      page.locator(`${CONTENT} table[role="table"] [role="row"]`).first(),
    ).toBeVisible();
    await checkDataPage(page, "reference-editor", v, { window: true });
  });
});

// A table's read-only preview (?table=): Sales EU's rows in the preview
// grid, with the way to a new preparation and to the reference editor.
forEachPageVariant((v) => {
  test(`data-table-preview ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/data?table=${encodeURIComponent(seed.referenceTableId!)}`,
      { sources: false, runs: false, data: true },
    );
    // The rows, not the loading skeleton: no busy table, a value shown.
    const table = page.locator(`${CONTENT} table`);
    await expect(table).not.toHaveAttribute("aria-busy", "true");
    await expect(table.getByText("DE", { exact: true }).first()).toBeVisible();
    await checkDataPage(page, "data-table-preview", v);
  });
});

// A source's Datasets tab (plan Task 14): the failing Railway source, so
// its banner, the three data tables with their read-only switches
// ("Always synced") and retention, and the empty latest values are in the
// picture.
forEachPageVariant((v) => {
  test(`connection-datasets ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/connections/${seed.connectionIds!.failing}?tab=datasets`,
    );
    const table = page.locator(`${CONTENT} table`).first();
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(3);
    await expect(
      page.locator(`${CONTENT} [data-slot="switch"]`).first(),
    ).toBeVisible();
    await checkDataPage(page, "connection-datasets", v, { unpinned: true });
  });
});

// A source's Sync tab (plan Task 14): the failing Railway source's
// schedule (paused), its history with Reload history, and the first page
// of its runs with the provider's errors (one 200 characters without a
// space, cut) and the pagination.
forEachPageVariant((v) => {
  test(`connection-sync ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/connections/${seed.connectionIds!.failing}?tab=sync`,
    );
    const runs = page.locator(`${CONTENT} table`);
    await expect(runs.locator('[data-slot="data-table-row"]')).toHaveCount(25);
    await expect(
      page.locator(`${CONTENT} [data-slot="pagination"] a`).first(),
    ).toBeAttached();
    // Hydrated: the relative words follow the browser's (pinned) clock.
    await clientRendered(runs);
    await checkDataPage(page, "connection-sync", v, { unpinned: true });
  });
});

// A source's Settings tab (plan Task 16): the failing Railway source, so
// the banner, General (name, project), Sign-in with the refused token's
// field open, and the danger zone are in the picture, in the 720 px
// column.
forEachPageVariant((v) => {
  test(`connection-settings ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/connections/${seed.connectionIds!.failing}?tab=settings`,
    );
    await expect(page.locator(`${CONTENT} #replace-token`)).toBeVisible();
    await expect(page.locator(`${CONTENT} #danger-zone`)).toBeVisible();
    await checkDataPage(page, "connection-settings", v, { unpinned: true });
  });
});

// An outage (fix round 1 of plan Task 14): App Store sales, its sign-in
// fine and its last four syncs failed. The one banner (what fails, since
// when, the last error, the next try, Sync now and the runs), the
// account's status apart from its sign-in, and the runs with the whole
// 300-character error under the newest, on Overview and on Sync.
for (const [name, tab] of [
  ["connection-overview-outage", ""],
  ["connection-sync-outage", "?tab=sync"],
] as const)
  forEachPageVariant((v) => {
    test(`${name} ${v.id}`, async ({ page, context }) => {
      await openDataPage(
        page,
        context,
        v,
        (seed) => `/connections/${seed.connected!.ids.outage}${tab}`,
        { connected: true },
      );
      await expect(page.locator(`${CONTENT} [data-slot="banner"]`)).toHaveCount(
        1,
      );
      const runs = page.locator(`${CONTENT} table`);
      await expect(runs.locator('[data-slot="data-table-row"]')).toHaveCount(5);
      await clientRendered(runs);
      await checkDataPage(page, name, v, { unpinned: true });
    });
  });

// Add source (plan Task 19), step 1: the connector grid over the whole
// width, a search and the category, the standing of the connectors the
// seeded workspace already has (one needs attention), the custom API
// cards and the pinned footer.
forEachPageVariant((v) => {
  test(`add-source-choose ${v.id}`, async ({ page, context }) => {
    await openDataPage(page, context, v, () => "/connections/new", {
      runs: false,
      connected: true,
    });
    const grid = page.locator(`${CONTENT} [data-slot="card-link"]`);
    await expect(grid.first()).toBeVisible();
    // Hydrated: the search field takes input.
    await hydrated(page.locator(`${CONTENT} input[type="search"]`));
    await checkDataPage(page, "add-source-choose", v, { wizard: true });
  });
});

// Add source, step 2 for a token connector (Vercel): the Stepper on step
// 2 of 4 (its phone form below 720 px), the name, the token with its
// setup guide open, in the 720 px column, and the footer's one primary
// action.
forEachPageVariant((v) => {
  test(`add-source-connect ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      () => "/connections/new?connector=vercel&step=connect",
      { runs: false },
    );
    await expect(page.locator(`${CONTENT} #connection-token`)).toBeVisible();
    await hydrated(page.locator(`${CONTENT} #connection-token`));
    await checkDataPage(page, "add-source-connect", v, { wizard: true });
  });
});

// Custom APIs (plan Task 20): the list with "Show archived" on, so every
// status shows (In use, none, Archived) and the 60-character name; the
// toolbar with the search and the switch; Updated in words.
forEachPageVariant((v) => {
  test(`custom-apis-list ${v.id}`, async ({ page, context }) => {
    await openDataPage(page, context, v, () => "/custom-apis?archived=1", {
      sources: false,
      customApis: true,
    });
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(4);
    await hydrated(page.locator(`${CONTENT} input[type="search"]`));
    // Hydrated: words stand in for the server's date.
    await expect(table.locator("time").first()).not.toHaveText(/\d{4}$/);
    await checkDataPage(page, "custom-apis-list", v);
  });
});

// A custom API's page on its Connections tab: the header (back link,
// name, version chip, Connect and the menu), the three tabs, and its two
// connections as the Connected list shows them (one failing).
forEachPageVariant((v) => {
  test(`custom-api-detail ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/custom-apis/${seed.customApis!.shopId}?tab=connections`,
      { sources: false, customApis: true },
    );
    const table = page.locator(`${CONTENT} table`);
    await expect(table.locator('[data-slot="data-table-row"]')).toHaveCount(2);
    await expect(table.locator("time").first()).not.toHaveText(/\d{4}$/);
    await checkDataPage(page, "custom-api-detail", v);
  });
});

// The custom API builder's Request step on a saved custom API's Builder
// tab (plan Task 22): the Stepper across the frame, the step's heading,
// the method beside the path, the query parameter and header rows, the
// connection values and the test action in the 720 px column, and the
// footer after the step.
forEachPageVariant((v) => {
  test(`custom-api-builder-request ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/custom-apis/${seed.customApis!.shopId}?step=request`,
      { sources: false, customApis: true },
    );
    const path = page.locator(`${CONTENT} #custom-api-path`);
    await expect(path).toHaveValue("/stats");
    await hydrated(path);
    await checkDataPage(page, "custom-api-builder-request", v, {
      wizard: true,
    });
  });
});

// A saved custom API's Builder tab on Response (plan Task 23): without a
// test, the field mapping (name, source path, type with its select, the
// Key and Time marks, the row menus) in its frame, in the 720 px column.
forEachPageVariant((v) => {
  test(`custom-api-builder-response ${v.id}`, async ({ page, context }) => {
    await openDataPage(
      page,
      context,
      v,
      (seed) => `/custom-apis/${seed.customApis!.shopId}?step=response`,
      { sources: false, customApis: true },
    );
    const mapping = page.locator(`${CONTENT} [data-slot="field-mapping"]`);
    await expect(mapping.getByRole("table")).toBeVisible();
    await hydrated(mapping.getByRole("combobox").first());
    await checkDataPage(page, "custom-api-builder-response", v, {
      wizard: true,
    });
  });
});

/**
 * No layout shift after load (#1109), in every engine: the cut tables of
 * Sync health and the Connected list decide their layout by CSS, so the
 * server's render (measured with the page's scripts held back) shows the
 * same columns, the same stacked or column layout and the same row lines
 * as after hydration, at 768 and 1024 px, in English and German. No
 * snapshot.
 */
for (const locale of ["en", "de"] as const)
  test(`table layout without a shift ${locale}`, async ({ page }) => {
    test.setTimeout(240_000);
    const seed = await seedDataWorkspace(page, { locale, connected: true });
    const labels =
      locale === "de"
        ? ["Synchronisierungsläufe", "Verbundene Quellen"]
        : ["Sync runs", "Connected sources"];
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const [path, label] of [
        ["/sync?range=7d", labels[0]!],
        ["/sources", labels[1]!],
      ] as const) {
        const { before, after } = await layoutBeforeAndAfterHydration(
          page,
          `/workspaces/${seed.workspaceId}${path}`,
          label,
        );
        expect(before, `${path} at ${width}px`).not.toBeNull();
        expect(after, `${path} at ${width}px`).toEqual(before);
      }
    }
  });
