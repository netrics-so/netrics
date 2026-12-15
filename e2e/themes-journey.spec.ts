import { expect, test, type Page } from "@playwright/test";

import { apiErrorsDe } from "../apps/web/src/messages/api-errors/de.ts";
import { apiErrorsEn } from "../apps/web/src/messages/api-errors/en.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { seedBuildWorkspace } from "./visual/build-seed.ts";

/**
 * The Themes page (stage 3, plan Task 19; spec "Themes"): the workspace's
 * own themes and the built-ins as cards. Customize copies a built-in and
 * opens the copy; New theme is a flyout at `?new=1` whose typed name is
 * asked about at Back (Review Focus 1); a viewer sees New theme and
 * Customize disabled with the reason and `?new=1` opens nothing (Review
 * Focus 3); without own themes the first section is the empty state; the
 * keyboard reaches a card's link, then its menu, and a built-in card's
 * Customize alone.
 */

const themes = (locale: Locale) =>
  (locale === "de" ? settingsDe : settingsEn)
    .themes as typeof settingsEn.themes;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const viewerReason = (locale: Locale) =>
  (locale === "de" ? workspaceDe : workspaceEn).workspace.viewerHint.text;
const apiErrors = (locale: Locale) =>
  (locale === "de" ? apiErrorsDe : apiErrorsEn)
    .apiErrors as typeof apiErrorsEn.apiErrors;

const themesPath = (workspaceId: string) =>
  `/workspaces/${workspaceId}/settings/themes`;
const editorUrl = (workspaceId: string) =>
  new RegExp(
    `^${ORIGIN}/workspaces/${workspaceId}/settings/themes/[0-9a-f-]{36}$`,
  );

/** The two card lists and the parts a journey uses. */
function page$(page: Page, locale: Locale) {
  const t = themes(locale).list;
  const custom = page.getByRole("list", { name: t.custom });
  const builtin = page.getByRole("list", { name: t.builtin });
  return {
    custom,
    builtin,
    // The header's New theme (its copy in the pinned bar is not reachable
    // while the header shows).
    newTheme: page.getByRole("button", { name: t.newTheme, exact: true }),
    card: (list: typeof custom, name: string) =>
      list.getByRole("article", { name, exact: true }),
    flyout: page.getByRole("dialog", { name: t.newTheme }),
  };
}

async function openThemes(page: Page, workspaceId: string, query = "") {
  await gotoReady(page, themesPath(workspaceId) + query);
}

async function readThemes(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/themes`,
  );
  expect(response.status()).toBe(200);
  return (
    (await response.json()) as {
      themes: { id: string; name: string; base: string }[];
    }
  ).themes;
}

test("Customize on a built-in creates a copy and opens its editor", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openThemes(page, workspaceId);
  const $ = page$(page, locale);
  const paper = t.builtinNames.paper;

  await $.card($.builtin, paper)
    .getByRole("button", { name: fill(t.list.customizeNamed, { name: paper }) })
    .click();
  await expect(page).toHaveURL(editorUrl(workspaceId));
  const copyName = fill(t.copyName, { name: paper });
  expect(await readThemes(page, workspaceId)).toEqual([
    expect.objectContaining({ name: copyName, base: "paper" }),
  ]);

  // Back on the list, the copy is a card of its own, linked to the editor.
  await openThemes(page, workspaceId);
  const card = $.card($.custom, copyName);
  await expect(card).toContainText(fill(t.list.basedOn, { name: paper }));
  await expect(card.getByRole("link", { name: copyName })).toHaveAttribute(
    "href",
    new RegExp(`/settings/themes/[0-9a-f-]{36}$`),
  );
});

test("New theme opens the flyout at ?new=1, a name and a base create a theme", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openThemes(page, workspaceId);
  const $ = page$(page, locale);

  await $.newTheme.click();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}?new=1`);
  await expect($.flyout).toBeVisible();
  // An empty name is refused at the field, nothing is sent.
  await $.flyout.getByRole("button", { name: t.list.create }).click();
  await expect(
    $.flyout.getByRole("textbox", { name: t.list.name }),
  ).toHaveAccessibleDescription(t.list.nameRequired);

  await $.flyout
    .getByRole("textbox", { name: t.list.name })
    .fill("Lobby night");
  await $.flyout.getByRole("radio", { name: t.builtinNames.midnight }).click();
  await $.flyout.getByRole("button", { name: t.list.create }).click();
  await expect(page).toHaveURL(editorUrl(workspaceId));
  expect(await readThemes(page, workspaceId)).toEqual([
    expect.objectContaining({ name: "Lobby night", base: "midnight" }),
  ]);

  // Back from the new theme's editor reopens the flyout, empty: a save
  // never steps back (leave-guard rule 3), and each opening is a new form.
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}?new=1`);
  await expect($.flyout).toBeVisible();
  await expect(
    $.flyout.getByRole("textbox", { name: t.list.name }),
  ).toHaveValue("");
  await expect(
    $.flyout.getByRole("radio", { name: t.builtinNames.netrics_dark }),
  ).toBeChecked();

  // A reload of ?new=1 opens the flyout again; Close leaves the list.
  await openThemes(page, workspaceId, "?new=1");
  await expect($.flyout).toBeVisible();
  await $.flyout.getByRole("button", { name: common(locale).close }).click();
  await expect($.flyout).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}`);
  await expect($.card($.custom, "Lobby night")).toBeVisible();
});

test("a typed name, then Back: the leave question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const c = common(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openThemes(page, workspaceId);
  const $ = page$(page, locale);
  const questions = page.getByRole("alertdialog");

  await $.newTheme.click();
  const name = $.flyout.getByRole("textbox", { name: t.list.name });
  await name.fill("Half done");

  await page.goBack();
  await expect(questions).toHaveCount(1);
  await expect(questions).toContainText(c.leaveUnsaved);
  await questions.getByRole("button", { name: c.stay }).click();
  await expect(questions).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}?new=1`);
  await expect(name).toHaveValue("Half done");

  await page.goBack();
  await questions.getByRole("button", { name: c.leave }).click();
  // The flyout closes in place: the list stays, nothing was made.
  await expect($.flyout).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}`);
  await expect($.custom).toHaveCount(0);
  expect(await readThemes(page, workspaceId)).toEqual([]);
});

test("a member without dashboards:update sees both actions disabled with the reason", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const reason = viewerReason(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await becomeViewer(seed.workspaceId);
  await openThemes(page, seed.workspaceId);
  const $ = page$(page, locale);

  const create = $.newTheme;
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await expect(create).toHaveAccessibleDescription(reason);
  await create.press("Enter");
  await expect($.flyout).toHaveCount(0);

  const paper = t.builtinNames.paper;
  const customize = $.card($.builtin, paper).getByRole("button", {
    name: fill(t.list.customizeNamed, { name: paper }),
  });
  await expect(customize).toHaveAttribute("aria-disabled", "true");
  await expect(customize).toHaveAccessibleDescription(reason);
  // Enter shows the reason and goes nowhere.
  await customize.press("Enter");
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(seed.workspaceId)}`);
  expect(await readThemes(page, seed.workspaceId)).toHaveLength(1);

  // The own theme still opens; its menu changes nothing.
  const own = $.card($.custom, seed.names.theme!);
  await own.hover();
  await own
    .getByRole("button", {
      name: fill(t.list.menuLabel, { name: seed.names.theme! }),
    })
    .click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText([
    t.list.view,
    t.list.duplicate,
    t.list.delete,
  ]);
  await expect(items.nth(1)).toHaveAttribute("aria-disabled", "true");
  await expect(items.nth(2)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");

  // A direct ?new=1 opens nothing and drops the parameter.
  await openThemes(page, seed.workspaceId, "?new=1");
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(seed.workspaceId)}`);
  await expect($.flyout).toHaveCount(0);
});

test("no custom theme: the empty state", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openThemes(page, workspaceId);
  const $ = page$(page, locale);

  await expect($.custom).toHaveCount(0);
  await expect(page.getByText(t.list.emptyTitle)).toBeVisible();
  await expect(page.getByText(t.list.emptyDescription)).toBeVisible();
  await expect($.builtin.getByRole("article")).toHaveCount(5);
  await expect(page.getByText(t.allThemes)).toHaveCount(0);
});

test("Delete of a theme in use tells which dashboards use it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await openThemes(page, seed.workspaceId);
  const $ = page$(page, locale);
  const name = seed.names.theme!;

  const card = $.card($.custom, name);
  await card.hover();
  await card
    .getByRole("button", { name: fill(t.list.menuLabel, { name }) })
    .click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(fill(t.list.deleteTitle, { name }));
  await question.getByRole("button", { name: t.list.deleteConfirm }).click();
  await expect(
    page
      .getByText(
        fill(apiErrors(locale).theme_in_use_by, { names: seed.names.brand! }),
      )
      .first(),
  ).toBeVisible();
  await expect(card).toBeVisible();
  expect(await readThemes(page, seed.workspaceId)).toHaveLength(1);
});

test("Tab reaches a card's link, then its menu; a built-in card's only stop is Customize", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await openThemes(page, seed.workspaceId);
  const $ = page$(page, locale);
  const name = seed.names.theme!;
  const own = $.card($.custom, name);

  const link = own.getByRole("link", { name });
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    own.getByRole("button", { name: fill(t.list.menuLabel, { name }) }),
  ).toBeFocused();

  // From the last own card on: each built-in is one stop, its Customize.
  await page.keyboard.press("Tab");
  for (const key of ["netrics_dark", "light"] as const) {
    const builtinName = t.builtinNames[key];
    await expect(
      $.card($.builtin, builtinName).getByRole("button", {
        name: fill(t.list.customizeNamed, { name: builtinName }),
      }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
  }
});
