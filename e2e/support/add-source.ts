import { expect, type Locator, type Page } from "@playwright/test";

import { hydrated } from "./hydrated.ts";
import { gotoReady } from "./ready.ts";

/**
 * Add source's wizard has its browser render: React has hydrated its
 * frame. gotoReady waits for the shell only, and the page hydrates in its
 * own Suspense boundary (loading.tsx); before this, a click on a step
 * link is a full page load and a submit a native GET of the form.
 */
export async function addSourceReady(page: Page): Promise<void> {
  await hydrated(page.getByTestId("add-source"));
}

/** Opens Add source at `url` and waits for its browser render. */
export async function openAddSource(page: Page, url: string): Promise<void> {
  await gotoReady(page, url);
  await addSourceReady(page);
}

/**
 * Makes the app's navigations to Add source arrive whole: nothing of the
 * page is prefetched, and its data comes in one piece. With the wizard's
 * code already loaded (it was open once in this document), React then
 * renders the wizard in the navigation's own commit, before the router
 * has written the new URL into the history: the order a fast answer
 * gives by chance (a link not prefetched yet, a navigation from code),
 * made the rule here. Full page loads are left alone.
 */
export async function addSourceArrivesWhole(page: Page): Promise<void> {
  await page.route("**/connections/new*", async (route) => {
    const headers = route.request().headers();
    if (
      headers["next-router-prefetch"] !== undefined ||
      headers["next-router-segment-prefetch"] !== undefined
    )
      return route.abort();
    if (headers["rsc"] === undefined) return route.fallback();
    const response = await route.fetch();
    return route.fulfill({ response, body: await response.body() });
  });
}

/**
 * Enters Add source as a user does, by a link of the app (a navigation
 * in the app, no page load), and waits for its browser render.
 */
export async function followToAddSource(
  page: Page,
  link: Locator,
): Promise<void> {
  await link.click();
  await expect(page).toHaveURL(/\/connections\/new$/);
  await addSourceReady(page);
}
