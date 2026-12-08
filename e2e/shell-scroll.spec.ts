import { expect, test, type Page } from "@playwright/test";

import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";

/**
 * Only the shell's content container scrolls (spec "Shell"), not the
 * window, so the browser's own scroll restoration does not apply to it.
 * Back and Forward bring the container back to where it was on that
 * page; a new navigation starts at its top, also one that changes only
 * the query.
 */

const content = (page: Page) => page.getByTestId("content");

const scrollTop = (page: Page) =>
  content(page).evaluate((element) => Math.round(element.scrollTop));

/** Scrolls the container to `top` (it must be able to). */
async function scrollTo(page: Page, top: number) {
  await content(page).evaluate((element, y) => {
    element.scrollTop = y;
  }, top);
  await expect.poll(() => scrollTop(page)).toBe(top);
}

test("Back and Forward restore the content's scroll position; a new page starts at the top", async ({
  page,
}, testInfo) => {
  // Short, so the Overview scrolls inside the container.
  await page.setViewportSize({ width: 1280, height: 320 });
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  const overview = `/workspaces/${workspaceId}`;
  await gotoReady(page, overview);
  const room = await content(page).evaluate(
    (element) => element.scrollHeight - element.clientHeight,
  );
  expect(room, "the Overview scrolls at this height").toBeGreaterThan(80);
  const kept = Math.min(100, room);
  await scrollTo(page, kept);

  // A link in the menu: another page, from its top.
  const link = page
    .getByTestId("side-nav")
    .locator('a[href]:not([aria-current="page"])')
    .first();
  const other = (await link.getAttribute("href"))!;
  await link.click();
  await expect(page).toHaveURL((url) => url.pathname === other);
  await expect.poll(() => scrollTop(page)).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === overview);
  await expect.poll(() => scrollTop(page)).toBe(kept);

  await page.goForward();
  await expect(page).toHaveURL((url) => url.pathname === other);
  await expect.poll(() => scrollTop(page)).toBe(0);
});

test("a navigation that changes only the query is an entry of its own", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  const { workspaceId } = await startWorkspace(
    page,
    testInfo.project.name as Locale,
  );
  const overview = `/workspaces/${workspaceId}`;
  await gotoReady(page, overview);
  const room = await content(page).evaluate(
    (element) => element.scrollHeight - element.clientHeight,
  );
  expect(room, "the Overview scrolls at this height").toBeGreaterThan(80);
  const kept = Math.min(100, room);
  await scrollTo(page, kept);

  // The router follows the history API: the same page, another query.
  await page.evaluate(() => window.history.pushState(null, "", "?view=all"));
  await expect(page).toHaveURL((url) => url.search === "?view=all");
  await expect.poll(() => scrollTop(page)).toBe(0);
  const there = Math.min(40, room);
  await scrollTo(page, there);

  await page.goBack();
  await expect(page).toHaveURL((url) => url.search === "");
  await expect.poll(() => scrollTop(page)).toBe(kept);

  await page.goForward();
  await expect(page).toHaveURL((url) => url.search === "?view=all");
  await expect.poll(() => scrollTop(page)).toBe(there);
});
