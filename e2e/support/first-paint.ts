import { expect, type Page } from "@playwright/test";

import { shortcutReady } from "./shortcuts.ts";

/**
 * The layout of a DataTable (by its caption) as the server sends it and
 * after hydration (#1109): the page's scripts are held back while the
 * server's HTML (with its inline streaming scripts and CSS) is laid out
 * and measured, then let through; once the page is hydrated it is
 * measured again. Compares what a layout shift would change: the
 * table's layout (grid or stacked), the columns shown as columns and
 * the row lines shown.
 */
export async function layoutBeforeAndAfterHydration(
  page: Page,
  url: string,
  caption: string,
) {
  return beforeAndAfterHydration(page, url, () =>
    page.evaluate((name) => {
      const table = [...document.querySelectorAll("table")].find(
        (candidate) => candidate.querySelector("caption")?.textContent === name,
      );
      // The rows, not a loading skeleton (streamed later on the server).
      if (
        !table ||
        table.getBoundingClientRect().width === 0 ||
        table.getAttribute("aria-busy") === "true" ||
        !table.querySelector('[data-slot="data-table-link"]')
      )
        return null;
      return {
        display: getComputedStyle(table).display,
        columns: [...table.querySelectorAll("thead th")]
          .filter(
            (th) =>
              th.getBoundingClientRect().width > 2 &&
              getComputedStyle(th).position !== "absolute",
          )
          .map((th) =>
            (
              th.querySelector('[data-slot="data-table-header-label"]') ?? th
            ).textContent?.trim(),
          ),
        lines: [
          ...table.querySelectorAll('[data-slot="data-table-secondary"]'),
        ].filter((line) => line.getBoundingClientRect().height > 0).length,
      };
    }, caption),
  );
}

/**
 * The sizes of a DataTable (by its caption) as the server sends it and
 * after hydration (#1140): each row's height and each shown column's
 * width, in whole pixels, and the text of its first <time>. The second
 * measure waits for the browser's own render of the relative times, and
 * fails, saying so, when it never comes:
 *
 * - times the server marks as its own (`data-clock="server"`, until the
 *   browser's clock takes over) are all taken over, when the server's
 *   render marks any; the words may then be the same as the server's;
 * - else the first time's text changes from the server's form (a date)
 *   to its words.
 */
export async function sizesBeforeAndAfterHydration(
  page: Page,
  url: string,
  caption: string,
) {
  return beforeAndAfterHydration(
    page,
    url,
    () =>
      page.evaluate((name) => {
        const table = [...document.querySelectorAll("table")].find(
          (candidate) =>
            candidate.querySelector("caption")?.textContent === name,
        );
        if (
          !table ||
          table.getBoundingClientRect().width === 0 ||
          table.getAttribute("aria-busy") === "true" ||
          !table.querySelector('[data-slot="data-table-link"]')
        )
          return null;
        return {
          rows: [...table.querySelectorAll("tbody tr")].map((row) =>
            Math.round(row.getBoundingClientRect().height),
          ),
          columns: [...table.querySelectorAll("thead th")]
            .filter((th) => getComputedStyle(th).position !== "absolute")
            .map((th) => Math.round(th.getBoundingClientRect().width)),
          time: table.querySelector("tbody time")?.textContent ?? null,
          clocks: {
            marked: table.querySelector("time[data-clock]") !== null,
            server: table.querySelectorAll('time[data-clock="server"]').length,
          },
        };
      }, caption),
    // The browser's render of the times may land after the palette
    // shortcut listens: wait for it.
    {
      ready: (before, after) =>
        before.clocks.marked
          ? after.clocks.server === 0
          : after.time !== before.time,
      waitingFor: `the browser to render the relative times in "${caption}" (no time[data-clock="server"] left, or the first time's text changed from its server form)`,
    },
  );
}

/**
 * `measure` once the server's HTML is laid out with the page's scripts
 * held back (it returns null until what it measures is there), then
 * again once the page is hydrated.
 */
async function beforeAndAfterHydration<T>(
  page: Page,
  url: string,
  measure: () => Promise<T | null>,
  /**
   * What hydration changes on its own, after the page answers keys: the
   * second measure waits (up to 10 s) until `ready` holds, and fails,
   * naming `waitingFor`, when it does not.
   */
  settled?: {
    ready: (before: T, after: T) => boolean;
    waitingFor: string;
  },
) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const scripts = /\/_next\/static\/.*\.js(\?|$)/;
  await page.route(scripts, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(url, { waitUntil: "commit" });
  await expect.poll(measure, { timeout: 30_000 }).not.toBeNull();
  // The faces in use, loaded (document.fonts.ready waits for the whole
  // document in WebKit, which the held scripts keep loading).
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        [...document.fonts]
          .filter((face) => face.status === "loading")
          .map((face) => face.loaded.catch(() => undefined)),
      ),
      new Promise((resolve) => setTimeout(resolve, 5_000)),
    ]),
  );
  const before = await measure();
  release();
  await shortcutReady(page, "palette");
  await page.unroute(scripts);
  await page.evaluate(() => document.fonts.ready);
  if (settled && before !== null)
    await expect
      .poll(
        async () => {
          const now = await measure();
          return now !== null && settled.ready(before, now);
        },
        {
          timeout: 10_000,
          message: `Hydration did not finish within 10 s: waited for ${settled.waitingFor}.`,
        },
      )
      .toBe(true);
  const after = await measure();
  return { before, after };
}
