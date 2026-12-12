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
 * width, in whole pixels, and the text of its first <time>, so a caller
 * can check the time did change from its server form to its words.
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
          // Where RelativeTime marks its clock (#1140's table fix):
          // "server" while any time still shows the server's form,
          // "browser" once all follow the browser's clock; null where it
          // does not mark it (then only its text tells).
          clock: (() => {
            const marked = [
              ...table.querySelectorAll("tbody time[data-clock]"),
            ];
            if (marked.length === 0) return null;
            return marked.some(
              (time) => time.getAttribute("data-clock") === "server",
            )
              ? ("server" as const)
              : ("browser" as const);
          })(),
        };
      }, caption),
    // The browser's clock takes over in a render after hydration, which
    // may land after the palette shortcut listens: wait for it.
    clockTookOver,
  );
}

/**
 * The relative times follow the browser's clock: by RelativeTime's mark
 * where it sets one, otherwise by the text having changed from the
 * server's form. Callers assert the same after the helper returns.
 */
export function clockTookOver(
  before: { time: string | null; clock: "server" | "browser" | null },
  after: { time: string | null; clock: "server" | "browser" | null },
): boolean {
  return after.clock !== null
    ? after.clock === "browser"
    : after.time !== before.time;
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
   * second measure waits (up to 10 s) until it holds. A caller still
   * checks it, so a page that never changes fails there.
   */
  settled?: (before: T, after: T) => boolean,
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
  // Bounded, and loud: a page whose hydration never shows fails here.
  if (settled && before !== null)
    await expect
      .poll(
        async () => {
          const now = await measure();
          return now !== null && settled(before, now);
        },
        {
          timeout: 10_000,
          message: "the page's hydration did not show within 10 s",
        },
      )
      .toBe(true);
  const after = await measure();
  return { before, after };
}
