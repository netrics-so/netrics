import { expect, test, type Page } from "@playwright/test";

import { shellDe } from "../apps/web/src/messages/shell/de.ts";
import { shellEn } from "../apps/web/src/messages/shell/en.ts";
import type { Locale } from "./support/labels.ts";
import { flyout, focusIn, focused, opened } from "./support/layers.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";

/**
 * The focus trap of a flyout does not depend on timing (#1399). Base UI's
 * guards at the layer's edges hand the focus on in the next animation
 * frame; a second Tab before that frame used to leave the layer for the
 * first control of the page behind (the shell's skip link). The page
 * behind is inert while the layer is open, so the browser never lands
 * there. Frames are held here on purpose: both Tabs fall inside one.
 */

const shell = (locale: Locale) =>
  (locale === "de" ? shellDe : shellEn).shell as typeof shellEn.shell;

/** Holds every requestAnimationFrame callback until released. */
async function holdFrames(page: Page) {
  await page.evaluate(() => {
    const held: FrameRequestCallback[] = [];
    const original = window.requestAnimationFrame.bind(window);
    const w = window as unknown as {
      __release: () => void;
    };
    window.requestAnimationFrame = (callback) => {
      held.push(callback);
      return held.length;
    };
    w.__release = () => {
      window.requestAnimationFrame = original;
      for (const callback of held.splice(0)) original(callback);
    };
  });
}

/** Whether the focus is on a control of the page behind the layer. */
const onPageBehind = (page: Page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    return !active.closest("[data-base-ui-portal]");
  });

test("Tab twice inside one frame past the flyout's last control never reaches the page behind", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `${ORIGIN}/workspaces/${workspaceId}/team?invite=1`);
  const sheet = flyout(page);
  await opened(sheet);
  await expect.poll(() => focusIn(sheet)).toBe(true);
  // Hidden from assistive technology while the layer is open, so by id.
  const skip = page.getByTestId("skip-link");
  await expect(skip).toHaveText(shell(locale).skipToContent);

  // From the flyout's last control, two Tabs inside one frame, then
  // Shift+Tab twice from its first.
  for (const [edge, key] of [
    ["last", "Tab"],
    ["first", "Shift+Tab"],
  ] as const) {
    await sheet.evaluate((element, which) => {
      const tabbable = [
        ...element.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ];
      (which === "last" ? tabbable.at(-1) : tabbable[0])!.focus();
    }, edge);
    await holdFrames(page);
    await page.keyboard.press(key);
    expect(await onPageBehind(page), `${key} 1: ${await focused(page)}`).toBe(
      false,
    );
    await page.keyboard.press(key);
    expect(await onPageBehind(page), `${key} 2: ${await focused(page)}`).toBe(
      false,
    );
    await page.evaluate(() =>
      (window as unknown as { __release: () => void }).__release(),
    );
    await expect.poll(() => focusIn(sheet)).toBe(true);
  }

  // Asked directly, the page's skip link does not take the focus either.
  await skip.evaluate((link) => (link as HTMLElement).focus());
  expect(await onPageBehind(page), await focused(page)).toBe(false);

  // Closed, the page is usable again.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await skip.evaluate((link) => (link as HTMLElement).focus());
  await expect(skip).toBeFocused();
});
