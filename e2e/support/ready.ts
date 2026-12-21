import type { Locator, Page } from "@playwright/test";

import { hydrated } from "./hydrated.ts";
import { shortcutReady } from "./shortcuts.ts";

/**
 * Loads `url` and waits until the page answers clicks and keys: a click
 * or key on a freshly loaded page before hydration reaches no listener,
 * and Playwright does not retry it. A page in the shell (and the
 * gallery, which has the palette too) is ready once the palette shortcut
 * listens (an effect after hydration, SHORTCUT_MARKS); elsewhere pass
 * `marker`, an element that must be hydrated first.
 */
export async function gotoReady(
  page: Page,
  url: string,
  marker?: Locator,
): Promise<void> {
  await page.goto(url);
  if (marker) await hydrated(marker);
  else await shortcutReady(page, "palette");
}

/**
 * Loads a page of the shell and waits until it answers: the shell (the
 * palette shortcut listens) and the page's own client part, which streams
 * behind the page's loading boundary and hydrates after the shell (#1272):
 * its heading is hydrated. A click before that reaches no listener, and
 * Playwright does not retry it.
 */
export async function openPage(page: Page, url: string): Promise<void> {
  await gotoReady(page, url);
  await hydrated(page.getByTestId("content").locator("h1").first());
}
