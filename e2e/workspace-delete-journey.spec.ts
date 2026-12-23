import { expect, test, type Page } from "@playwright/test";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { newWorkspaceText } from "./support/entry.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, projectLabels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import {
  openWorkspaceSwitcher,
  workspaceSwitcher,
} from "./support/switcher.ts";

/**
 * Deleting a workspace (#839, spec "Settings"), from the danger card of
 * Settings: the app's own question names the workspace and what goes,
 * starts in the field where its name is typed, and keeps its Delete
 * disabled until exactly that name is typed (case counts; spaces around
 * it do not, as on the server). Enter in the field does nothing before,
 * Escape cancels and gives the focus back, the focus never leaves the
 * question, and a double press sends one request. Deleting is a full load
 * of `/`, which opens the workspace that is left; Back does not bring the
 * deleted one back. A person's only workspace cannot be deleted (#855):
 * the card's button is disabled with the reason, and "New workspace"
 * opens the shell's flyout.
 */

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common as typeof commonEn.common;
const exact = { exact: true } as const;

/** Settings of `workspaceId`, hydrated. */
async function openSettings(page: Page, locale: Locale, workspaceId: string) {
  const t = projectLabels(locale).settings;
  await gotoReady(page, `/workspaces/${workspaceId}/settings`);
  await hydrated(page.getByLabel(t.general.name, exact));
}

/** The danger card's button (also while the question hides the page). */
const deleteButton = (page: Page, locale: Locale) =>
  page.locator("#delete-workspace").getByRole("button", {
    name: projectLabels(locale).settings.deletion.button,
    ...exact,
    includeHidden: true,
  });

test("the question's button stays disabled until the name is typed; a wrong name keeps it disabled; deleting loads / in full", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).settings.deletion;
  const name = "Journey " + locale;
  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });

  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Second " + locale },
  });
  expect(created.status()).toBe(200);
  const otherId = ((await created.json()) as { workspace: { id: string } })
    .workspace.id;
  const stored = async () =>
    (await page.request.get(`/v1/workspaces/${workspaceId}`)).status();

  // Another tab of the same person, open on the workspace's Settings.
  const stale = await page.context().newPage();
  await openSettings(stale, locale, workspaceId);

  await gotoReady(page, `/workspaces/${otherId}`);
  await openSettings(page, locale, workspaceId);
  const open = deleteButton(page, locale);
  const question = page.getByRole("alertdialog", {
    name: fill(t.confirmTitle, { workspace: name }),
  });
  const field = question.getByLabel(
    fill(t.typeLabel, { workspace: name }),
    exact,
  );
  const confirm = question.getByRole("button", { name: t.confirm, ...exact });
  const cancel = question.getByRole("button", {
    name: common(locale).cancel,
    ...exact,
  });

  // 1. The question names the workspace and what goes, opens in the name
  // field, and Delete is disabled.
  await open.click();
  await expect(question).toBeVisible();
  await expect(question).toContainText(t.confirmText);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await expect(confirm).toBeDisabled();

  // 2. Not the name (part of it, another case, more): still disabled, and
  // Enter in the field does nothing.
  for (const wrong of ["Journey", name.toUpperCase(), `${name}!`]) {
    await field.fill(wrong);
    await expect(confirm).toBeDisabled();
    await page.keyboard.press("Enter");
    await expect(question).toBeVisible();
  }
  expect(await stored()).toBe(200);

  // 3. Tab never leaves the question. (A modal dialog makes the page
  // behind it inert: after its last control the focus goes to the
  // browser's own controls, then back into it.)
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press("Tab");
    await expect
      .poll(() =>
        question.evaluate((dialog) => {
          const active = document.activeElement;
          return dialog.contains(active) || active === document.body;
        }),
      )
      .toBe(true);
  }

  // 4. Escape cancels; the focus is back on the card's button, nothing
  // was deleted.
  await page.keyboard.press("Escape");
  await expect(question).toHaveCount(0);
  await expect(open).toBeFocused();
  // 5. Cancel does the same, and what was typed is not kept.
  await open.click();
  await expect(field).toHaveValue("");
  await field.fill(name);
  await expect(confirm).toBeEnabled();
  await cancel.click();
  await expect(question).toHaveCount(0);
  expect(await stored()).toBe(200);

  // 6. The name, typed with spaces around it: Delete is enabled. A double
  // press sends one request, then `/` loads in full and opens the
  // workspace that is left.
  const deletes: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith(`/v1/workspaces/${workspaceId}/delete`)
    )
      deletes.push(request.postData() ?? "");
  });
  const home = page.waitForRequest(
    (request) =>
      request.isNavigationRequest() &&
      new URL(request.url()).pathname === "/" &&
      request.frame() === page.mainFrame(),
  );
  await open.click();
  await field.pressSequentially(` ${name} `);
  await expect(confirm).toBeEnabled();
  await confirm.dblclick();
  await home;
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${otherId}`);
  expect(deletes).toEqual([JSON.stringify({ name })]);
  expect(await stored()).toBe(404);

  // 7. The switcher lists only the workspace that is left.
  await expect(workspaceSwitcher(page)).toContainText("Second " + locale);
  const popover = await openWorkspaceSwitcher(page);
  await expect(popover).not.toContainText(name);
  await page.keyboard.press("Escape");

  // 8. Back does not return into the deleted workspace: its Settings
  // answer as an unknown page (404), with nothing of it.
  const back = await page.goBack();
  expect(back?.status()).toBe(404);
  // The app's not-found page in the site frame (Task 19), not Next's bare
  // default.
  await expect(page.getByTestId("site-frame")).toBeVisible();
  await expect(
    page.getByTestId("not-found").getByRole("heading", { level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByLabel(projectLabels(locale).settings.general.name),
  ).toHaveCount(0);

  // 9. The other tab, still showing the deleted workspace's Settings: a
  // save is refused at the top, and nothing is written.
  const staleName = stale.getByLabel(
    projectLabels(locale).settings.general.name,
    exact,
  );
  await staleName.fill("Too late");
  await stale
    .getByTestId("content")
    .getByRole("button", {
      name: projectLabels(locale).settings.save,
      ...exact,
    })
    .and(stale.locator(":not([inert] *)"))
    .click();
  await expect(stale.getByTestId("form-failure")).toBeVisible();
  await expect(stale.getByTestId("form-failure")).toBeFocused();
  await stale.close();
  expect(native).toEqual([]);
});

test("the only workspace cannot be deleted and offers New workspace", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).settings.deletion;
  const form = newWorkspaceText(locale);
  const name = "Journey " + locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await openSettings(page, locale, workspaceId);

  // The button stays, disabled, and says why (also to the keyboard).
  const open = deleteButton(page, locale);
  await expect(open).toHaveAttribute("aria-disabled", "true");
  await expect(open).toHaveAccessibleDescription(t.onlyWorkspace);
  await open.click({ force: true });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // The server refuses too, and nothing is deleted.
  const refused = await page.request.post(
    `/v1/workspaces/${workspaceId}/delete`,
    { headers: { origin: ORIGIN }, data: { name } },
  );
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toEqual({ error: "workspace_last" });

  // New workspace opens the shell's flyout, in place.
  await page
    .locator("#delete-workspace")
    .getByRole("button", { name: t.newWorkspace, ...exact })
    .click();
  const flyout = page.getByTestId("new-workspace-flyout");
  await expect(flyout).toBeVisible();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/settings`);
  const field = flyout.getByLabel(form.name, exact);
  await expect(field).toBeFocused();
  await field.fill("Second " + locale);
  await flyout.getByRole("checkbox", { name: form.demo }).uncheck();
  await flyout.getByRole("button", { name: form.create, ...exact }).click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  expect(page.url()).not.toContain(workspaceId);

  // Now there is another one: the first can be deleted.
  await openSettings(page, locale, workspaceId);
  await expect(deleteButton(page, locale)).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await deleteButton(page, locale).click();
  await expect(
    page.getByRole("alertdialog", {
      name: fill(t.confirmTitle, { workspace: name }),
    }),
  ).toBeVisible();
});

test("with unsaved changes, a delete asks nothing more, and the next page says once which workspace went", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).settings;
  const name = "Journey " + locale;
  const native: string[] = [];
  page.on("dialog", (dialog) => {
    native.push(`${dialog.type()}: ${dialog.message()}`);
    void dialog.dismiss();
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post("/v1/workspaces", {
    headers: { origin: ORIGIN },
    data: { name: "Second " + locale },
  });
  expect(created.status()).toBe(200);
  const otherId = ((await created.json()) as { workspace: { id: string } })
    .workspace.id;

  await openSettings(page, locale, workspaceId);
  const entries = await page.evaluate(() => window.history.length);
  // Unsaved: the leave guard holds a change of the name (and its history
  // entry).
  await page.getByLabel(t.general.name, exact).fill("Not saved");
  await deleteButton(page, locale).click();
  const question = page.getByRole("alertdialog", {
    name: fill(t.deletion.confirmTitle, { workspace: name }),
  });
  await question
    .getByLabel(fill(t.deletion.typeLabel, { workspace: name }), exact)
    .fill(name);
  await question
    .getByRole("button", { name: t.deletion.confirm, ...exact })
    .click();

  // No question on the way out (neither the app's nor the browser's).
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${otherId}`);
  expect(native).toEqual([]);
  // No leftover entry of the guard: the load of / is the one entry
  // added, and one Back leads to the Settings page it left.
  expect(await page.evaluate(() => window.history.length)).toBe(entries + 1);
  const said = fill(t.deletion.deleted, { workspace: name });
  const announcer = page.getByTestId("notice-announcer-polite");
  await expect(announcer).toContainText(said);
  expect(
    await (await page.request.get(`/v1/workspaces/${workspaceId}`)).status(),
  ).toBe(404);

  // Said once: a reload does not say it again.
  await page.reload();
  await hydrated(page.getByTestId("content").locator("h1").first());
  await expect(page.getByTestId("workspace-switcher")).toBeVisible();
  await expect(announcer).not.toContainText(said);
  expect(
    await page.evaluate(() =>
      window.sessionStorage.getItem("netrics.deletedWorkspace"),
    ),
  ).toBeNull();
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}/workspaces/${workspaceId}/settings`);
});
