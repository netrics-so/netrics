import { expect } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { accountDe } from "../../apps/web/src/messages/account/de.ts";
import { accountEn } from "../../apps/web/src/messages/account/en.ts";
import { hydrated } from "../support/hydrated.ts";

import { checkAdminPage, openAdminPage } from "./admin-page.ts";
import { pageVariants } from "./variants.ts";

/**
 * Task 18 of stage 4: the Account page (`/settings/account`) in the site
 * frame, the admin suite's spec of its own (e2e/visual/suite.ts: the
 * `admin` suite is admin.visual.spec.ts and every `admin-<name>` spec).
 *
 * - "account": the seed's owner (Robin Schmidt, Acme's owner, address
 *   fixed per test title, confirmed) on their Account page, nothing typed
 *   and nothing focused. The target is the whole site frame, its bar
 *   included (the logo, "Back to the app" from 720 px, the account menu's
 *   avatar), so the bar is snapped, checked by axe in both themes and at
 *   320 px with the page. No value the server stamps with the time is
 *   shown, so nothing is masked. The Language select shows the language
 *   the seed stored with the account ("English", "Deutsch"), not
 *   "Automatic (…)": that label is covered by the unit test
 *   (account-cards.test.tsx), not by a picture.
 *
 * 10 baselines: Chromium in six English and two German variants (phone
 * light and dark, tablet light, laptop light and dark, wide light; phone
 * light and laptop dark in German), and laptop-en-light in WebKit and
 * Firefox. axe runs at laptop size in both themes and on the light
 * phones, the 320 px check on the light phones (checkAreaPage).
 */
test.describe("account", () => {
  pageVariants(
    [
      "phone-en-light",
      "phone-en-dark",
      "tablet-en-light",
      "laptop-en-light",
      "laptop-en-dark",
      "wide-en-light",
      "phone-de-light",
      "laptop-de-dark",
    ],
    (v) => {
      test(`account ${v.id}`, async ({ page, context }) => {
        await openAdminPage(page, context, v, () => "/settings/account");
        const t = (v.locale === "de" ? accountDe : accountEn).account;
        const frame = page.getByTestId("site-frame");
        await expect(
          page.getByRole("heading", { level: 1, name: t.title }),
        ).toBeVisible();
        await expect(
          page
            .getByRole("table", { name: t.memberships })
            .getByRole("row")
            .nth(1),
        ).toBeVisible();
        await hydrated(
          page.getByRole("button", { name: t.changePassword, exact: true }),
        );
        await page.mouse.move(0, 0);
        await checkAdminPage(page, "account", v, { target: frame });
      });
    },
  );
});
