import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";

import { screenEn } from "../../apps/web/src/messages/screen/en.ts";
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
import { snap } from "./variants.ts";

/**
 * The safety net for removing the old admin CSS (ADR 0033): TV mode, a
 * paired kiosk and the Studio canvas, as they look before the redesign
 * touches globals.css. These baselines must not change in later tasks; a
 * diff here means the redesign reached a dashboard surface.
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
 * Chromium only (playwright.visual.config.ts), 1920 × 1080 (the widgets board
 * 2520 × 1080), English. The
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

// Requests still held in stopClock's route when a test ends are dropped
// quietly, not reported as errors of the closing page.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

/**
 * Moves a page's paused clock by `ms`, then waits for its answers (unless
 * `quiet` is false: a small step while the page hydrates).
 */
type Tick = (ms: number, quiet?: boolean) => Promise<void>;

/** How long the page must have no request open to count as settled. */
const QUIET_MS = 500;

/**
 * The browser's clock at CLOCK and paused there: after install() time
 * would flow on, so a countdown would show whatever second the snapshot
 * happens at. Only the returned tick moves it.
 *
 * Every fetch/XHR answer goes through a route that holds it while the
 * clock moves and counts the requests still open. runFor lets the page run
 * between the timers it fires, so an answer arriving during it would see
 * some moment inside the step, depending on how fast the server was. After
 * each step, tick waits until no request is open for QUIET_MS, so answers
 * and the requests they trigger are all in before the next step or the
 * snapshot, however slow the server: without this the Studio's revenue
 * chart was sometimes snapped before its history answer ("Waiting for the
 * first sync" instead of "Loading history…", 1616 pixels, with random
 * server delays). A kiosk's held live request (`wait=`) stays open by
 * design and does not count. Call this before the page opens, so its
 * first requests go through the route too.
 */
async function stopClock(page: Page): Promise<Tick> {
  let moving: Promise<void> | null = null;
  let open = 0;
  let lastChange = Date.now();
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (!["fetch", "xhr"].includes(request.resourceType())) {
      await route.fallback();
      return;
    }
    const counted = !/[?&]wait=/.test(request.url());
    if (counted) {
      open += 1;
      lastChange = Date.now();
    }
    try {
      const response = await route.fetch();
      while (moving) await moving;
      await route.fulfill({ response });
    } finally {
      if (counted) {
        open -= 1;
        lastChange = Date.now();
      }
    }
  });
  const quiet = () =>
    expect
      .poll(() => open === 0 && Date.now() - lastChange >= QUIET_MS, {
        intervals: [100],
        timeout: 30_000,
      })
      .toBe(true);
  await page.clock.install({ time: CLOCK });
  await page.clock.pauseAt(new Date(CLOCK.getTime() + 1_000));
  return async (ms, waitQuiet = true) => {
    let stood = () => {};
    moving = new Promise<void>((resolve) => (stood = resolve));
    try {
      await page.clock.runFor(ms);
    } finally {
      moving = null;
      stood();
    }
    if (waitQuiet) await quiet();
  };
}

/** The longest the clock moves in small steps for the page to hydrate. */
const HYDRATE_WITHIN_MS = 500;

/**
 * Whether React has hydrated `element` (attached its props); false while
 * it is not there yet (the Studio draws its canvas only in the browser).
 */
const isHydrated = (element: Locator) =>
  element.evaluateAll((nodes) =>
    nodes.some((node) =>
      Object.keys(node).some((key) => key.startsWith("__reactProps")),
    ),
  );

/**
 * Lets a page opened on the paused clock load: one second of timers (the
 * tiles' first load runs after 100 ms) and its answers, then one and a
 * half seconds for what they schedule; the same 2.5 s in every run.
 *
 * The first second starts with steps of 5 ms until `ready` (an element of
 * the surface) is hydrated, polled in real time between the steps, and
 * then runs what is left of it. Hydration needs the clock to move (it
 * commits about 27 ms into the first second), and a single step taken
 * before the page's scripts had set their timers ran past none of them on
 * a slow runner: hydration then waited on a clock nobody moved, and the
 * widgets stayed on "Loading…" (#1315).
 *
 * Why the last step ends mid-second: the refresh countdown in the header
 * of TV mode and the kiosk updates once a second, from when its interval
 * started. That start is not fixed: it is either the paused time or the
 * moment the hydrated tree commits (a few tens of milliseconds in; it
 * varies from run to run and with CPU speed). A step of exactly one
 * second ended right on an update in the first case and just before it
 * in the second, so the countdown read "58 s" or "59 s": the CI failure
 * (75 pixels, the digit and the bar's end). Ending at 2.5 s puts the
 * snapshot half a second away from either update time, so both read
 * "58 s" with the same bar.
 */
async function settle(tick: Tick, ready: Locator, loaded: Locator[]) {
  let stepped = 0;
  while (!(await isHydrated(ready))) {
    if (stepped >= HYDRATE_WITHIN_MS)
      throw new Error(`not hydrated within ${HYDRATE_WITHIN_MS} ms`);
    await tick(5, false);
    stepped += 5;
  }
  await tick(1_000 - stepped);
  for (const locator of loaded) await expect(locator).toBeVisible();
  await tick(1_500);
}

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
    await snap(page, `tv-mode-${board.name}`, null, undefined, [
      page.getByRole("time"),
    ]);
  });

  test(`Studio canvas, ${board.name}`, async ({ page }) => {
    const { workspaceId, dashboardId } = await board.seed(page);
    await page.setViewportSize(board.screen ?? WALL);
    const tick = await stopClock(page);
    await page.goto(
      `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
    );
    const canvas = page.getByRole("group", {
      name: studioEn.studio.canvas.label,
      exact: true,
    });
    await settle(tick, canvas, [canvas, ...board.loaded(page, "studio")]);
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
      viewport: board.screen ?? WALL,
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
      const tick = await stopClock(kiosk);
      await kiosk.reload();
      // The kiosk has no loading boundary: its view hydrates with the body.
      await settle(tick, kiosk.locator("body"), board.loaded(kiosk, "screen"));
      // Live (#789): the API granted the wait.
      await expect(kiosk.getByText(screenEn.screen.player.live)).toBeVisible();
      await snap(kiosk, `kiosk-${board.name}`, null);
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
