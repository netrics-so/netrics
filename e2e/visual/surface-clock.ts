import { expect, type Locator, type Page } from "@playwright/test";

import { pauseClockSoon } from "../support/clock.ts";

/**
 * The paused clock of the dashboard surfaces' checks (tv-safety and the
 * Studio's): moved unchanged out of tv-safety.visual.spec.ts, so both use
 * one copy.
 *
 * The browser clock is paused at 10:00:31 UTC on 16 November 2026, so
 * countdowns and refreshes stand still and relative times ("3 days ago")
 * read the same in every run.
 */
export const CLOCK = new Date("2026-11-16T10:00:30.000Z");

/**
 * Moves a page's paused clock by `ms`, then waits for its answers (unless
 * `quiet` is false: a small step while the page hydrates).
 */
export type Tick = (ms: number, quiet?: boolean) => Promise<void>;

/** How far ahead of the page's own now stopClock first pauses it. */
const PAUSE_LEAD_MS = 10_000;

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
export async function stopClock(page: Page): Promise<Tick> {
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
  // Paused first, then set: install() starts the clock at CLOCK and lets
  // it run, so a pause at a time fixed beforehand (CLOCK plus a second)
  // failed with "Cannot fast-forward to the past" once a busy page took
  // longer than that second to answer (#1424, seen on the kiosk, whose
  // page is open and busy here). pauseClockSoon pauses ahead of the
  // page's own now, read just before; setting the time while paused fires
  // no timer and may go back, so the page stands at CLOCK plus a second
  // as before, in every run. The lead never reaches a picture (every
  // caller opens or reloads its page afterwards, which replays the clock
  // from its log), so it is generous: a page would have to stall ten
  // seconds between reading its time and pausing, three times in a row.
  // It stays below the surfaces' one-minute refresh, which the open
  // kiosk would otherwise run once before its reload.
  await page.clock.install({ time: CLOCK });
  await pauseClockSoon(page, PAUSE_LEAD_MS);
  await page.clock.setSystemTime(new Date(CLOCK.getTime() + 1_000));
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
export async function settle(tick: Tick, ready: Locator, loaded: Locator[]) {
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
