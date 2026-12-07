import { expect, type Page } from "@playwright/test";

import { SHORTCUT_MARKS } from "../../apps/web/src/lib/shortcut-marks.ts";

const ATTRIBUTE = {
  palette: "data-palette-shortcut",
  menu: "data-menu-shortcut",
} as const satisfies Record<keyof typeof SHORTCUT_MARKS, string>;

/**
 * Waits until a shell shortcut is heard: Cmd/Ctrl+K ("palette") or
 * Cmd/Ctrl+B ("menu"). Their listeners are attached in effects after
 * hydration, so on a freshly loaded page a key pressed earlier reaches
 * nothing (the shell marks <html> once they listen; SHORTCUT_MARKS).
 */
export async function shortcutReady(
  page: Page,
  which: keyof typeof SHORTCUT_MARKS,
): Promise<void> {
  await expect(page.locator(`html[${ATTRIBUTE[which]}="on"]`)).toHaveCount(1);
}
