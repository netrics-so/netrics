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
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const scripts = /\/_next\/static\/.*\.js(\?|$)/;
  await page.route(scripts, async (route) => {
    await gate;
    await route.continue();
  });
  const layout = () =>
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
    }, caption);
  await page.goto(url, { waitUntil: "commit" });
  await expect.poll(layout, { timeout: 30_000 }).not.toBeNull();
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
  const before = await layout();
  release();
  await shortcutReady(page, "palette");
  await page.unroute(scripts);
  await page.evaluate(() => document.fonts.ready);
  const after = await layout();
  return { before, after };
}
