import { expect, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { screenEn } from "../../apps/web/src/messages/screen/en.ts";
import { shellEn } from "../../apps/web/src/messages/shell/en.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { labels } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { startWorkspace } from "../support/session.ts";
import { installWithConnections, ownerUrl } from "../support/store-template.ts";
import { WIDGET_TYPES } from "@netrics/domain";

import {
  SEEDED_WIDGET_TYPES,
  seedValuesDashboard,
  WIDGETS_SCREEN,
  widgetsDashboard,
} from "./values-dashboard.ts";
import { holdResizeDuringSnaps, test } from "./capture-resize.ts";
import { settle, stopClock } from "./surface-clock.ts";
import { snapSurface } from "./surface-snap.ts";

/**
 * The safety net for removing the old admin CSS (ADR 0033): TV mode, a
 * paired kiosk and the Studio canvas, as they looked before the redesign
 * removed the old admin CSS. These baselines must not change in later tasks; a
 * diff here means the redesign reached a dashboard surface. Each picture
 * passes Playwright's comparison and then the exact one (surface-snap.ts:
 * every pixel within 1 level per channel, anti-aliased pixels included).
 *
 * Three dashboards, each on all three surfaces:
 * - "empty": the store template as the TV mode journey seeds it, its
 *   connections not yet synced (pending notices, no data, loading history);
 * - "values": values-dashboard.ts, fixed data in measure widgets (value,
 *   line, bar, table), a rows, a state and a text widget;
 * - "widgets": the other widget types (items, review, gauge, image, clock,
 *   countdown and the connection metrics metric, line, bar, table, compare
 *   and status), so a CSS change that moves any widget shows here. Its
 *   screen is 2520 × 1080 (the 21x9 format): all twelve do not fit the
 *   grid of 1920 × 1080 at their minimum sizes. The test "seeds every
 *   widget type" fails when a new type is added and not seeded.
 *
 * Besides these nine pictures, the Studio's two device previews and TV
 * mode's loading and error states: the wall check is 13 images.
 *
 * Chromium only (playwright.visual.config.ts), 1920 × 1080 (the widgets board
 * 2520 × 1080), English. The
 * browser clock is paused at 10:00:31 UTC on 16 November 2026, so
 * countdowns and refreshes stand still and relative times ("3 days ago")
 * read the same in every run. TV mode and the Studio's canvas (on its
 * harness page) render their header clock on the server, with the real
 * time, and keep it until the next minute: it is masked there. The kiosk
 * renders in the browser, on the paused clock, so its clock stays in the
 * picture.
 */
const WALL = { width: 1920, height: 1080 };

test.use({ viewport: WALL });

// Requests still held in stopClock's route when a test ends are dropped
// quietly, not reported as errors of the closing page.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

interface Board {
  name: "empty" | "values" | "widgets";
  /** The screen it is shown on; WALL when absent. */
  screen?: { width: number; height: number };
  /** Seeds the dashboard in a new signed-in workspace. */
  seed: (page: Page) => Promise<{ workspaceId: string; dashboardId: string }>;
  /** What shows once its data is in, on a screen or in the Studio. */
  loaded: (page: Page, surface: "screen" | "studio") => Locator[];
}

const BOARDS: Board[] = [
  {
    name: "empty",
    /**
     * Its two store connections get one name: the widgets list a notice
     * per pending connection in the order the API reads them, which is not
     * fixed (no ORDER BY in readSourceConnections), so two names would
     * swap places from run to run.
     */
    seed: async (page) => {
      const { workspaceId } = await startWorkspace(page, "en");
      const { dashboardId } = await installWithConnections(page, workspaceId, {
        name: "Wall",
      });
      await sql(
        (db) => db`update connections set name = 'Store account'
          where workspace_id = ${workspaceId}`,
      );
      return { workspaceId, dashboardId };
    },
    // Screens say "No data yet", the Studio "No rows in this preview."
    loaded: (page, surface) => [
      page
        .getByText(
          surface === "studio"
            ? labels("en").noRows
            : labels("en").dashboard.viewer.noData,
        )
        .first(),
    ],
  },
  {
    name: "values",
    seed: async (page) => {
      const { workspaceId } = await startWorkspace(page, "en");
      const dashboardId = await seedValuesDashboard(page, workspaceId, "Wall");
      return { workspaceId, dashboardId };
    },
    // The measure table, the rows widget and the state widget.
    loaded: (page) => [
      page.getByText("Beacon").first(),
      page.getByText("Checkout").first(),
      page.getByText("Sync").first(),
    ],
  },
  {
    name: "widgets",
    screen: WIDGETS_SCREEN,
    seed: async (page) => {
      const { workspaceId } = await startWorkspace(page, "en");
      const dashboardId = await widgetsDashboard(page, workspaceId, "Wall");
      return { workspaceId, dashboardId };
    },
    // Values of the line's connection (the table lists its sites), the
    // review, the state of the status board and the items.
    loaded: (page) => [
      page.getByText("Atlas").first(),
      page.getByText("Calm and clear").first(),
      page.getByText("Demo sites").first(),
      page.getByText("Echo").first(),
    ],
  },
];

test("seeds every widget type", () => {
  expect([...SEEDED_WIDGET_TYPES].sort()).toEqual([...WIDGET_TYPES].sort());
});

async function sql(run: (db: postgres.Sql) => Promise<unknown>): Promise<void> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await run(db);
  } finally {
    await db.end({ timeout: 5 });
  }
}

/**
 * The Studio's canvas and device screens are snapped on their fixed-size
 * page (`/gallery/studio-canvas`, stage 5): today's components at the box
 * and on the ground today's Studio gives them (its `boxes.ts`), so the
 * Studio's chrome can change around them. The visual stack turns it on
 * (`NETRICS_VISUAL_HARNESS`, playwright.visual.config.ts).
 */
function harness(workspaceId: string, dashboardId: string, box: string) {
  const query = new URLSearchParams({
    workspace: workspaceId,
    dashboard: dashboardId,
    box,
  });
  return `/gallery/studio-canvas?${query}`;
}

for (const board of BOARDS) {
  test(`TV mode, ${board.name}`, async ({ page }) => {
    const { workspaceId, dashboardId } = await board.seed(page);
    await page.setViewportSize(board.screen ?? WALL);
    const tick = await stopClock(page);
    await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
    await settle(
      tick,
      page.locator(".slide-screen").first(),
      board.loaded(page, "screen"),
    );
    await snapSurface(page, `tv-mode-${board.name}`, undefined, [
      page.getByRole("time"),
    ]);
  });

  test(`Studio canvas, ${board.name}`, async ({ page }) => {
    const { workspaceId, dashboardId } = await board.seed(page);
    await page.setViewportSize(board.screen ?? WALL);
    const tick = await stopClock(page);
    await page.goto(harness(workspaceId, dashboardId, board.name));
    const canvas = page.getByRole("group", {
      name: studioEn.studio.canvas.label,
      exact: true,
    });
    await settle(tick, canvas, [canvas, ...board.loaded(page, "studio")]);
    // The clock is in the canvas below the overlay group, not inside it.
    await snapSurface(page, `studio-canvas-${board.name}`, canvas, [
      page.getByRole("time"),
    ]);
  });

  /**
   * A browser kiosk paired with the dashboard. Pairing is limited per IP
   * (PAIRING_RATE_LIMIT), so the pairing is given back afterwards, as the
   * live screen journey does.
   */
  test(`kiosk, ${board.name}`, async ({ page, browser }) => {
    const kioskText = screenEn.screen.kiosk;
    const { workspaceId, dashboardId } = await board.seed(page);
    const context = await browser.newContext({
      locale: "en-US",
      timezoneId: "UTC",
      viewport: board.screen ?? WALL,
    });
    // A context of its own: the hold of the test's context is not in it.
    await holdResizeDuringSnaps(context);
    try {
      const kiosk = await context.newPage();
      await kiosk.goto("/kiosk");
      const code = (await kiosk
        .getByLabel(kioskText.pairingCode)
        .textContent())!.trim();
      const approved = await page.request.post(
        `/v1/workspaces/${workspaceId}/devices/approve`,
        {
          headers: { origin: ORIGIN },
          data: { code, name: "Lobby", dashboardId },
        },
      );
      expect(approved.status(), await approved.text()).toBe(200);
      await expect(kiosk.getByLabel(kioskText.pairingCode)).toHaveCount(0, {
        timeout: 30_000,
      });
      // Paired: the credentials are stored. Open it again on the clock,
      // without the dashboard it cached (DASHBOARD_KEY in
      // lib/kiosk-client.ts): with its ETag the first request would be held
      // until the server's wait runs out, and "live updates" would come at
      // a different moment in every run. Without it the server answers at
      // once and grants the wait.
      await context.addInitScript(() =>
        window.localStorage.removeItem("netrics.kiosk.dashboard"),
      );
      const tick = await stopClock(kiosk);
      await kiosk.reload();
      // The kiosk has no loading boundary: its view hydrates with the body.
      await settle(tick, kiosk.locator("body"), board.loaded(kiosk, "screen"));
      // Live (#789): the API granted the wait.
      await expect(kiosk.getByText(screenEn.screen.player.live)).toBeVisible();
      await snapSurface(kiosk, `kiosk-${board.name}`, undefined);
    } finally {
      // The held live request is still open in the route: let it go
      // quietly instead of failing the test on close.
      for (const open of context.pages())
        await open.unrouteAll({ behavior: "ignoreErrors" });
      await context.close();
      await sql(
        (db) => db`delete from device_pairings
          where workspace_id = ${workspaceId}`,
      );
    }
  });
}

/**
 * TV mode's own loading and error states, on the real route in the real
 * root layout (owner's consent of 2026-12-26 for these two images). Both
 * come from the server's reads inside the document's response, so the
 * browser alone cannot cause them; the test does it in the visual stack's
 * own database (ownerUrl), on what its own page reads, and undoes it
 * whatever happens. Any seeded dashboard serves: neither state shows its
 * data, nor a time (no masks).
 */
const tvAddress = (workspaceId: string, dashboardId: string) =>
  `/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`;

async function seedStateBoard(page: Page) {
  const { workspaceId } = await startWorkspace(page, "en");
  const dashboardId = await seedValuesDashboard(page, workspaceId, "Wall");
  return { workspaceId, dashboardId };
}

/**
 * Loading (`tv/loading.tsx`): the page's read of the dashboard's slides
 * waits on a lock the test holds, so the document streams the route's
 * loading boundary and stops there. The workspace layout above it does
 * not read slides and renders. The lock is the transaction's: it ends,
 * committed or rolled back, when `run` does. Other tests reading slides
 * meanwhile wait the same second or two; their pictures do not depend on
 * when their answers come (stopClock, settle).
 */
async function withSlidesHeld(run: () => Promise<void>): Promise<void> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await db.begin(async (tx) => {
      await tx`set local lock_timeout = '10s'`;
      await tx`lock table dashboard_slides in access exclusive mode`;
      await run();
    });
  } finally {
    await db.end({ timeout: 5 });
  }
}

test("TV mode, loading", async ({ page }) => {
  const { workspaceId, dashboardId } = await seedStateBoard(page);
  await stopClock(page);
  await withSlidesHeld(async () => {
    // The document never finishes while the read waits: wait for its
    // first bytes, not its load event.
    await page.goto(tvAddress(workspaceId, dashboardId), {
      waitUntil: "commit",
    });
    await expect(
      page.getByText(studioEn.dashboard.loading, { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".tile.tile-skeleton")).toHaveCount(4);
    await snapSurface(page, "tv-mode-loading", undefined);
  });
});

/**
 * Error (`tv/error.tsx`, its wall-screen branch): this dashboard's stored
 * data filters are made unreadable (an entry the API's schema refuses), so
 * the dashboard read fails with a server error and the route's error
 * boundary shows. Only this test's dashboard is touched; its value is put
 * back afterwards.
 */
async function withDashboardUnreadable(
  dashboardId: string,
  run: () => Promise<void>,
): Promise<void> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await db<{ dataFilters: unknown }[]>`
      select data_filters as "dataFilters" from dashboards
      where id = ${dashboardId}`;
    if (!row) throw new Error(`dashboard ${dashboardId} not found`);
    await db`update dashboards
      set data_filters = ${db.json([{ unreadable: true }])}
      where id = ${dashboardId}`;
    try {
      await run();
    } finally {
      await db`update dashboards
        set data_filters = ${db.json(row.dataFilters as postgres.JSONValue)}
        where id = ${dashboardId}`;
    }
  } finally {
    await db.end({ timeout: 5 });
  }
}

test("TV mode, error", async ({ page }) => {
  const { workspaceId, dashboardId } = await seedStateBoard(page);
  const tick = await stopClock(page);
  await withDashboardUnreadable(dashboardId, async () => {
    await page.goto(tvAddress(workspaceId, dashboardId));
    const error = page.getByTestId("surface-error");
    await settle(tick, error, [
      error.getByRole("alert").getByText(shellEn.shell.surfaceError.title),
    ]);
    await expect(page).toHaveURL(/\/tv$/);
    await snapSurface(page, "tv-mode-error", undefined);
  });
});

/**
 * The Studio's device previews on the `values` board (stage 5, call 28):
 * the 9:16 auto preview on "Portrait TV" and the Phone scroll view, each
 * snapped on its `.device-screen` (the bezel is not in the picture), on
 * the harness. The images were taken from the live Studio before its
 * chrome changed; like the canvas, they must not change. About 12 corner
 * pixels of the scroll view show the phone frame as it was then (drawn
 * from constants in boxes.ts): when the Studio's frame is restyled, they
 * stay as they are; do not match them to the new frame.
 */
const DEVICE_PREVIEWS = ["portrait", "scroll"] as const;

for (const preview of DEVICE_PREVIEWS) {
  test(`Studio device preview, ${preview}, values`, async ({ page }) => {
    const board = BOARDS.find((entry) => entry.name === "values")!;
    const { workspaceId, dashboardId } = await board.seed(page);
    const tick = await stopClock(page);
    await page.goto(harness(workspaceId, dashboardId, `device-${preview}`));
    const screen = page.locator(".device-screen");
    // The first slide's value (on 9:16 the slide has two pages).
    await settle(tick, screen, [screen.getByText("5,680")]);
    await snapSurface(page, `studio-device-${preview}-values`, screen, [
      page.getByRole("time"),
    ]);
  });
}
