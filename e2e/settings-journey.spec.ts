import { expect, test, type Page } from "@playwright/test";

import { settingsDe } from "../apps/web/src/messages/settings/de.ts";
import { settingsEn } from "../apps/web/src/messages/settings/en.ts";
import {
  createAccount,
  newAccount,
  signInThroughPage,
} from "./support/entry.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { becomeRole } from "./support/viewer.ts";

// The workspace's Settings (stage 4 of milestone 18, spec "Testing",
// "Settings"). Today's page saves each field with its own form and has no
// read-only view, so each case is written now as `test.fixme` with the
// task that turns it on in its title (Task 23); Task 24 fails on any
// left. The words the rebuilt page says come from the spec's "Settings"
// section until Task 23 names their catalog keys (SPEC below).

const text = (locale: Locale) =>
  (locale === "de" ? settingsDe : settingsEn).workspaceSettings;

/** The spec's words for the rebuilt Settings page, until Task 23 catalogs them. */
const SPEC = {
  name: "Name",
  save: "Save changes",
  readOnly: "Owners and admins change these settings.",
};

const WORKSPACE = "Settings journey";

async function owner(page: Page, locale: Locale) {
  const account = newAccount(locale);
  const { workspaceId } = await createAccount(page, locale, account, {
    workspace: WORKSPACE,
  });
  await signInThroughPage(page, locale, account);
  return { account, workspaceId: workspaceId! };
}

test.fixme("(Task 23) one request for two changed fields", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await owner(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/settings`);
  const patches: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PATCH" &&
      request.url().endsWith(`/v1/workspaces/${workspaceId}`)
    )
      patches.push(request.postDataJSON() as Record<string, unknown>);
  });
  await page.getByLabel(SPEC.name, { exact: true }).fill("Renamed");
  await page
    .getByLabel(t.screenLanguage.label, { exact: true })
    .selectOption({ value: locale === "de" ? "en" : "de" });
  await page.getByRole("button", { name: SPEC.save }).click();
  await expect.poll(() => patches.length).toBe(1);
  expect(Object.keys(patches[0]!).sort()).toEqual(["name", "screenLocale"]);
  // The shell's workspace name follows.
  await expect(page.getByTestId("workspace-switcher")).toContainText("Renamed");
});

test.fixme("(Task 23) the leave guard", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await owner(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/settings`);
  const name = page.getByLabel(SPEC.name, { exact: true });
  await name.fill("Unsaved");
  // Leaving by a link asks; staying keeps the input.
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/settings`);
  await expect(name).toHaveValue("Unsaved");
});

test.fixme("(Task 23) a viewer's read-only view", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await owner(page, locale);
  await becomeRole(workspaceId, "viewer");
  await gotoReady(page, `/workspaces/${workspaceId}/settings`);
  // The values as text, no control, and who may change them.
  await expect(page.getByText(WORKSPACE).first()).toBeVisible();
  await expect(page.getByText(SPEC.readOnly)).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: SPEC.save })).toHaveCount(0);
});

test.fixme("(Task 23) the old anchors", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = text(locale);
  const { workspaceId } = await owner(page, locale);
  const settings = `/workspaces/${workspaceId}/settings`;
  await page.goto(`${settings}#projects`);
  await expect(page).toHaveURL(`${ORIGIN}${settings}/projects`);
  await page.goto(`${settings}#members`);
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/team`);
  await page.goto(`${settings}#delete-workspace`);
  await expect(
    page.getByRole("heading", { name: t.deletion.title }),
  ).toBeFocused();
});
