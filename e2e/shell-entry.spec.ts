import { expect, test, type Page } from "@playwright/test";

import { authDe } from "../apps/web/src/messages/auth/de.ts";
import { authEn } from "../apps/web/src/messages/auth/en.ts";
import { galleryDe } from "../apps/web/src/messages/gallery/de.ts";
import { galleryEn } from "../apps/web/src/messages/gallery/en.ts";
import { hydrated } from "./support/hydrated.ts";
import type { Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

/**
 * The entry frame (spec "The entry frame") on its gallery page, the
 * app's EntryShell around a short sign-in form whose pretend request
 * says which field is missing or, with both filled, shows the one
 * Banner: the tab order (the password's toggle and "Forgot password?"
 * after the password, before the button), the two panes from 1,020 px
 * with the title in place when an error appears, one column on tablets,
 * and nothing sideways at 320 px with the focused field in view.
 *
 * Not automated, for Task 24's walk: Chromium (and Safari) offer to
 * fill the password field from a saved password and to save a new one
 * after a sign-in (`autocomplete="current-password"` / "new-password").
 */

const text = (locale: Locale) => ({
  form: (locale === "de" ? galleryDe : galleryEn).gallery.entryFrame
    .short as typeof galleryEn.gallery.entryFrame.short,
  frame: (locale === "de" ? authDe : authEn)
    .entryFrame as typeof authEn.entryFrame,
});

let pageErrors: Error[] = [];
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
});
test.afterEach(() => {
  expect(pageErrors, "errors in the page").toEqual([]);
});

/** Opens the frame's short form and waits until its toggle answers. */
async function openFrame(page: Page, locale: Locale) {
  const toggle = page.getByRole("button", {
    name: text(locale).frame.showPassword,
  });
  await gotoReady(page, `/gallery/entry-frame?locale=${locale}`, toggle);
  await hydrated(page.getByRole("button", { name: text(locale).form.submit }));
  return toggle;
}

test('Tab goes Email, Password, its toggle, "Forgot password?", the button', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  const toggle = await openFrame(page, locale);
  const email = page.getByLabel(t.form.email, { exact: true });
  const password = page.getByLabel(t.form.password, { exact: true });
  await email.focus();
  const order = [
    password,
    toggle,
    page.getByRole("link", { name: t.form.forgot }),
    page.getByRole("button", { name: t.form.submit }),
    page.getByRole("link", { name: t.form.createOne }),
  ];
  for (const next of order) {
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
  }
  // The password manager's attributes.
  await expect(email).toHaveAttribute("autocomplete", "email");
  await expect(password).toHaveAttribute("autocomplete", "current-password");
  await expect(password).toHaveAttribute("type", "password");

  // The toggle shows the text and hides it again when the focus leaves.
  await password.fill("not-a-real-password-0000");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(password).toHaveAttribute("type", "text");
  // Pressing the toggle did not send the form.
  await expect(page.getByTestId("entry-banner")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(password).toBeFocused();
  await expect(password).toHaveAttribute("type", "text");
  await page.keyboard.press("Shift+Tab");
  await expect(password).toHaveAttribute("type", "password");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  // The value never left the page: not in the URL.
  expect(page.url()).not.toContain("not-a-real-password");
});

test("at 1,280 px the form pane is 34 rem wide and the title's top does not move when an error appears", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFrame(page, locale);
  const main = page.getByRole("main");
  const rem = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  expect((await main.boundingBox())!.width).toBeCloseTo(34 * rem, 0);
  expect((await main.boundingBox())!.height).toBeCloseTo(800, 0);
  // The brand pane beside it, its sentence hidden from assistive
  // technology (not a description, not in the main).
  const sentence = page.getByText(t.frame.brandSentence);
  await expect(sentence).toBeVisible();
  expect((await sentence.boundingBox())!.x).toBeGreaterThan(34 * rem);
  await expect(main).not.toContainText(t.frame.brandSentence);
  await expect(
    page.getByRole("paragraph").filter({ hasText: t.frame.brandSentence }),
  ).toHaveCount(0);
  // The block starts at 22 % of the window's height.
  const title = page.getByRole("heading", { level: 1 });
  const before = (await title.boundingBox())!.y;
  expect(before).toBeGreaterThanOrEqual(0.22 * 800 - 1);

  // A field error: the field takes the focus, the title stays.
  const submit = page.getByRole("button", { name: t.form.submit });
  await submit.click();
  const email = page.getByLabel(t.form.email, { exact: true });
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(t.form.emailMissing)).toBeVisible();
  expect((await title.boundingBox())!.y).toBe(before);

  // The Banner: it takes the focus, the password is emptied, the email kept.
  await email.fill("dana@example.org");
  const password = page.getByLabel(t.form.password, { exact: true });
  await password.fill("not-a-real-password-0000");
  await page.keyboard.press("Enter");
  const banner = page.getByRole("alert").filter({ hasText: t.form.wrong });
  await expect(banner).toBeFocused();
  await expect(password).toHaveValue("");
  await expect(email).toHaveValue("dana@example.org");
  expect((await title.boundingBox())!.y).toBe(before);
});

test("at 768 px there is one column and no brand pane in view", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 768, height: 1024 });
  await openFrame(page, locale);
  await expect(page.getByText(text(locale).frame.brandSentence)).toBeHidden();
  const main = page.getByRole("main");
  expect((await main.boundingBox())!.width).toBeCloseTo(768, 0);
  // The block: 26 rem, centred, 96 px below the 64 px band.
  const block = page.getByTestId("entry-block");
  const box = (await block.boundingBox())!;
  const rem = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).fontSize),
  );
  expect(box.width).toBeCloseTo(26 * rem, 0);
  expect(box.x + box.width / 2).toBeCloseTo(768 / 2, 0);
  expect(box.y).toBeCloseTo(64 + 96, 0);
});

test("at 320 px nothing overflows sideways and the focused field is in view", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  // A short phone window, as with the on-screen keyboard open.
  await page.setViewportSize({ width: 320, height: 420 });
  await openFrame(page, locale);
  await expectNoHorizontalOverflow(page);
  const password = page.getByLabel(t.form.password, { exact: true });
  await page.getByLabel(t.form.email, { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(password).toBeFocused();
  await expect(password).toBeInViewport({ ratio: 1 });
  // The button under it takes the focus and is in view too.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const submit = page.getByRole("button", { name: t.form.submit });
  await expect(submit).toBeFocused();
  await expect(submit).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalOverflow(page);
});
