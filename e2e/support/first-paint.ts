import { expect, type Page } from "@playwright/test";

import { shortcutReady } from "./shortcuts.ts";

/**
 * What a DataTable (by its caption) looks like in the page: its layout
 * (grid or stacked, the columns shown as columns, the row lines shown)
 * and its sizes (every row's height, every header's and cell's width, in
 * px to a tenth), and the relative times that take more than one line.
 * Null while the table is not there or still a loading skeleton.
 */
type TableShape = {
  layout: {
    display: string;
    columns: (string | undefined)[];
    lines: number;
  };
  sizes: {
    rows: number[];
    headers: number[];
    cells: number[][];
  };
  wrappedTimes: string[];
  /** Times that follow the browser's clock (RelativeTime data-clock). */
  browserTimes: number;
  /** Times the server marks as its own (data-clock="server"). */
  serverTimes: number;
  /** Every time in the table. */
  times: number;
  /** The first time's text (a date on code before #1140). */
  firstTime: string | null;
};

async function tableShape(
  page: Page,
  caption: string,
): Promise<TableShape | null> {
  return page.evaluate((name) => {
    const table = [...document.querySelectorAll("table")].find(
      (candidate) => candidate.querySelector("caption")?.textContent === name,
    );
    // The rows, not a loading skeleton (streamed later on the server).
    if (
      !table ||
      table.getBoundingClientRect().width === 0 ||
      table.getAttribute("aria-busy") === "true" ||
      !table.querySelector('tbody [data-slot="data-table-row"]')
    )
      return null;
    const round = (value: number) => Math.round(value * 10) / 10;
    const rows = [
      ...table.querySelectorAll<HTMLElement>(
        'tbody [data-slot="data-table-row"]',
      ),
    ];
    const times = [...table.querySelectorAll("time")];
    return {
      layout: {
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
      },
      sizes: {
        rows: rows.map((row) => round(row.getBoundingClientRect().height)),
        headers: [...table.querySelectorAll("thead th")].map((th) =>
          round(th.getBoundingClientRect().width),
        ),
        cells: rows.map((row) =>
          [...row.querySelectorAll(":scope > td")].map((cell) =>
            round(cell.getBoundingClientRect().width),
          ),
        ),
      },
      // An inline <time> has one client rect per line it takes.
      wrappedTimes: times
        .filter(
          (time) =>
            [...time.getClientRects()].filter((rect) => rect.width > 0).length >
            1,
        )
        .map((time) => time.textContent ?? ""),
      browserTimes: times.filter(
        (time) => time.getAttribute("data-clock") === "browser",
      ).length,
      serverTimes: times.filter(
        (time) => time.getAttribute("data-clock") === "server",
      ).length,
      times: times.length,
      firstTime: times[0]?.textContent ?? null,
    };
  }, caption);
}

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
  const { before, after } = await beforeAndAfterHydration(page, url, () =>
    tableShape(page, caption),
  );
  return { before: before?.layout ?? null, after: after?.layout ?? null };
}

/**
 * A DataTable (by its caption) as the server sends it and after
 * hydration (#1140): its layout, every row's height and every header's
 * and cell's width, the relative times that wrap, and its clocks. The
 * second measure waits for the browser's own render of the relative
 * times, and fails, saying so, when it never comes:
 *
 * - when the server's render marked some time as its own
 *   (`data-clock="server"`, RelativeTime), until none is left: the words
 *   may then be the same as the server's;
 * - else (code before #1140) until the first time's text changed from
 *   the server's form (a date) to its words.
 *
 * A table with no <time> has nothing to wait for: that fails at once,
 * with its own message. The browser's clock is pinned to the server's
 * instant first (beforeAndAfterHydration), so the words compare exactly.
 */
export async function sizesBeforeAndAfterHydration(
  page: Page,
  url: string,
  caption: string,
) {
  return beforeAndAfterHydration(page, url, () => tableShape(page, caption), {
    require: (before) =>
      before.times > 0
        ? null
        : `"${caption}" shows no <time> in the server's render (${url}): nothing tells when the browser has rendered it`,
    ready: (before, after) =>
      before.serverTimes > 0
        ? after.serverTimes === 0
        : after.firstTime !== before.firstTime,
    waitingFor: `the browser to render the relative times in "${caption}" (no time[data-clock="server"] left, or the first time's text changed from its server form)`,
  });
}

/**
 * The table (by its caption) does not move when the page hydrates
 * (#1140): the same layout, the same row heights, the same column and
 * cell widths in the server's render and the browser's, no relative
 * time wraps onto a second line in either, and every time the server
 * marked as its own follows the browser's clock after.
 */
export async function expectSteadyOnHydration(
  page: Page,
  url: string,
  caption: string,
): Promise<void> {
  const { before, after } = await sizesBeforeAndAfterHydration(
    page,
    url,
    caption,
  );
  const where = `${url} at ${page.viewportSize()?.width} px`;
  expect(before, `the server rendered the rows (${where})`).not.toBeNull();
  expect(after, `the browser rendered the rows (${where})`).not.toBeNull();
  if (before!.serverTimes > 0)
    expect(
      after!.browserTimes,
      `every time follows the browser's clock (${where})`,
    ).toBe(after!.times);
  expect(before!.wrappedTimes, `no time wraps, server (${where})`).toEqual([]);
  expect(after!.wrappedTimes, `no time wraps, browser (${where})`).toEqual([]);
  expect(after!.layout, `layout (${where})`).toEqual(before!.layout);
  expect(after!.sizes.rows, `row heights (${where})`).toEqual(
    before!.sizes.rows,
  );
  expect(after!.sizes.headers, `column widths (${where})`).toEqual(
    before!.sizes.headers,
  );
  expect(after!.sizes.cells, `cell widths (${where})`).toEqual(
    before!.sizes.cells,
  );
}

/**
 * `measure` once the server's HTML is laid out with the page's scripts
 * held back (it returns null until what it measures is there), then
 * again once the page is hydrated. No timers: the held scripts are the
 * gate. Before the scripts run, the browser's clock is pinned to the
 * instant the server rendered at (RelativeTime's data-now), so its
 * words after hydration are the server's, even when the seconds in
 * between cross a rounding step ("3 minutes ago" to "4"), which is not
 * what a caller compares.
 */
async function beforeAndAfterHydration<T>(
  page: Page,
  url: string,
  measure: () => Promise<T | null>,
  /**
   * What hydration changes on its own, after the page answers keys: the
   * second measure waits (up to 10 s) until `ready` holds, and fails,
   * naming `waitingFor`, when it does not. `require` fails at once, with
   * its message, when the server's render has nothing to wait for.
   */
  settled?: {
    require?: (before: T) => string | null;
    ready: (before: T, after: T) => boolean;
    waitingFor: string;
  },
) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const scripts = /\/_next\/static\/.*\.js(\?|$)/;
  await page.route(scripts, async (route) => {
    await gate;
    // The page may be gone by then (a failed test closes it).
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(url, { waitUntil: "commit" });
    await expect
      .poll(measure, {
        timeout: 30_000,
        message: `the server's render of ${url} is laid out`,
      })
      .not.toBeNull();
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
    const missing = before !== null ? settled?.require?.(before) : null;
    if (missing) throw new Error(missing);
    const served = page.locator('time[data-clock="server"][data-now]').first();
    if ((await served.count()) > 0)
      await page.clock.setFixedTime(
        Number(await served.getAttribute("data-now")),
      );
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
  } finally {
    release();
  }
}

/**
 * Every time a column of the table (by its caption) can show fits its
 * least width (#1140): the column's width (data-least) holds the longest
 * value in the cell's own type, so a time that moves on to longer words
 * ("46 minutes ago") or another date never clips the column or widens
 * it. Each value is measured in a copy of a time in that column:
 *
 * - a relative time (RelativeTime, `data-clock`): the words of
 *   lib/relative-time, "now" within 45 seconds, then minutes, hours and
 *   24-hour days ahead and ago, up to what rounding gives ("60
 *   minutes", "24 hours") and days up to 9,999, in the page's language;
 * - an absolute one (a <time> without `data-clock`, as a version
 *   history's): the medium date and short time of every day of a year,
 *   every hour, with the minutes of the widest digits.
 *
 * A table with no column of times fails: there is nothing to check, and
 * a renamed attribute must not turn the check into a no-op.
 */
export async function expectLongestTimesFit(
  page: Page,
  caption: string,
): Promise<void> {
  const { measured, problems } = await page
    .getByRole("table", { name: caption, exact: true })
    .evaluate((table) => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const locale = document.documentElement.lang;
      const relative = () => {
        const format = new Intl.RelativeTimeFormat(locale, {
          numeric: "auto",
          style: "long",
        });
        const words = [format.format(0, "second")];
        for (const sign of [-1, 1]) {
          for (let n = 1; n <= 60; n++)
            words.push(format.format(sign * n, "minute"));
          for (let n = 1; n <= 24; n++)
            words.push(format.format(sign * n, "hour"));
          for (let n = 1; n <= 9999; n++)
            words.push(format.format(sign * n, "day"));
        }
        return words;
      };
      const absolute = () => {
        const format = new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "UTC",
        });
        const values: string[] = [];
        const start = Date.UTC(2026, 0, 1);
        for (let day = 0; day < 365; day++)
          for (let hour = 0; hour < 24; hour++)
            for (const minute of [8, 38, 48, 58])
              values.push(
                format.format(
                  start + day * 86_400_000 + hour * 3_600_000 + minute * 60_000,
                ),
              );
        return values;
      };
      const headers = [...table.querySelectorAll<HTMLElement>("thead th")];
      const rows = [...table.querySelectorAll("tbody tr")];
      const problems: string[] = [];
      let measured = 0;
      headers.forEach((th, index) => {
        const cell = rows
          .map((row) => row.querySelectorAll<HTMLElement>(":scope > td")[index])
          .find((td) => td?.querySelector("time"));
        // Columns of times (content columns); a name's lines may hold a
        // time too, but its column is not sized by it.
        if (!cell || !th.dataset.least || th.dataset.width !== "content")
          return;
        measured++;
        const time = cell.querySelector("time")!;
        const values = time.hasAttribute("data-clock")
          ? relative()
          : absolute();
        const style = getComputedStyle(cell);
        // In columns the cell's padding is 2 rem; stacked it is 0, but
        // the column's least width is worked out for columns.
        const room = Number(th.dataset.least) * rem - 2 * rem;
        const probe = document.createElement("time");
        probe.style.cssText =
          "position:absolute;visibility:hidden;white-space:nowrap";
        probe.style.font = style.font;
        cell.append(probe);
        let widest = ["", 0] as [string, number];
        for (const value of new Set(values)) {
          probe.textContent = value;
          const width = probe.getBoundingClientRect().width;
          if (width > widest[1]) widest = [value, width];
        }
        probe.remove();
        if (widest[1] > room)
          problems.push(
            `"${widest[0]}" is ${widest[1].toFixed(1)} px, column "${th.querySelector('[data-slot="data-table-header-label"]')?.textContent}" holds ${room.toFixed(1)} px`,
          );
      });
      return { measured, problems };
    });
  expect(
    measured,
    `"${caption}" has a column of times to measure`,
  ).toBeGreaterThan(0);
  expect(problems, `the longest times fit (${caption})`).toEqual([]);
}
