import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { templates } from "./support/templates-page.ts";
import {
  developerProductsHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { pairScreen } from "./support/pairing.ts";
import { ownerUrl } from "./support/store-template.ts";

const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;
/** A message with its `{name}` arguments filled in. */
const fill = (message: string, values: Record<string, string>) =>
  message.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

/**
 * Railway, Vercel and HTTP check connections in no project, and App Store
 * and Google Play connections, stored as set up (no network), with their
 * discovered resources and domains (#987): the App Store app's seller
 * website and the Vercel project share focus.app, the health check checks
 * status.focus.app.
 */
async function seed(workspaceId: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const add = async (
      connectorId: string,
      name: string,
      resources: [string, string, string, string[] | null][],
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections (workspace_id, connector_id, name, setup_pending)
        values (${workspaceId}, ${connectorId}, ${name}, false)
        returning id`;
      for (const [id, resourceName, kind, domains] of resources)
        await sql`insert into connection_resources
            (connection_id, workspace_id, resource_id, name, kind, domains)
          values (${row!.id}, ${workspaceId}, ${id}, ${resourceName}, ${kind},
            ${domains})`;
      return row!.id;
    };
    return {
      railway: await add("railway", "Railway team", [
        ["rw-focus", "focus", "project", null],
        ["rw-blog", "blog", "project", null],
      ]),
      vercel: await add("vercel", "Vercel team", [
        ["prj_focus", "focus-web", "project", ["focus.app"]],
        ["prj_blog", "blog", "project", ["blog.example"]],
      ]),
      checks: await add("http-check", "Uptime", [
        ["chk_status", "Status page", "check", ["status.focus.app"]],
        ["chk_blog", "Blog up", "check", ["blog.example"]],
      ]),
      apple: await add("app-store-connect", "Apple team", [
        ["1001", "Focus", "app", ["focus.app"]],
      ]),
      play: await add("google-play", "Play account", [
        ["com.focus", "Focus", "app", null],
      ]),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** An install through the API, answered 200 (installs wait their turn). */
async function install(
  page: Page,
  workspaceId: string,
  template: "stores" | "developer",
  data: Record<string, unknown>,
): Promise<{ requestId: string; dashboardId: string }> {
  const requestId = randomUUID();
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboard-templates/${template}`,
    {
      headers: { origin: ORIGIN },
      data: { requestId, ...data },
      timeout: 90_000,
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  const { dashboardId } = (await response.json()) as { dashboardId: string };
  return { requestId, dashboardId };
}

/** The Developer Portfolio's open update's unpublished drafts. */
async function unpublishedDrafts(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/developer/installs`,
  );
  expect(response.status(), await response.text()).toBe(200);
  const { installs } = (await response.json()) as {
    installs: {
      openUpdate: { drafts: { published: boolean }[] } | null;
    }[];
  };
  return (installs[0]?.openUpdate?.drafts ?? []).filter(
    (draft) => !draft.published,
  ).length;
}

/** The App Portfolio's products, each with its apps' ids. */
async function storeProducts(
  page: Page,
  workspaceId: string,
  requestId: string,
) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/stores/installs/${requestId}/products`,
  );
  expect(response.status(), await response.text()).toBe(200);
  const { products } = (await response.json()) as {
    products: { name: string; apps: { appId: string }[] }[];
  };
  return products
    .map((product) => ({
      name: product.name,
      apps: product.apps.map((app) => app.appId).sort(),
    }))
    .sort((a, b) => a.apps.join().localeCompare(b.apps.join()));
}

/** The slide tabs of the live (not archived) dashboard named `name`. */
async function slides(page: Page, workspaceId: string, name: string) {
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  await page
    .getByRole("list")
    .getByRole("link", { name, exact: true })
    .first()
    .click();
  await expect(page.locator(".slide-frame")).toBeVisible();
  return page.getByRole("tab");
}

/**
 * Adding a product in one flow (#879), in English and German: the owner
 * names a new project, and the flow suggests per source the resource that
 * belongs to it, by domain first (#987: the health check on the app's
 * website domain) and else by name. One click links them in the
 * Developer Portfolio and the apps as one product in the App Portfolio,
 * and runs both dashboards' updates: the slide is on the screen without a
 * manual template update. Renaming and unlinking go the same way.
 */
test("adds, renames and unlinks a product in one flow, slides included", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { developerProducts: p, developerTemplate: d } = catalog(locale);
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const connections = await seed(workspaceId);
  const stores = await install(page, workspaceId, "stores", {
    name: "App portfolio",
    connections: [connections.apple, connections.play],
    groups: [],
  });
  const { dashboardId: developerId, requestId: developerRequest } =
    await install(page, workspaceId, "developer", {
      name: "Developer portfolio",
      connections: Object.values(connections),
      links: [],
    });
  const screen = await pairScreen(page, workspaceId, {
    name: "Office TV",
    dashboardId: developerId,
  });

  // From the Templates index (the installs' list, plan Task 21) to the
  // install's products.
  await gotoReady(page, templatesHref(workspaceId));
  const row = templates(page, locale).rowLink("Developer portfolio");
  await hydrated(row);
  await row.click();
  await expect(
    page.getByRole("heading", {
      name: fill(p.titleNamed, { name: "Developer portfolio" }),
    }),
  ).toBeVisible();
  await expect(page.getByText(p.none)).toBeVisible();

  // Add "Focus": the suggestions come in as the name is typed.
  await page.getByRole("button", { name: p.add, exact: true }).click();
  await page
    .getByRole("textbox", { name: p.projectName, exact: true })
    .fill("Focus");
  const source = (connector: keyof typeof d.connectors, name: string) =>
    page.getByLabel(`${d.connectors[connector]} · ${name}`);
  await expect(source("railway", "Railway team")).toHaveValue("rw-focus");
  await expect(source("app-store-connect", "Apple team")).toHaveValue("1001");
  await expect(source("google-play", "Play account")).toHaveValue("com.focus");
  // Not named like it: on the App Store app's website domain.
  await expect(source("vercel", "Vercel team")).toHaveValue("prj_focus");
  await expect(source("http-check", "Uptime")).toHaveValue("chk_status");
  await expect(page.getByText(p.suggestedDomain).first()).toBeVisible();
  await page.getByRole("button", { name: p.save, exact: true }).click();

  const done = page.getByRole("status").filter({ hasText: p.outcome.linked });
  await expect(done).toContainText(
    fill(p.outcome.store, { install: "App portfolio", product: "Focus" }),
    { timeout: 60_000 },
  );
  // Ready, and nothing on the screens before the owner says so.
  await expect(done).toContainText(
    fill(p.outcome.ready, { install: "Developer portfolio" }),
  );
  expect(await screen()).toBe(developerId);
  await expect(page.getByText(p.publishQuestion)).toBeVisible();
  // The live dashboard and its screen are what publishing changes.
  await expect(
    page.getByRole("heading", {
      name: fill(p.publishImpact, { install: "Developer portfolio" }),
    }),
  ).toBeVisible();
  await expect(
    page.locator(".developer-products-confirm").getByText("Office TV"),
  ).toBeVisible();
  expect(await unpublishedDrafts(page, workspaceId)).toBeGreaterThan(0);
  await page
    .getByRole("button", { name: p.publishConfirm, exact: true })
    .click();
  await expect(done).toContainText(
    fill(p.outcome.onScreens, { install: "Developer portfolio" }),
  );
  await expect(done).toContainText(
    fill(p.outcome.onScreens, { install: "App portfolio" }),
  );
  // The product is listed, and the screen shows the updated dashboard.
  await expect(page.getByText("focus (Railway)")).toBeVisible();
  const shown = await screen();
  expect(shown).not.toBe(developerId);

  const developerTabs = await slides(page, workspaceId, "Developer portfolio");
  await expect(developerTabs).toHaveText([
    locale === "de" ? "Übersicht" : "Overview",
    "Focus",
  ]);
  // The App Portfolio's two Focus apps are one product, one slide.
  const storeTabs = await slides(page, workspaceId, "App portfolio");
  await expect(storeTabs.filter({ hasText: "Focus" })).toHaveCount(1);

  // Rename it: the project, its slide and the App Portfolio product.
  await gotoReady(page, developerProductsHref(workspaceId, developerRequest));
  await page
    .getByRole("button", { name: fill(p.renameNamed, { name: "Focus" }) })
    .click();
  await page
    .getByRole("textbox", { name: p.projectName, exact: true })
    .fill("Focus Pro");
  await page.getByRole("button", { name: p.renameSave, exact: true }).click();
  const renamed = page
    .getByRole("status")
    .filter({ hasText: p.outcome.linked });
  await expect(page.getByText(p.publishQuestion)).toBeVisible({
    timeout: 60_000,
  });
  await page
    .getByRole("button", { name: p.publishConfirm, exact: true })
    .click();
  await expect(renamed).toContainText(
    fill(p.outcome.onScreens, { install: "Developer portfolio" }),
  );
  await expect(renamed).toContainText(
    fill(p.outcome.store, { install: "App portfolio", product: "Focus Pro" }),
  );
  await expect(
    await slides(page, workspaceId, "Developer portfolio"),
  ).toHaveText([locale === "de" ? "Übersicht" : "Overview", "Focus Pro"]);
  expect(await storeProducts(page, workspaceId, stores.requestId)).toEqual([
    { name: "Focus Pro", apps: ["1001", "com.focus"] },
  ]);
  const showing = await screen();

  // Unlink it: its slide goes, the resources are free again.
  await gotoReady(page, developerProductsHref(workspaceId, developerRequest));
  await page
    .getByRole("button", { name: fill(p.unlinkNamed, { name: "Focus Pro" }) })
    .click();
  const unlinked = page
    .getByRole("status")
    .filter({ hasText: p.outcome.linked });
  await expect(unlinked).toContainText(
    fill(p.outcome.storeUnlinked, { install: "App portfolio" }),
    { timeout: 60_000 },
  );
  await expect(unlinked).toContainText(
    fill(p.outcome.ready, { install: "Developer portfolio" }),
  );
  await expect(page.getByText(p.none)).toBeVisible();
  // The App Portfolio's apps are their own products again.
  expect(await storeProducts(page, workspaceId, stores.requestId)).toEqual([
    { name: "Focus", apps: ["1001"] },
    { name: "Focus", apps: ["com.focus"] },
  ]);
  // "Not now": the copies stay ready, the screen keeps what it shows, and
  // each update is a link away.
  await page.getByRole("button", { name: p.publishLater, exact: true }).click();
  await expect(page.getByText(p.publishQuestion)).toHaveCount(0);
  expect(await screen()).toBe(showing);
  // Nothing was published: the drafts wait on the update page.
  expect(await unpublishedDrafts(page, workspaceId)).toBeGreaterThan(0);
  await expect(
    unlinked.getByRole("link", { name: p.outcome.review }),
  ).toHaveCount(2);
});
