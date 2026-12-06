import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { screenEn } from "../../apps/web/src/messages/screen/en.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { labels } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { startWorkspace } from "../support/session.ts";
import { installWithConnections, ownerUrl } from "../support/store-template.ts";
import { seedValuesDashboard } from "./values-dashboard.ts";
import { snap } from "./variants.ts";

/**
 * The safety net for removing the old admin CSS (ADR 0033): TV mode, a
 * paired kiosk and the Studio canvas, as they look before the redesign
 * touches globals.css. These baselines must not change in later tasks; a
 * diff here means the redesign reached a dashboard surface.
 *
 * Two dashboards, each on all three surfaces:
 * - "empty": the store template as the TV mode journey seeds it, its
 *   connections not yet synced (pending notices, no data, loading history);
 * - "values": values-dashboard.ts, fixed data in measure widgets (value,
 *   line, bar, table), a rows, a state and a text widget.
 *
 * Chromium only (playwright.visual.config.ts), 1920 × 1080, English. The
 * browser clock is paused at 10:00:31 UTC on 16 November 2026, so
 * countdowns and refreshes stand still and relative times ("3 days ago")
 * read the same in every run. TV mode and the Studio render their header
 * clock on the server, with the real time, and keep it until the next
 * minute: it is masked there. The kiosk renders in the browser, on the
 * paused clock, so its clock stays in the picture.
 */
const WALL = { width: 1920, height: 1080 };
const CLOCK = new Date("2026-11-16T10:00:30.000Z");

test.use({ viewport: WALL });

/**
 * The browser's clock at CLOCK and paused there: after install() time
 * would flow on, so a countdown would show whatever second the snapshot
 * happens at. From here on only runFor moves it.
 */
async function stopClock(page: Page) {
  await page.clock.install({ time: CLOCK });
  await page.clock.pauseAt(new Date(CLOCK.getTime() + 1_000));
}

/**
 * Lets a page opened on the paused clock load: one second of timers (the
 * tiles' first load runs after 100 ms), then the real-time wait for its
 * requests, then one more second for what their answers schedule. The
 * clock moves by the same two seconds in every run.
 */
async function settle(page: Page, loaded: Locator[]) {
  await page.clock.runFor(1_000);
  for (const locator of loaded) await expect(locator).toBeVisible();
  await page.clock.runFor(1_000);
}

interface Board {
  name: "empty" | "values";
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
];

async function sql(run: (db: postgres.Sql) => Promise<unknown>): Promise<void> {
  const db = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await run(db);
  } finally {
    await db.end({ timeout: 5 });
  }
}

for (const board of BOARDS) {
  test(`TV mode, ${board.name}`, async ({ page }) => {
    const { workspaceId, dashboardId } = await board.seed(page);
    await stopClock(page);
    await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
    await settle(page, board.loaded(page, "screen"));
    await snap(page, `tv-mode-${board.name}`, null, undefined, [
      page.getByRole("time"),
    ]);
  });

  test(`Studio canvas, ${board.name}`, async ({ page }) => {
    const { workspaceId, dashboardId } = await board.seed(page);
    await stopClock(page);
    await page.goto(
      `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
    );
    const canvas = page.getByRole("group", {
      name: studioEn.studio.canvas.label,
      exact: true,
    });
    await settle(page, [canvas, ...board.loaded(page, "studio")]);
    // The clock is in the canvas below the overlay group, not inside it.
    await snap(page, `studio-canvas-${board.name}`, null, canvas, [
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
      viewport: WALL,
    });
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
      await stopClock(kiosk);
      await kiosk.reload();
      await settle(kiosk, board.loaded(kiosk, "screen"));
      // Live (#789): the API granted the wait.
      await expect(kiosk.getByText(screenEn.screen.player.live)).toBeVisible();
      await snap(kiosk, `kiosk-${board.name}`, null);
    } finally {
      await context.close();
      await sql(
        (db) => db`delete from device_pairings
          where workspace_id = ${workspaceId}`,
      );
    }
  });
}
