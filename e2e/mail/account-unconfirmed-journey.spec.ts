import { accountDe } from "../../apps/web/src/messages/account/de.ts";
import { accountEn } from "../../apps/web/src/messages/account/en.ts";
import { THEME_COOKIE } from "../../apps/web/src/lib/preference-cookies.ts";
import { authText, newAccount, signUpThroughPage } from "../support/entry.ts";
import { hydrated } from "../support/hydrated.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "../visual/variants.ts";
import { expect, localeOf, test } from "./fixtures.ts";

// The Account page of an account whose address is not confirmed yet, on
// the stack that sends mail, where confirmation is required (stage 4 of
// milestone 18, Task 18; spec "Account"): the Profile card's "Not
// confirmed" and "Confirm", which leads to the confirm step on `/`. The
// state has no baseline: axe and the 320 px check run here, with the
// site frame's bar, in the light and the dark theme.

test('an unconfirmed address shows "Not confirmed" and "Confirm" leads to the step', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const t = (locale === "de" ? accountDe : accountEn).account;
  const account = newAccount(locale);
  await signUpThroughPage(page, locale, account);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const theme of ["light", "dark"] as const) {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/settings/account");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const profile = page.getByRole("region", { name: t.profile, exact: true });
    await expect(
      profile.getByText(t.notConfirmed, { exact: true }),
    ).toBeVisible();
    await expect(
      profile.getByRole("link", { name: t.confirm, exact: true }),
    ).toHaveAttribute("href", "/");
    // Read-only: no control in the card but the link.
    await expect(profile.getByRole("button")).toHaveCount(0);
    await expect(profile.getByRole("textbox")).toHaveCount(0);
    await expectNoA11yViolations(page, [], ['[data-testid="site-frame"]']);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
  }

  const confirm = page
    .getByRole("region", { name: t.profile, exact: true })
    .getByRole("link", { name: t.confirm, exact: true });
  await hydrated(confirm);
  await confirm.click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: authText(locale).confirmAddress.title,
    }),
  ).toBeVisible();
});
