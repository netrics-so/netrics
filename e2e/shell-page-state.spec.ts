import { expect, test, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * PageState in the gallery (the "page-state" section): each kind names
 * itself with its title as a heading, only the error's title and
 * description are an alert, the caller's retry and back actions are
 * reachable by keyboard (Review Focus 3: a direct URL without access
 * gets a way back), and the long
 * German texts and unbroken names wrap on a phone instead of widening
 * the page (Review Focus 1).
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .pageState as typeof galleryEn.gallery.pageState;
}

async function openStates(page: Page, locale: Locale) {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}`);
  const section = page.getByTestId("gallery-page-state");
  await section.scrollIntoViewIfNeeded();
  return section;
}

test.describe("page states", () => {
  test("each kind has its title as heading; only the error is an alert", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const section = await openStates(page, locale);

    const error = section.getByTestId("gallery-page-state-error");
    const noAccess = section.getByTestId("gallery-page-state-no-access");
    const notFound = section.getByTestId("gallery-page-state-not-found");
    await expect(error).toHaveAttribute("data-kind", "error");
    await expect(noAccess).toHaveAttribute("data-kind", "no-access");
    await expect(notFound).toHaveAttribute("data-kind", "not-found");

    await expect(
      error.getByRole("heading", { name: t.errorTitle }),
    ).toBeVisible();
    await expect(
      noAccess.getByRole("heading", { name: t.noAccessTitle }),
    ).toBeVisible();
    await expect(
      notFound.getByRole("heading", { name: t.notFoundTitle }),
    ).toBeVisible();

    // The alert is what failed (title and description), not the
    // actions or the reference.
    const alerts = section.getByRole("alert");
    await expect(alerts).toHaveCount(1);
    await expect(alerts).toContainText(t.errorTitle);
    await expect(alerts).toContainText(t.errorDescription);
    await expect(alerts).not.toContainText(t.retry);
    await expect(alerts).not.toContainText(t.errorDetail);
    await expect(alerts.getByRole("button")).toHaveCount(0);

    // The reference: its label beside it, the bare value alone in the
    // element a click selects whole.
    await expect(error.locator('[data-slot="page-state-detail"]')).toHaveText(
      `${t.errorDetailLabel} ${t.errorDetail}`,
    );
    await expect(
      error.locator('[data-slot="page-state-detail-value"]'),
    ).toHaveText(t.errorDetail);
  });

  test("the keyboard reaches retry, the second way on and each way back", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const section = await openStates(page, locale);
    const error = section.getByTestId("gallery-page-state-error");

    const retry = error.getByRole("button", { name: t.retry });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(error.getByRole("link", { name: t.errorHome })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      section
        .getByTestId("gallery-page-state-no-access")
        .getByRole("link", { name: t.noAccessBack }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      section
        .getByTestId("gallery-page-state-not-found")
        .getByRole("link", { name: t.notFoundBack }),
    ).toBeFocused();
  });

  test("long texts wrap on a phone; the actions are 44 px high", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    const section = await openStates(page, locale);
    await expectNoHorizontalOverflow(page);

    const back = section
      .getByTestId("gallery-page-state-not-found")
      .getByRole("link", { name: t.notFoundBack });
    const box = await back.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);

    await page.setViewportSize({ width: 320, height: 812 });
    await expectNoHorizontalOverflow(page);
  });
});
