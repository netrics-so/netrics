import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { becomeViewer } from "./support/viewer.ts";

/*
 * The Studio's route and its page states (web UI redesign, stage 5,
 * Task 7): an unknown dashboard answers 404 with the Studio's own
 * not-found page inside the shell (the Studio's half of #1390), the same
 * page for a dashboard of another workspace (no existence leak); TV
 * mode's unknown dashboard keeps its one bare line (TV's half of #1390
 * stays open, so its status is not asserted); a viewer is sent to the
 * dashboard page; the title is "Studio". The error state cannot be forced
 * from here (a server read fails inside the document's own response):
 * studio/error.test.tsx renders it.
 */

function states(locale: Locale) {
  return (locale === "de" ? studioDe : studioEn).studio
    .states as (typeof studioEn)["studio"]["states"];
}

/** A new dashboard in `workspaceId`, through the API. */
async function createDashboard(
  page: Page,
  workspaceId: string,
  name: string,
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name } },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

const studioPath = (workspaceId: string, dashboardId: string) =>
  `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`;

test('an unknown dashboard in the Studio answers 404 and shows "This dashboard does not exist" with "Back to dashboards"', async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = states(locale);
  // A dashboard of another workspace, made by another account.
  const other = await browser.newContext({ baseURL: ORIGIN });
  let theirs: string;
  try {
    const otherPage = await other.newPage();
    const { workspaceId } = await startWorkspace(otherPage, locale);
    theirs = await createDashboard(otherPage, workspaceId, "Their wall");
  } finally {
    await other.close();
  }
  const { workspaceId } = await startWorkspace(page, locale);

  /** The answer for a Studio address: its status and the content's words. */
  const answer = async (dashboardId: string) => {
    const response = await page.goto(studioPath(workspaceId, dashboardId));
    expect(response?.status(), dashboardId).toBe(404);
    const content = page.getByTestId("content");
    await expect(
      content.getByRole("heading", {
        level: 1,
        name: t.notFoundTitle,
        exact: true,
      }),
    ).toBeVisible();
    await expect(content.getByText(t.notFoundDescription)).toBeVisible();
    const back = content.getByRole("link", {
      name: t.backToDashboards,
      exact: true,
    });
    await expect(back).toHaveAttribute(
      "href",
      `/workspaces/${workspaceId}/dashboards`,
    );
    return content.innerText();
  };

  const unknown = await answer(randomUUID());
  // Another workspace's dashboard reads exactly as an unknown id.
  const foreign = await answer(theirs);
  expect(foreign).toEqual(unknown);
  await expect(page.getByText("Their wall")).toHaveCount(0);
});

test("a viewer opening an unknown dashboard's Studio address gets the same 404 page as an owner; so does an id that is not one", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = states(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const unknown = randomUUID();
  /** Status and the content's words at a Studio address. */
  const answer = async (dashboardId: string) => {
    const response = await page.goto(studioPath(workspaceId, dashboardId));
    expect(response?.status(), dashboardId).toBe(404);
    const content = page.getByTestId("content");
    await expect(
      content.getByRole("heading", {
        level: 1,
        name: t.notFoundTitle,
        exact: true,
      }),
    ).toBeVisible();
    return content.innerText();
  };
  const asOwner = await answer(unknown);
  // Typed by hand: not even a dashboard id. Unknown, not a failure.
  expect(await answer("not-a-dashboard")).toEqual(asOwner);
  await becomeViewer(workspaceId);
  expect(await answer(unknown)).toEqual(asOwner);
});

test("TV mode's unknown dashboard still shows its one line", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await page.goto(`/workspaces/${workspaceId}/dashboards/${randomUUID()}/tv`);
  await expect(page.getByTestId("surface-not-found")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "404", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: states(locale).notFoundTitle }),
  ).toHaveCount(0);
});

test("a viewer is sent to the dashboard page", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createDashboard(page, workspaceId, "Viewed");
  await becomeViewer(workspaceId);
  const response = await page.goto(studioPath(workspaceId, dashboardId));
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards/${dashboardId}`,
  );
  expect(response?.status()).toBe(200);
  await expect(page.getByTestId("studio-bar")).toHaveCount(0);
});

test('the page title is "Studio" in English and German', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await createDashboard(page, workspaceId, "Titled");
  await page.goto(studioPath(workspaceId, dashboardId));
  await expect(page.getByTestId("studio-bar")).toBeVisible();
  await expect(page).toHaveTitle(
    (locale === "de" ? studioDe : studioEn).studio.editor.pageTitle,
  );
});
