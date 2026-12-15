import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { screensDe } from "../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../apps/web/src/messages/screens/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { SCREEN_NAMES, seedScreens } from "./support/screens.ts";
import { startWorkspace } from "./support/session.ts";

/**
 * Revoking a screen from its row's menu on the Screens list (#835, spec
 * "Screens"): the question names the screen; Cancel keeps it; Revoke
 * shows it revoked at once, under the Revoked tile with the counts
 * changed, before the page's data has reloaded.
 */

const text = (locale: Locale) =>
  (locale === "de" ? screensDe : screensEn).screens as typeof screensEn.screens;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function list(page: Page, locale: Locale) {
  const t = text(locale);
  const table = page.getByRole("table", { name: t.tableLabel });
  const group = page.getByRole("group", { name: t.tilesLabel });
  return {
    table,
    row: (name: string) =>
      table.getByRole("row").filter({
        has: page.getByRole("link", { name: new RegExp(`^${escape(name)}`) }),
      }),
    tile: (label: string) =>
      group.getByRole("button", { name: new RegExp(`^${escape(label)}`) }),
  };
}

test("Revoke in the row menu asks in a dialog that names the screen; Cancel keeps it; Revoke moves it under the Revoked tile and the count drops", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seedScreens(page, workspaceId);
  const $ = list(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/screens`);
  const description = (online: number, total: number) =>
    page.getByText(fill(t.description, { online, total }), { exact: true });
  await expect(description(1, 3)).toBeVisible();
  await expect($.tile(t.tiles.all)).toHaveAccessibleName(`${t.tiles.all} 3`);
  await expect($.tile(t.tiles.revoked)).toHaveAccessibleName(
    `${t.tiles.revoked} 1`,
  );

  const name = SCREEN_NAMES.online;
  const row = $.row(name);
  const menu = row.getByRole("button", { name: fill(t.menuLabel, { name }) });
  const question = page.getByRole("alertdialog", {
    name: fill(t.revokeTitle, { name }),
  });

  // Cancel keeps it.
  await row.hover();
  await menu.click();
  await page.getByRole("menuitem", { name: t.menu.revoke }).click();
  await expect(question).toBeVisible();
  await expect(question).toContainText(t.revokeText);
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toBeHidden();
  await expect(row).toHaveCount(1);

  // The page's data reloads after the revocation (router.refresh). Slowed
  // down here, as on a slow network, the page must say so before.
  await page.route(
    (url) => url.pathname.endsWith("/screens"),
    async (route) => {
      if (route.request().headers()["rsc"])
        await new Promise((resolve) => setTimeout(resolve, 10_000));
      await route.continue();
    },
  );
  await row.hover();
  await menu.click();
  await page.getByRole("menuitem", { name: t.menu.revoke }).click();
  await question
    .getByRole("button", { name: t.revokeConfirm, exact: true })
    .click();
  const soon = { timeout: 4_000 };
  await expect(row).toHaveCount(0, soon);
  await expect($.tile(t.tiles.all)).toHaveAccessibleName(
    `${t.tiles.all} 2`,
    soon,
  );
  await expect($.tile(t.tiles.online)).toHaveAccessibleName(
    `${t.tiles.online} 0`,
    soon,
  );
  await expect($.tile(t.tiles.revoked)).toHaveAccessibleName(
    `${t.tiles.revoked} 2`,
    soon,
  );
  await expect(description(0, 2)).toBeVisible(soon);
  await expect(
    page.getByRole("status").filter({ hasText: fill(t.revoked, { name }) }),
  ).toBeVisible(soon);

  // Under Revoked, said so.
  await $.tile(t.tiles.revoked).click();
  await expect($.row(name)).toHaveCount(1);
  await expect($.row(name)).toContainText(t.status.revoked);
});
