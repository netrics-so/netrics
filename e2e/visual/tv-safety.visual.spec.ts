import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { screenEn } from "../../apps/web/src/messages/screen/en.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { labels } from "../support/labels.ts";
import { ORIGIN } from "../support/origin.ts";
import { startWorkspace } from "../support/session.ts";
import { installWithConnections, ownerUrl } from "../support/store-template.ts";
import { SIZES, snap, variant } from "./variants.ts";

/**
 * The safety net for removing the old admin CSS (ADR 0033): TV mode, a
 * paired kiosk and the Studio canvas, as they look before the redesign
 * touches globals.css. These baselines must not change in later tasks; a
 * diff here means the redesign reached a dashboard surface.
 *
 * Chromium only (playwright.visual.config.ts), 1920 × 1080, English, the
 * dashboard the TV mode journey seeds (the store template, its
 * connections not yet synced). The browser clock is paused at 10:00:31
 * UTC, so countdowns and refreshes stand still while the snapshot is
 * taken. TV mode and the Studio render their header clock on the server,
 * with the real time, and keep it until the next minute: it is masked
 * there. The kiosk renders in the browser, on the paused clock, so its
 * clock stays in the picture.
 */
const WALL = variant(
  SIZES.find((size) => size.name === "wide")!,
  "en",
  "light",
);
const CLOCK = new Date("2026-11-16T10:00:30.000Z");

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
async function settle(page: Page, loaded: Locator) {
  await page.clock.runFor(1_000);
  await expect(loaded).toBeVisible();
  await page.clock.runFor(1_000);
}

const data = labels("en");

test.use({ viewport: { width: WALL.size.width, height: WALL.size.height } });

/**
 * A workspace with the store template's dashboard, signed in on `page`.
 * Its two store connections get one name: the widgets list a notice per
 * pending connection in the order the API reads them, which is not fixed
 * (no ORDER BY in readSourceConnections), so two names would swap places
 * from run to run.
 */
async function seed(page: Page, name: string) {
  const { workspaceId } = await startWorkspace(page, "en");
  const { dashboardId } = await installWithConnections(page, workspaceId, {
    name,
  });
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`update connections set name = 'Store account'
      where workspace_id = ${workspaceId}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  return { workspaceId, dashboardId };
}

test("TV mode", async ({ page }) => {
  const { workspaceId, dashboardId } = await seed(page, "Wall");
  await stopClock(page);
  await page.goto(`/workspaces/${workspaceId}/dashboards/${dashboardId}/tv`);
  await settle(page, page.getByText(data.dashboard.viewer.noData).first());
  await snap(page, "tv-mode", WALL, undefined, [page.getByRole("time")]);
});

test("Studio canvas", async ({ page }) => {
  const { workspaceId, dashboardId } = await seed(page, "Studio");
  await stopClock(page);
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  const canvas = page.getByRole("group", {
    name: studioEn.studio.canvas.label,
    exact: true,
  });
  await settle(page, canvas);
  // The clock is in the canvas below the overlay group, not inside it.
  await snap(page, "studio-canvas", WALL, canvas, [page.getByRole("time")]);
});

/**
 * A browser kiosk paired with the dashboard. Pairing is limited per IP
 * (PAIRING_RATE_LIMIT), so the pairing is given back afterwards, as the
 * live screen journey does.
 */
test("kiosk", async ({ page, browser }) => {
  const kioskText = screenEn.screen.kiosk;
  const { workspaceId, dashboardId } = await seed(page, "Lobby");
  const context = await browser.newContext({
    locale: "en-US",
    timezoneId: "UTC",
    viewport: { width: WALL.size.width, height: WALL.size.height },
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
    // Paired: the credentials are stored. Open it again on the fixed clock.
    await stopClock(kiosk);
    await kiosk.reload();
    await settle(kiosk, kiosk.getByText(data.dashboard.viewer.noData).first());
    // Live (#789) once the API has granted the held request; until then the
    // header counts down. Live is where it stays.
    await expect(kiosk.getByText(screenEn.screen.player.live)).toBeVisible();
    await snap(kiosk, "kiosk", WALL);
  } finally {
    await context.close();
    const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
    try {
      await sql`delete from device_pairings where workspace_id = ${workspaceId}`;
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
});
