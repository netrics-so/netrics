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
