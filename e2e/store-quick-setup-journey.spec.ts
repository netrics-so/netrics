import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { pairScreen } from "./support/pairing.ts";
import { startWorkspace } from "./support/session.ts";
import {
  installWithUpdate,
  OLD_MEASURE_NAME,
  publishedMeasureName,
  seedApps,
} from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

/** The dated name a dashboard is archived under (#783), either language. */
const ARCHIVED = (name: string) =>
  new RegExp(`^${name} \\((?:archived|archiviert) \\d{4}-\\d{2}-\\d{2}\\)$`);

/**
 * From "link my apps" to the screens in about three clicks (#783), in
 * English and German: the install page suggests the apps of the same name
 * in both stores, ticked, and one click links them; the update that
 * follows asks about the old app slides once each, with their widgets,
 * and "Remove all suggested" decides them; applying makes the updated
 * copy at once (nothing to publish), and one swap puts it on the screen.
 * The copy keeps the dashboard's name; the original is archived under a
 * dated one.
 */
test("links the same app across stores and updates the screens in a few clicks", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { storeTemplate: s, storeUpdate: u } = catalog(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const { connections } = await seedApps(workspaceId, [
    { connector: "apple", id: "1001", name: "Focus" },
    { connector: "play", id: "com.focus", name: "Focus" },
    { connector: "apple", id: "1002", name: "Notes" },
  ]);
  const requestId = randomUUID();
  const installed = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboard-templates/stores`,
    {
      headers: { origin: ORIGIN },
      data: {
        requestId,
        name: "App portfolio",
        connections: [connections.apple, connections.play],
        groups: [],
      },
      timeout: 90_000,
    },
  );
  expect(installed.status(), await installed.text()).toBe(200);
  const { dashboardId } = (await installed.json()) as { dashboardId: string };
  const served = await pairScreen(page, workspaceId, {
    name: "Lobby",
    dashboardId,
  });

  // 1. The install page suggests Focus in both stores, ticked: one click.
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/stores?install=${requestId}`,
  );
  const links = page.locator("section.store-product-links");
  const suggestion = links.getByRole("checkbox", {
    name: fill(s.suggestion, { name: "Focus" }),
  });
  await expect(suggestion).toBeChecked();
  await expect(links.getByText("Notes")).toHaveCount(0);
  // While the link saves (held here), the app identity beside it cannot
  // be edited: it starts again from the linked products afterwards.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const linksRoute = `**/installs/${requestId}/links`;
  await page.route(linksRoute, async (route) => {
    await held;
    await route.continue();
  });
  const identity = page.locator("section.store-product-identity");
  await expect(identity.locator("select").first()).toBeEnabled();
  await links
    .getByRole("button", {
      name: s.linkConfirm
        .replace(/^.*one \{([^}]*)\}.*$/, "$1")
        .replace("#", "1"),
    })
    .click();
  await expect(links.getByRole("button", { name: s.linking })).toBeVisible();
  for (const select of await identity.locator("select").all())
    await expect(select).toBeDisabled();
  release();
  await expect(links.getByRole("status")).toContainText(s.linked);
  await page.unroute(linksRoute);
  await expect(identity.locator("select").first()).toBeEnabled();
  await expect(
    links.getByRole("button", {
      name: fill(s.unlinkNamed, { name: "Focus" }),
    }),
  ).toBeVisible();

  // 2. The update for the linked apps: the old app slides go, each one
  // decided with its widgets; "Remove all suggested" decides them all.
  await links.getByRole("link", { name: s.linkedReview }).click();
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
  const apply = page.getByRole("button", { name: u.apply });
  await expect(apply).toBeDisabled();
  await page.getByRole("button", { name: u.bulk.removeAll }).click();
  for (const radio of await page
    .getByRole("radio", { name: u.remove, exact: true })
    .all())
    await expect(radio).toBeChecked();
  await expect(apply).toBeEnabled();
  await apply.click();

  // 3. Nothing to publish: the copy is made at once, named like the
  // original; one swap puts it on the screen.
  await expect(
    page.getByRole("status").filter({ hasText: u.done.copy }),
  ).toBeVisible();
  await expect(page.getByText(u.progress.noDrafts)).toBeVisible();
  // The screen shows the original: "Switch 1 screen", and the
  // question's confirm button says the same.
  const switchOne = /one \{([^}]*)\}/
    .exec(u.progress.switchScreens)![1]!
    .replace("#", "1");
  await page.getByRole("button", { name: switchOne, exact: true }).click();
  const question = page.getByRole("dialog");
  await question.getByRole("button", { name: switchOne, exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: u.done.swap }),
  ).toBeVisible();
  const copyId = await served();
  expect(copyId).not.toBe(dashboardId);

  const list = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboards?archived=include`,
  );
  const { dashboards } = (await list.json()) as {
    dashboards: { id: string; name: string }[];
  };
  const nameOf = (id: string | null) =>
    dashboards.find((dashboard) => dashboard.id === id)?.name;
  expect(nameOf(copyId)).toBe("App portfolio");
  expect(nameOf(dashboardId)).toMatch(ARCHIVED("App portfolio"));
  // The new dashboard has one slide for Focus.
  await page.goto(`/workspaces/${workspaceId}/dashboards/${copyId}`);
  await expect(
    page.getByRole("tab", { name: "Focus", exact: true }),
  ).toHaveCount(1);
});

/**
 * "Publish all in order" (#783): after applying, every data draft is
 * published from the update page with one look at what depends on them,
 * and the updated copy follows; the page names the update's versions.
 */
test("publishes every draft of an update in order in one step", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { storeUpdate: u, dashboardsPage } = catalog(locale);
  const data = labels(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, modelId } = await installWithUpdate(page, workspaceId);
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
  // The review has loaded: the conflict waits for the choice.
  await expect(
    page.getByRole("heading", { name: u.groups.choose }),
  ).toBeVisible();
  for (const choice of await page
    .getByRole("radio", { name: u.useTemplate })
    .all())
    await choice.check();
  for (const removal of await page
    .getByRole("radio", { name: u.keep, exact: true })
    .all())
    await removal.check();
  await page.getByRole("button", { name: u.apply }).click();
  await expect(
    page.getByRole("status").filter({ hasText: u.done.applied }),
  ).toBeVisible();
  // Never "7 → 7": the update's own versions.
  // The line under the page's title (the update's frame).
  const versionLine = new RegExp(
    u.versions.replace("{from}", "\\d+").replace("{to}", "\\d+"),
  );
  const versions = await page.getByText(versionLine).textContent();
  expect(versions).not.toMatch(/(\d+) → \1\b/);

  // One confirmation for all drafts, then all of them, in order. The copy
  // that follows is refused here (once): the drafts still show as published.
  const copyRoute = "**/dashboards/*/copy";
  await page.route(copyRoute, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "data_operation_failed" }),
    }),
  );
  // Publish waits for the impact (held here): what is published is what
  // was shown.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const impactRoute = "**/updates/*/impact";
  await page.route(impactRoute, async (route) => {
    await held;
    await route.continue();
  });
  // Opened by keyboard, Escape publishes nothing and gives the focus back
  // to the button (packages/ui README, "Focus return").
  const publishAll = page.getByRole("button", { name: u.progress.publishAll });
  await publishAll.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(publishAll).toBeFocused();
  await publishAll.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const confirm = dialog.getByRole("button", {
    name: data.impact.confirm,
    exact: true,
  });
  await expect(
    dialog.getByRole("status").filter({ hasText: data.impact.loading }),
  ).toBeVisible();
  await expect(confirm).toBeDisabled();
  release();
  await expect(confirm).toBeEnabled();
  await page.unroute(impactRoute);
  await confirm.click();
  const publishStep = page.getByRole("region", { name: u.steps.publish });
  await expect(
    publishStep.getByText(u.progress.published).first(),
  ).toBeVisible();
  await expect(page.getByText(u.progress.draft)).toHaveCount(0);
  await page.unroute(copyRoute);
  await page.getByRole("button", { name: u.progress.createCopy }).click();
  await expect(
    page.getByRole("status").filter({ hasText: u.done.copy }),
  ).toBeVisible();
  expect(await publishedMeasureName(workspaceId, modelId)).not.toBe(
    OLD_MEASURE_NAME,
  );

  // The copy is named like the original; the grid says which is the copy.
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const grid = page.getByRole("list", { name: dashboardsPage.list });
  await expect(grid.getByText("App portfolio", { exact: true })).toHaveCount(2);
  await expect(grid.getByText(u.copyChip, { exact: true })).toHaveCount(1);
});
