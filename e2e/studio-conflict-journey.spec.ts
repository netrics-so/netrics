import { expect, test, type Browser, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  openInspectorTab,
  openStudio,
  saveButton,
  stateText,
  studioBar,
  studioRail,
  dashboardNameField,
} from "./support/studio.ts";

/**
 * Two editors on one dashboard (web UI redesign, stage 5, Task 1: the
 * safety net before the Studio's chrome is rebuilt). The first saves; the
 * second's Save is refused with the conflict banner, which offers the
 * saved version or a copy of the second's draft.
 */

function catalogs(locale: Locale) {
  const de = locale === "de";
  return {
    studio: (de ? studioDe : studioEn).studio as typeof studioEn.studio,
    common: (de ? commonDe : commonEn).common as typeof commonEn.common,
  };
}

/** The dashboard's name field, on the inspector's Dashboard tab. */
function nameField(page: Page, locale: Locale) {
  return dashboardNameField(page, locale);
}

/** A Save that is answered, and its status. */
async function saveFrom(page: Page, locale: Locale, dashboardId: string) {
  const answered = page.waitForResponse(
    (response) =>
      response.url().includes(`/dashboards/${dashboardId}`) &&
      response.request().method() === "PUT",
  );
  await saveButton(page, locale).click();
  return (await answered).status();
}

/**
 * Two signed-in Studios on a new dashboard of one slide: the first in
 * `page`, the second in a context of its own with the same session.
 */
async function twoStudios(page: Page, browser: Browser, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Shared board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  const context = await browser.newContext({
    storageState: await page.context().storageState(),
    locale: locale === "de" ? "de-DE" : "en-US",
    baseURL: ORIGIN,
  });
  const second = await context.newPage();
  await openStudio(page, workspaceId, dashboardId);
  await openStudio(second, workspaceId, dashboardId);
  // The dashboard's name is on the inspector's Dashboard tab.
  await openInspectorTab(page, locale, "dashboard");
  await openInspectorTab(second, locale, "dashboard");
  return { workspaceId, dashboardId, second, context };
}

test("two contexts open the Studio; the first saves; the second's Save shows the conflict; \"Save mine as a copy\" opens the copy's Studio with the second's draft", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  const { workspaceId, dashboardId, second, context } = await twoStudios(
    page,
    browser,
    locale,
  );
  try {
    // The first renames the dashboard and saves.
    await nameField(page, locale).fill("Their board");
    expect(await saveFrom(page, locale, dashboardId)).toBe(200);
    await expect(stateText(page, locale, "saved")).toBeVisible();

    // The second, on the version it opened, adds a slide and renames.
    await studioRail(second)
      .getByRole("button", { name: studio.rail.add, exact: true })
      .click();
    await nameField(second, locale).fill("Mine");
    const conflict = second.getByRole("alert").filter({
      hasText: studio.editor.conflict,
    });
    await expect(conflict).toHaveCount(0);
    expect(await saveFrom(second, locale, dashboardId)).toBe(409);
    await expect(conflict).toBeVisible();
    await expect(stateText(second, locale, "unsaved")).toBeVisible();

    // Mine as a copy: the copy's Studio opens with the second's draft.
    const copied = second.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/v1/workspaces/${workspaceId}/dashboards` &&
        response.request().method() === "POST",
    );
    await conflict
      .getByRole("button", { name: studio.editor.saveCopy, exact: true })
      .click();
    const copy = (
      (await (await copied).json()) as { dashboard: { id: string } }
    ).dashboard;
    await expect(second).toHaveURL(
      `${ORIGIN}/workspaces/${workspaceId}/dashboards/${copy.id}/studio`,
    );
    const copyName = fill(studio.document.copyOf, { name: "Mine" });
    await expect(
      studioBar(second).getByRole("heading", { level: 1 }),
    ).toHaveText(copyName);
    const stored = async (id: string) =>
      (
        (await (
          await page.request.get(
            `/v1/workspaces/${workspaceId}/dashboards/${id}`,
          )
        ).json()) as { dashboard: { name: string; slides: unknown[] } }
      ).dashboard;
    expect(await stored(copy.id)).toMatchObject({ name: copyName });
    expect((await stored(copy.id)).slides).toHaveLength(2);
    // The first's version stays as it was saved.
    expect(await stored(dashboardId)).toMatchObject({ name: "Their board" });
    expect((await stored(dashboardId)).slides).toHaveLength(1);
  } finally {
    await context.close();
  }
});

test('"Load theirs" over unsaved changes asks; Cancel keeps the draft; confirming shows the first\'s version', async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio, common } = catalogs(locale);
  const { dashboardId, second, context } = await twoStudios(
    page,
    browser,
    locale,
  );
  try {
    await nameField(page, locale).fill("Their board");
    expect(await saveFrom(page, locale, dashboardId)).toBe(200);

    await studioRail(second)
      .getByRole("button", { name: studio.rail.add, exact: true })
      .click();
    await nameField(second, locale).fill("Mine");
    expect(await saveFrom(second, locale, dashboardId)).toBe(409);
    const conflict = second.getByRole("alert").filter({
      hasText: studio.editor.conflict,
    });
    await expect(conflict).toBeVisible();
    const heading = studioBar(second).getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Mine");
    const slides = studioRail(second).getByRole("button", {
      name: /^\d+ \S+ \d+: /,
    });
    await expect(slides).toHaveCount(2);

    // Load theirs asks first; Cancel keeps the draft and the banner.
    const loadTheirs = conflict.getByRole("button", {
      name: studio.editor.loadTheirs,
      exact: true,
    });
    const question = second.getByRole("alertdialog", {
      name: studio.editor.loadTheirsConfirm,
    });
    await expect(question).toHaveCount(0);
    await loadTheirs.click();
    await expect(question).toBeVisible();
    await question
      .getByRole("button", { name: common.cancel, exact: true })
      .click();
    await expect(question).toHaveCount(0);
    await expect(heading).toHaveText("Mine");
    await expect(slides).toHaveCount(2);
    await expect(stateText(second, locale, "unsaved")).toBeVisible();
    await expect(conflict).toBeVisible();

    // Confirmed: the first's version, saved, and no banner.
    await loadTheirs.click();
    await question
      .getByRole("button", { name: studio.editor.loadTheirs, exact: true })
      .click();
    await expect(heading).toHaveText("Their board");
    await expect(slides).toHaveCount(1);
    await expect(stateText(second, locale, "saved")).toBeVisible();
    await expect(conflict).toHaveCount(0);
    // The banner went with the pressed button: the focus is on the
    // heading, not on the page (final review of stage 5, A-I4).
    await expect(heading).toBeFocused();
    await expect(nameField(second, locale)).toHaveValue("Their board");
  } finally {
    await context.close();
  }
});
