import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { formatMessage } from "../packages/domain/src/i18n/message-format.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady, openPage } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";
import { seedBuildWorkspace } from "./visual/build-seed.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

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
const previewLabel = (locale: Locale) =>
  (locale === "de" ? studioDe : studioEn).themePreview.label;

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
  await openPage(page, themesPath(workspaceId) + query);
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
  // Told, not asked: the dashboards named, one button.
  const told = page.getByRole("dialog", {
    name: fill(t.editor.inUseTitle, { name }),
  });
  await expect(told).toContainText(seed.names.brand!);
  // Each dashboard named is a link to it in the Studio, where its theme
  // is changed.
  await expect(
    told.getByRole("link", { name: seed.names.brand!, exact: true }),
  ).toHaveAttribute(
    "href",
    `/workspaces/${seed.workspaceId}/dashboards/${seed.dashboards.brand}/studio`,
  );
  await expect(told.getByRole("button")).toHaveText([common(locale).close]);
  await told.getByRole("button").click();
  await expect(told).toHaveCount(0);
  await expect(card).toBeVisible();
  expect(await readThemes(page, seed.workspaceId)).toHaveLength(1);
});

test("Delete from a card's menu: the notice names the theme, the card leaves and the focus moves to the next card", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await makeTheme(page, workspaceId, "Alpha");
  await makeTheme(page, workspaceId, "Beta");
  await openThemes(page, workspaceId);
  const $ = page$(page, locale);

  const card = $.card($.custom, "Alpha");
  await card.hover();
  await card
    .getByRole("button", { name: fill(t.list.menuLabel, { name: "Alpha" }) })
    .click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.list.deleteConfirm })
    .click();
  // The notice, as the shell's search pill shows it.
  await expect(
    page
      .getByTestId("search-pill")
      .getByText(fill(t.list.deleted, { name: "Alpha" }), { exact: true })
      .first(),
  ).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(
    $.card($.custom, "Beta").getByRole("link", { name: "Beta" }),
  ).toBeFocused();
  expect((await readThemes(page, workspaceId)).map((x) => x.name)).toEqual([
    "Beta",
  ]);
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

// The theme editor (plan Task 20; spec "Themes", Editor): the form beside
// the live preview and the contrast table, Save in the header, Reset and
// Delete in its menu.

const editorPath = (workspaceId: string, themeId: string) =>
  `${themesPath(workspaceId)}/${themeId}`;

/** The editor's parts a journey uses. */
function editor$(page: Page, locale: Locale) {
  const t = themes(locale);
  // The header's copies (the pinned bar's are not reachable meanwhile).
  return {
    colour: (token: keyof typeof t.tokens) =>
      page.getByRole("textbox", { name: t.tokens[token].label, exact: true }),
    name: page.getByRole("textbox", { name: t.editor.name, exact: true }),
    save: page.getByRole("button", { name: t.editor.save, exact: true }),
    more: page.getByRole("button", { name: t.editor.more, exact: true }),
    preview: page.getByRole("img", { name: previewLabel(locale) }),
    divider: page.getByRole("separator", { name: t.editor.divider }),
  };
}

/** Opens the editor once its client part answers. */
async function openEditor(
  page: Page,
  locale: Locale,
  workspaceId: string,
  themeId: string,
) {
  await gotoReady(page, editorPath(workspaceId, themeId));
  await hydrated(editor$(page, locale).name);
}

/** A theme of the workspace's own, made through the API. */
async function makeTheme(page: Page, workspaceId: string, name: string) {
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/themes`,
    { data: { name, base: "netrics_dark" } },
  );
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { theme: { id: string } }).theme.id;
}

async function readTheme(page: Page, workspaceId: string, themeId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/themes/${themeId}`,
  );
  expect(response.status()).toBe(200);
  return (
    (await response.json()) as {
      theme: {
        name: string;
        version: number;
        tokens: Record<string, string | number>;
      };
    }
  ).theme;
}

// After Save, the saved colour is read once the save has answered: Save
// is disabled while it sends as well as once it is clean, so its state
// alone let the read come first (#1497, run 52162124495: the read
// answered before the save did). The second case answers the save 1 s
// late.
for (const slow of [false, true])
  test(`a changed colour, then a link in the menu: the leave question; Stay keeps the colour${slow ? " (a slow save)" : ""}`, async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const c = common(locale);
    const seed = await seedBuildWorkspace(page, { locale, theme: true });
    const themeUrl = `**/v1/workspaces/${seed.workspaceId}/themes/${seed.themeId!}`;
    if (slow)
      await page.route(themeUrl, async (route) => {
        if (route.request().method() === "PUT")
          await new Promise((resolve) => setTimeout(resolve, 1_000));
        await route.continue();
      });
    await openEditor(page, locale, seed.workspaceId, seed.themeId!);
    const $ = editor$(page, locale);
    const questions = page.getByRole("alertdialog");

    await $.colour("accent").fill("#ff5a1f");
    await page.getByTestId("nav-dashboards").click();
    await expect(questions).toHaveCount(1);
    await expect(questions).toContainText(c.leaveUnsaved);
    await questions.getByRole("button", { name: c.stay }).click();
    await expect(questions).toHaveCount(0);
    await expect(page).toHaveURL(
      `${ORIGIN}${editorPath(seed.workspaceId, seed.themeId!)}`,
    );
    await expect($.colour("accent")).toHaveValue("#ff5a1f");

    // Saved, the same link leaves without a question.
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url().endsWith(`/themes/${seed.themeId!}`),
    );
    await $.save.click();
    expect((await saved).status()).toBe(200);
    await expect($.save).toHaveAttribute("aria-disabled", "true");
    expect(
      (await readTheme(page, seed.workspaceId, seed.themeId!)).tokens.accent,
    ).toBe("#ff5a1f");
    await page.getByTestId("nav-dashboards").click();
    await expect(page).toHaveURL(
      `${ORIGIN}/workspaces/${seed.workspaceId}/dashboards`,
    );
    await expect(questions).toHaveCount(0);
  });

test("a save while a newer version exists shows the save conflict banner; Load theirs shows the other person's colours (#1207)", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const conflict = (locale === "de" ? commonDe : commonEn).saveConflict;
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  const themeId = seed.themeId!;
  await openEditor(page, locale, seed.workspaceId, themeId);
  const $ = editor$(page, locale);

  // Someone else saves meanwhile.
  const before = await readTheme(page, seed.workspaceId, themeId);
  const theirs = await page.request.put(
    `/v1/workspaces/${seed.workspaceId}/themes/${themeId}`,
    {
      data: {
        version: before.version,
        name: before.name,
        tokens: { ...before.tokens, accent: "#22aa66" },
      },
    },
  );
  expect(theirs.status(), await theirs.text()).toBe(200);

  await $.colour("accent").fill("#ff5a1f");
  await $.save.click();
  const banner = page.getByRole("alert").filter({
    hasText: conflict.title,
  });
  await expect(banner).toBeVisible();
  // Nothing lost: the colour typed is still there.
  await expect($.colour("accent")).toHaveValue("#ff5a1f");

  await banner.getByRole("button", { name: conflict.loadTheirs }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(conflict.loadTitle);
  await question.getByRole("button", { name: conflict.loadConfirm }).click();
  await expect($.colour("accent")).toHaveValue("#22aa66");
  await expect(banner).toHaveCount(0);
  await expect($.save).toHaveAttribute("aria-disabled", "true");
});

test("Delete of a theme a dashboard uses shows the informing dialog with only Close, and the theme is still there", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await openEditor(page, locale, seed.workspaceId, seed.themeId!);
  const $ = editor$(page, locale);

  await $.more.click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: t.list.deleteConfirm }).click();
  const told = page.getByRole("dialog", {
    name: fill(t.editor.inUseTitle, { name: seed.names.theme! }),
  });
  await expect(told).toContainText(seed.names.brand!);
  await expect(told.getByRole("button")).toHaveText([common(locale).close]);
  await told.getByRole("button").click();
  await expect(told).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}${editorPath(seed.workspaceId, seed.themeId!)}`,
  );
  expect(await readThemes(page, seed.workspaceId)).toHaveLength(1);
});

test("Delete of an unused theme asks and returns to Themes; Back never shows it again", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await makeTheme(page, workspaceId, "Unused");
  // From the list, as a person opens it.
  await openThemes(page, workspaceId);
  const $list = page$(page, locale);
  await $list.card($list.custom, "Unused").getByRole("link").click();
  await expect(page).toHaveURL(editorUrl(workspaceId));
  const $ = editor$(page, locale);
  await hydrated($.name);

  await $.more.click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(
    fill(t.list.deleteTitle, { name: "Unused" }),
  );
  await question.getByRole("button", { name: t.list.deleteConfirm }).click();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}`);
  expect(await readThemes(page, workspaceId)).toEqual([]);

  // The editor's entry was replaced: Back lands on the list it came from.
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}`);
  await expect($list.builtin).toBeVisible();
});

test("a changed colour, then Delete: Themes, and Back never shows the deleted theme", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await makeTheme(page, workspaceId, "Unused");
  await openThemes(page, workspaceId);
  const $list = page$(page, locale);
  await $list.card($list.custom, "Unused").getByRole("link").click();
  await expect(page).toHaveURL(editorUrl(workspaceId));
  const $ = editor$(page, locale);
  await hydrated($.name);

  // Unsaved work: the leave guard holds an entry of its own.
  await $.colour("accent").fill("#ff5a1f");
  await $.more.click();
  await page.getByRole("menuitem", { name: t.list.delete }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: t.list.deleteConfirm })
    .click();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(workspaceId)}`);
  expect(await readThemes(page, workspaceId)).toEqual([]);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.goBack();
  await expect(page).not.toHaveURL(editorUrl(workspaceId));
  await expect($list.builtin).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("below AA but saveable: Save says the warning, in the header and in the pinned bar", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await openEditor(page, locale, seed.workspaceId, seed.themeId!);
  const $ = editor$(page, locale);
  await $.colour("muted").fill("#6b7280");
  await $.colour("muted").press("Tab");
  // Both copies of Save carry it: the header's line scrolls away on a
  // phone, the pinned bar's Save stays.
  const warning = formatMessage(locale, t.editor.saveWarning, { count: 1 });
  const saves = page.getByRole("button", {
    name: t.editor.save,
    exact: true,
    includeHidden: true,
  });
  await expect(saves).toHaveCount(2);
  for (const save of await saves.all())
    await expect(save).toHaveAccessibleDescription(warning);
});

test("a changed colour, then Back: the leave question; Leave lands on Themes", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = common(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await openThemes(page, seed.workspaceId);
  const $list = page$(page, locale);
  await $list.card($list.custom, seed.names.theme!).getByRole("link").click();
  const $ = editor$(page, locale);
  await hydrated($.name);
  const questions = page.getByRole("alertdialog");

  await $.colour("accent").fill("#ff5a1f");
  await page.goBack();
  await expect(questions).toContainText(c.leaveUnsaved);
  await questions.getByRole("button", { name: c.stay }).click();
  await expect(page).toHaveURL(
    `${ORIGIN}${editorPath(seed.workspaceId, seed.themeId!)}`,
  );
  await expect($.colour("accent")).toHaveValue("#ff5a1f");

  await page.goBack();
  await questions.getByRole("button", { name: c.leave }).click();
  await expect(page).toHaveURL(`${ORIGIN}${themesPath(seed.workspaceId)}`);
  expect(
    (await readTheme(page, seed.workspaceId, seed.themeId!)).tokens.accent,
  ).not.toBe("#ff5a1f");
});

test("the divider moves by keyboard and the preview follows a colour as it is typed", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openEditor(page, locale, seed.workspaceId, seed.themeId!);
  const $ = editor$(page, locale);

  const start = Number(await $.divider.getAttribute("aria-valuenow"));
  await $.divider.focus();
  await page.keyboard.press("ArrowRight");
  await expect($.divider).toHaveAttribute("aria-valuenow", String(start + 2));

  const background = () =>
    $.preview.evaluate((node) => getComputedStyle(node).backgroundColor);
  const field = $.colour("background");
  await field.fill("");
  await field.pressSequentially("#306", { delay: 20 });
  // Half typed ("#306" is on its way to six digits, not #330066): the
  // preview keeps the last colour.
  expect(await background()).toBe("rgb(7, 9, 12)");
  await field.pressSequentially("09", { delay: 20 });
  expect(await background()).toBe("rgb(7, 9, 12)");
  await field.pressSequentially("0", { delay: 20 });
  await expect.poll(background).toBe("rgb(48, 96, 144)");
});

test("at 375 px the Edit and Preview tabs switch and nothing overflows", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = themes(locale);
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await openEditor(page, locale, seed.workspaceId, seed.themeId!);
  const $ = editor$(page, locale);

  const edit = page.getByRole("tab", { name: t.editor.edit, exact: true });
  const preview = page.getByRole("tab", {
    name: t.editor.preview,
    exact: true,
  });
  await expect(edit).toHaveAttribute("aria-selected", "true");
  await expect($.colour("accent")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await preview.click();
  await expect($.preview).toBeVisible();
  await expect($.colour("accent")).toBeHidden();
  await expect(
    page.getByRole("table", { name: t.editor.contrast }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await edit.click();
  await expect($.colour("accent")).toBeVisible();
});

test("a member without dashboards:update sees the theme read-only, without Save", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const seed = await seedBuildWorkspace(page, { locale, theme: true });
  await becomeViewer(seed.workspaceId);
  await openEditor(page, locale, seed.workspaceId, seed.themeId!);
  const $ = editor$(page, locale);

  await expect(page.getByText(viewerReason(locale)).first()).toBeVisible();
  await expect($.save).toHaveCount(0);
  await expect($.name).toHaveAttribute("readonly", "");
  await expect($.colour("accent")).toHaveAttribute("readonly", "");
});
