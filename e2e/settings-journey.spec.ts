import { expect, test, type Page } from "@playwright/test";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { apiErrorsDe } from "../apps/web/src/messages/api-errors/de.ts";
import { apiErrorsEn } from "../apps/web/src/messages/api-errors/en.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, projectLabels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { choose } from "./support/select.ts";
import { startWorkspace } from "./support/session.ts";
import { workspaceSwitcher } from "./support/switcher.ts";
import { becomeRole } from "./support/viewer.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The workspace's Settings (stage 4 of milestone 18, spec "Settings"):
// one form with one Save that sends one PATCH with only what changed, the
// leave guard, the read-only view for editors and viewers, the old
// anchors, and the danger card's place. Deleting is
// workspace-delete-journey. Its words are `settings.workspaceSettings`.

const text = (locale: Locale) =>
  (locale === "de" ? settingsDe : settingsEn)
    .workspaceSettings as typeof settingsEn.workspaceSettings;
const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;

/** A role as a name of its own (Team's words, which the header uses). */
const roleNames = (locale: Locale) =>
  projectLabels(locale).workspace.team.roleNames;
const exact = { exact: true } as const;
/** The languages as the Screens' language offers them (LOCALE_NAMES). */
const LANGUAGE = { en: "English", de: "Deutsch" } as const;
const settingsUrl = (workspaceId: string) =>
  `/workspaces/${workspaceId}/settings`;

/** Settings, loaded and hydrated (the Name field answers). */
async function openSettings(page: Page, locale: Locale, workspaceId: string) {
  await gotoReady(page, settingsUrl(workspaceId));
  const name = page.getByLabel(text(locale).general.name, exact);
  await hydrated(name);
  return name;
}

/**
 * The Save that can be used now: the header's, or the pinned bar's once
 * the header scrolled away (the other copy is inert).
 */
const save = (page: Page, locale: Locale) =>
  page
    .getByTestId("content")
    .getByRole("button", { name: text(locale).save, exact: true })
    .and(page.locator(":not([inert] *)"));

/** What the notices say, as a screen reader hears them. */
const notice = (page: Page) => page.getByTestId("notice-announcer-polite");

/** Counts the settings' PATCH requests from now on, with their bodies. */
function patches(page: Page, workspaceId: string) {
  const sent: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      new URL(request.url()).pathname === `/v1/workspaces/${workspaceId}`
    )
      sent.push(request.postDataJSON() as Record<string, unknown>);
  });
  return sent;
}

test("two changed fields are saved by one PATCH and the shell shows the new name", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sent = patches(page, workspaceId);
  const name = await openSettings(page, locale, workspaceId);

  // Clean: Save says why it does nothing.
  await expect(save(page, locale)).toHaveAttribute("aria-disabled", "true");
  await expect(save(page, locale)).toHaveAccessibleDescription(
    common(locale).nothingToSave,
  );

  await name.fill("Renamed " + locale);
  const other = locale === "de" ? "en" : "de";
  await choose(
    page.getByRole("combobox", { name: t.general.screenLanguage, ...exact }),
    LANGUAGE[other],
  );
  await save(page, locale).click();
  await expect(notice(page)).toContainText(t.saved);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toEqual({ name: "Renamed " + locale, screenLocale: other });
  // The shell's switcher and the header follow; Save is clean again.
  await expect(workspaceSwitcher(page)).toContainText("Renamed " + locale);
  await expect(
    page.getByText(
      fill(common(locale).headerLine, {
        subject: "Renamed " + locale,
        role: roleNames(locale).owner,
      }),
    ),
  ).toBeVisible();
  await expect(save(page, locale)).toHaveAttribute("aria-disabled", "true");
  // Stored: a reload shows it.
  await page.reload();
  await expect(page.getByLabel(t.general.name, exact)).toHaveValue(
    "Renamed " + locale,
  );
  expect(sent).toHaveLength(1);
});

test("Enter in the Name field saves, and an empty name is that field's error", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sent = patches(page, workspaceId);
  const name = await openSettings(page, locale, workspaceId);
  await name.fill("   ");
  await name.press("Enter");
  await expect(page.getByText(t.general.nameEmpty, exact)).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  expect(sent).toHaveLength(0);
  await name.fill("Entered");
  await name.press("Enter");
  await expect(notice(page)).toContainText(t.saved);
  expect(sent).toEqual([{ name: "Entered" }]);
});

test("a dirty form, then a menu link: the leave question; Stay keeps the input", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = common(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const name = await openSettings(page, locale, workspaceId);
  await name.fill("Unsaved");
  await page.getByTestId("nav-team").click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(c.leaveUnsaved);
  await question.getByRole("button", { name: c.stay, ...exact }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}${settingsUrl(workspaceId)}`);
  await expect(name).toHaveValue("Unsaved");
  // Leave goes, and nothing was saved.
  await page.getByTestId("nav-team").click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: c.leave, ...exact })
    .click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  const stored = (await (
    await page.request.get(`/v1/workspaces/${workspaceId}`)
  ).json()) as { workspace: { name: string } };
  expect(stored.workspace.name).toBe("Journey " + locale);
});

test("Back from a dirty form asks", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const c = common(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}`);
  const name = await openSettings(page, locale, workspaceId);
  await name.fill("Unsaved");
  await page.goBack();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText(c.leaveUnsaved);
  await question.getByRole("button", { name: c.stay, ...exact }).click();
  await expect(page).toHaveURL(`${ORIGIN}${settingsUrl(workspaceId)}`);
  await expect(name).toHaveValue("Unsaved");
  await page.goBack();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: c.leave, ...exact })
    .click();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}`);
});

for (const role of ["editor", "viewer"] as const)
  test(`a ${role}'s read-only view`, async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    await becomeRole(workspaceId, role);
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") sent.push(request.url());
    });
    await gotoReady(page, settingsUrl(workspaceId));
    const content = page.getByTestId("content");
    await expect(
      content.getByRole("heading", { level: 1, name: t.title }),
    ).toBeVisible();
    await expect(content.getByText(t.readOnly, exact)).toBeVisible();
    // The values as text: the name, the stored zone, the defaults.
    await expect(
      content.getByText(
        fill(common(locale).headerLine, {
          subject: "Journey " + locale,
          role: roleNames(locale)[role],
        }),
      ),
    ).toBeVisible();
    const values = content.locator("dd");
    for (const value of ["Journey " + locale, "UTC", t.currency.perCurrency])
      await expect(values.filter({ hasText: value }).first()).toBeVisible();
    // No control, no Save, no danger zone: nothing that sends.
    await expect(content.getByRole("textbox")).toHaveCount(0);
    await expect(content.getByRole("combobox")).toHaveCount(0);
    await expect(content.getByRole("button")).toHaveCount(0);
    await expect(page.locator("#delete-workspace")).toHaveCount(0);
    expect(sent.filter((url) => url.includes("/v1/"))).toEqual([]);
  });

test("settings#projects lands on Projects, settings#members on Team, settings#delete-workspace focuses the danger card's heading", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const settings = settingsUrl(workspaceId);
  await page.goto(`${settings}#projects`);
  await expect(page).toHaveURL(`${ORIGIN}${settings}/projects`);
  await page.goto(`${settings}#members`);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  // Replaced, not pushed: Back does not return to the old anchor.
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}${settings}/projects`);
  await page.goto(`${settings}#delete-workspace`);
  await expect(
    page.getByRole("heading", { name: t.deletion.title, ...exact }),
  ).toBeFocused();
});

test('the time zone is found by typing "Berl"', async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sent = patches(page, workspaceId);
  await openSettings(page, locale, workspaceId);
  const zone = page.getByRole("combobox", {
    name: t.general.timeZone,
    ...exact,
  });
  // The stored zone (UTC, which Chromium does not list) is kept.
  await expect(zone).toContainText("UTC");
  await zone.click();
  const search = page.getByRole("combobox", {
    name: t.general.timeZoneSearch,
    ...exact,
  });
  await expect(search).toBeFocused();
  await search.pressSequentially("Berl");
  const popup = page.locator('[data-slot="combobox-content"]:visible');
  const options = popup.getByRole("option");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText("Europe/Berlin");
  await expect(options.first()).toContainText(/UTC\+[12]/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(zone).toContainText("Europe/Berlin");
  await save(page, locale).click();
  await expect(notice(page)).toContainText(t.saved);
  expect(sent).toEqual([{ timeZone: "Europe/Berlin" }]);
});

test("a failed save is told at the top with the focus, and the typed values stay", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const name = await openSettings(page, locale, workspaceId);
  // The role was taken away meanwhile: the server says 403.
  await becomeRole(workspaceId, "viewer");
  await name.fill("Not mine");
  await save(page, locale).click();
  const failure = page.getByTestId("form-failure");
  const forbidden = (locale === "de" ? apiErrorsDe : apiErrorsEn).apiErrors
    .forbidden;
  await expect(failure).toContainText(forbidden);
  await expect(failure).toBeFocused();
  await expect(name).toHaveValue("Not mine");
  await expect(save(page, locale)).not.toHaveAttribute("aria-disabled", "true");
  // A reload shows what is true now: the read-only view.
  await page.reload();
  await expect(page.getByText(t.readOnly, exact)).toBeVisible();
});

// The states without a baseline (plan "Global Constraints"): the
// read-only view, a failed save and the delete question with its name
// typed, each checked by axe in the light and the dark theme, and at
// 320 px.
test("axe: the read-only view, a failed save and the delete question, light and dark", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const content = '[data-testid="content"]';
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const useTheme = async (theme: "light" | "dark") => {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  const narrow = async () => {
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });
  };

  const { workspaceId } = await startWorkspace(page, locale);
  // A second workspace: the first one may be deleted.
  const second = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Second " + locale },
  });
  expect(second.status()).toBe(200);

  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    // A failed save at the top (the server says 403).
    await page.route(`**/v1/workspaces/${workspaceId}`, (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 403, json: { error: "forbidden" } })
        : route.fallback(),
    );
    const name = await openSettings(page, locale, workspaceId);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await name.fill("Refused");
    await save(page, locale).click();
    await expect(page.getByTestId("form-failure")).toBeFocused();
    await expectNoA11yViolations(page, [], [content]);
    await narrow();
    await page.unrouteAll();

    // The delete question, its name typed.
    await name.fill("Journey " + locale);
    const open = page
      .locator("#delete-workspace")
      .getByRole("button", { name: t.deletion.button, ...exact });
    await open.click();
    const question = page.getByRole("alertdialog");
    await expect(question).toBeVisible();
    await question
      .getByLabel(
        fill(t.deletion.typeLabel, { workspace: "Journey " + locale }),
      )
      .fill("Journey " + locale);
    await expect(
      question.getByRole("button", { name: t.deletion.confirm, ...exact }),
    ).toBeEnabled();
    await expectNoA11yViolations(page, [], ['[role="alertdialog"]']);
    await narrow();
    await question
      .getByRole("button", { name: common(locale).cancel, ...exact })
      .click();
    await expect(question).toHaveCount(0);
  }

  // The read-only view.
  await becomeRole(workspaceId, "viewer");
  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    await gotoReady(page, settingsUrl(workspaceId));
    await expect(page.getByText(t.readOnly, exact)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expectNoA11yViolations(page, [], [content]);
    await narrow();
  }
});
