import { expect, test, type Page } from "@playwright/test";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * WizardFrame and Stepper in the gallery (the "wizard" section, its step
 * in `?wizardStep=`): done steps are links the keyboard reaches and
 * upcoming ones are not (Review Focus 5), the phone form says "Step 2 of
 * 4" with the step's name without widening the page in German (Review
 * Focus 1), the footer stays pinned while the step scrolls, and the
 * browser's Back returns to the previous step (Review Focus 4).
 */

function text(locale: Locale) {
  return (locale === "de" ? galleryDe : galleryEn).gallery
    .wizard as typeof galleryEn.gallery.wizard;
}

const STEPS = ["choose", "connect", "data", "done"] as const;

async function openWizard(page: Page, locale: Locale, step?: number) {
  const query = step === undefined ? "" : `&wizardStep=${step}`;
  await gotoReady(page, `/gallery?theme=light&locale=${locale}${query}`);
  const section = page.getByTestId("gallery-wizard");
  await section.scrollIntoViewIfNeeded();
  return section;
}

const stepper = (page: Page) => page.getByTestId("gallery-wizard-stepper");

/** The Stepper's current step: the element marked aria-current="step". */
const current = (page: Page) => stepper(page).locator('[aria-current="step"]');

test.describe("wizard", () => {
  test("Tab reaches each done step and skips upcoming ones; Enter opens it", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openWizard(page, locale, 3);
    await expect(current(page)).toContainText(t.data);

    const nav = page.getByRole("navigation", { name: t.steps });
    const links = nav.getByRole("link");
    await expect(links).toHaveCount(2);
    const upcoming = nav.locator('[data-slot="stepper-upcoming"]');
    await expect(upcoming).toHaveCount(1);
    await expect(upcoming).toContainText(t.done);
    await expect(nav.getByRole("button")).toHaveCount(0);

    // Each state in words for assistive technology: a done step's link is
    // named with it, an upcoming step says it after its name.
    const escape = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const named = (label: string, state: string) =>
      new RegExp(`^${escape(label)}\\s*,\\s*${escape(state)}$`);
    await expect(
      nav.getByRole("link", { name: t.choose }),
    ).toHaveAccessibleName(named(t.choose, t.stateDone));
    await expect(
      nav.getByRole("link", { name: t.connect }),
    ).toHaveAccessibleName(named(t.connect, t.stateDone));
    await expect(upcoming).toContainText(t.stateUpcoming);

    // From the cancel link, Tab walks the done steps in order, then leaves
    // the Stepper: neither the current nor the upcoming step is a stop.
    await page.getByRole("link", { name: t.cancel }).focus();
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link", { name: t.choose })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link", { name: t.connect })).toBeFocused();
    await page.keyboard.press("Tab");
    const inStepper = await nav.evaluate((element) =>
      element.contains(document.activeElement),
    );
    expect(inStepper).toBe(false);

    // Back on the second done step, Enter opens it.
    await page.keyboard.press("Shift+Tab");
    await expect(nav.getByRole("link", { name: t.connect })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/[?&]wizardStep=2\b/);
    await expect(current(page)).toContainText(t.connect);
    await expect(links).toHaveCount(1);
    // The followed link is gone with its step: the focus is on the
    // wizard's title, never on the page's body, and Tab goes on from there
    // (the one done step's link is next).
    await expect(
      page.getByRole("heading", { level: 1, name: t.title }),
    ).toBeFocused();
    expect(
      await page.evaluate(() => document.activeElement === document.body),
    ).toBe(false);
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link", { name: t.choose })).toBeFocused();
    // The theme and language stay with the URL.
    expect(new URL(page.url()).searchParams.get("locale")).toBe(locale);
    expect(new URL(page.url()).searchParams.get("theme")).toBe("light");
  });

  test('at 375 px the Stepper shows "Step 2 of 4" and the step name, in German without overflow', async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.setViewportSize({ width: 375, height: 812 });
    await openWizard(page, locale);
    const compact = stepper(page).locator('[data-slot="stepper-compact"]');
    await expect(compact).toBeVisible();
    await expect(compact).toContainText(
      fill(t.compact, { current: 2, total: 4 }),
    );
    await expect(compact).toContainText(t.connect);
    // The list is gone for everyone, assistive technology included.
    await expect(stepper(page).locator("ol")).toBeHidden();
    await expect(page.getByRole("link", { name: t.choose })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    // The buttons of the back slot (a small one: 32 px elsewhere) and of
    // the footer are touch targets.
    const frame = page.getByTestId("gallery-wizard-frame");
    const touch = frame.locator(
      '[data-slot="wizard-back"] [data-slot="button"], [data-slot="wizard-footer"] [data-slot="button"]',
    );
    // Cancel, Save draft, Back, Continue.
    await expect(touch).toHaveCount(4);
    for (const button of await touch.all()) {
      const box = await button.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    // The longest step names, in both languages, at the phone breakpoint's
    // edge: still no sideways scrolling.
    await page.setViewportSize({ width: 320, height: 812 });
    await expectNoHorizontalOverflow(page);
    for (const step of [1, 3, 4]) {
      await openWizard(page, locale, step);
      await expect(current(page)).toContainText(t[STEPS[step - 1]!]);
      await expectNoHorizontalOverflow(page);
    }
  });

  test("the footer stays visible while the content scrolls and the window itself does not scroll", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openWizard(page, locale, 3);
    const container = page.getByTestId("gallery-wizard-container");
    const footer = container.locator('[data-slot="wizard-footer"]');
    await expect(footer.getByRole("link", { name: t.finish })).toBeVisible();

    // The step is longer than its container: it scrolls.
    const room = await container.evaluate((element) => ({
      scroll: element.scrollHeight,
      client: element.clientHeight,
    }));
    expect(room.scroll).toBeGreaterThan(room.client + 200);

    /** The footer's bottom against the container's, in px. */
    const gap = () =>
      page.evaluate(() => {
        const box = document.querySelector(
          '[data-testid="gallery-wizard-container"]',
        )!;
        const foot = box.querySelector('[data-slot="wizard-footer"]')!;
        return (
          box.getBoundingClientRect().bottom -
          foot.getBoundingClientRect().bottom
        );
      });

    const windowY = await page.evaluate(() => window.scrollY);
    for (const top of [0, 300, 100_000]) {
      await container.evaluate(
        (element, y) => element.scrollTo({ top: y }),
        top,
      );
      await expect.poll(gap).toBeLessThanOrEqual(1);
      expect(await gap()).toBeGreaterThanOrEqual(-1);
      await expect(
        footer.getByRole("link", { name: t.finish }),
      ).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(windowY);
    }

    // A control focused by Tab under the footer is scrolled clear of it.
    await container.evaluate((element) => element.scrollTo({ top: 0 }));
    const last = container.getByRole("checkbox").last();
    await last.focus();
    const [lastBox, footBox] = await Promise.all([
      last.boundingBox(),
      footer.boundingBox(),
    ]);
    expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(footBox!.y + 1);
  });

  test("Back in the browser returns to the previous step", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openWizard(page, locale);
    await expect(current(page)).toContainText(t.connect);

    await page.getByRole("link", { name: t.next }).click();
    await expect(page).toHaveURL(/[?&]wizardStep=3\b/);
    await expect(current(page)).toContainText(t.data);

    await page.goBack();
    await expect(page).not.toHaveURL(/wizardStep=3/);
    await expect(current(page)).toContainText(t.connect);
    await page.goForward();
    await expect(current(page)).toContainText(t.data);
  });
});
