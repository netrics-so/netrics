import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  developerPortfolioHref,
  developerProductsHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { PRESS_SETTLE_MS } from "../apps/web/src/lib/press-gate.ts";
import { hydrated } from "./support/hydrated.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { installDeveloper, ownerUrl } from "./support/store-template.ts";
import { templates } from "./support/templates-page.ts";

const common = (locale: Locale) =>
  ((locale === "de" ? commonDe : commonEn) as typeof commonEn).common;
const catalog = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn) as typeof dashboardsEn;

/**
 * A project with a Railway connection and a PostHog connection in it, both
 * stored as set up (no network), and PostHog's daily and monthly active
 * users of its project on two days, as a sync writes them.
 */
async function seed(workspaceId: string) {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [project] = await sql<{ id: string }[]>`
      insert into projects (workspace_id, name) values (${workspaceId}, 'Shop')
      returning id`;
    const add = async (connectorId: string, name: string, resource: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into connections
          (workspace_id, connector_id, name, setup_pending, project_id)
        values (${workspaceId}, ${connectorId}, ${name}, false, ${project!.id})
        returning id`;
      await sql`insert into connection_resources
          (connection_id, workspace_id, resource_id, name, kind)
        values (${row!.id}, ${workspaceId}, ${resource}, 'shop-prod', 'project')`;
      return row!.id;
    };
    await add("railway", "Railway team", "rw-shop");
    const posthog = await add("posthog", "PostHog EU", "ph-shop");
    const today = new Date();
    const day = (offset: number) =>
      new Date(
        Date.UTC(
          today.getUTCFullYear(),
          today.getUTCMonth(),
          today.getUTCDate() - offset,
        ),
      ).toISOString();
    for (const [key, rows] of [
      [
        "posthog.dau",
        [
          [2, 50],
          [1, 70],
        ],
      ],
      ["posthog.mau", [[1, 900]]],
    ] as const)
      for (const [offset, value] of rows)
        await sql`
          insert into observations (workspace_id, connection_id,
            metric_definition_id, dimensions, source_timestamp, value)
          select ${workspaceId}, ${posthog}, m.id,
            ${sql.json({ resource: "ph-shop" })}, ${day(offset)}::timestamptz,
            ${value}
          from metric_definitions m
          where m.connector_id = 'posthog' and m.key = ${key}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The wizard as the journeys find it, by role and name in `locale`. */
function wizard(page: Page, locale: Locale) {
  const { developerInstall: d, developerTemplate } = catalog(locale);
  const frame = page.getByTestId("developer-install");
  return {
    d,
    frame,
    continue: frame.getByRole("button", {
      name: d.footer.continue,
      exact: true,
    }),
    create: frame.getByRole("button", { name: d.footer.create, exact: true }),
    done: page.getByRole("heading", {
      name: fill(d.done.title, { name: developerTemplate.defaultName }),
    }),
    step: (step: string) =>
      expect(page).toHaveURL(
        new RegExp(`/dashboards/developer\\?step=${step}$`),
      ),
  };
}

/** The workspace's Developer Portfolio installs, from the API. */
async function installs(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboard-templates/developer/installs`,
  );
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { installs: { requestId: string }[] })
    .installs;
}

/** Counts the install requests the page sends. */
function countInstalls(page: Page): () => number {
  let sent = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/dashboard-templates/developer")
    )
      sent++;
  });
  return () => sent;
}

/**
 * The Developer Portfolio (#876; the wizard: stage 3, plan Task 23), in
 * English and German: the customer starts it from the Templates index
 * with a Railway and a PostHog source in a project, goes through Sources
 * and Review, and ends on Done, whose "Add products" leads to the new
 * install's products page and "Open dashboard" to the overview (what is
 * not up, deploys today, spend this month, active users) and the
 * project's slide. The overview's active users are yesterday's complete
 * UTC day from PostHog. A reload of Done and Back from the dashboard
 * show Done again, never a fresh wizard; one Back from Done leaves the
 * wizard for Templates.
 */
test("the Developer portfolio installs with an overview and a slide per project", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { templatesPage: list } = catalog(locale);
  const $ = wizard(page, locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(workspaceId);

  // The Templates index leads to the template (plan Task 21).
  await gotoReady(page, templatesHref(workspaceId));
  const index = templates(page, locale);
  const card = index.card(index.titles.developer);
  await hydrated(card);
  await card.click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/developer$`),
  );
  await expect(
    page.getByRole("heading", { level: 1, name: $.d.title }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: $.d.sources.title }),
  ).toBeVisible();
  const boxes = $.frame.getByRole("checkbox");
  await expect(boxes).toHaveCount(2);
  for (const checkbox of await boxes.all())
    await expect(checkbox).toBeChecked();
  await expect(
    $.frame.getByText(
      locale === "de"
        ? "Railway · 1 Ressource · Projekt: Shop"
        : "Railway · 1 resource · Project: Shop",
    ),
  ).toBeVisible();

  await hydrated($.continue);
  // A press counts once its step has been on screen a moment.
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.continue.click();
  await $.step("review");
  await expect(
    page.getByRole("heading", { name: $.d.review.title }),
  ).toBeVisible();
  await expect($.frame.getByText("Railway team (Railway)")).toBeVisible();
  await expect($.frame.getByText("PostHog EU (PostHog)")).toBeVisible();
  await expect(
    $.frame.getByText(fill($.d.review.slidesProjects, { projects: "Shop" })),
  ).toBeVisible();
  await expect($.frame.getByText($.d.review.createsScreens)).toBeVisible();
  // A press counts once its step has been on screen a moment.
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.create.click();
  await $.step("done");
  await expect($.done).toBeVisible();
  await expect($.create).toHaveCount(0);

  // Add products: the products page of the new install.
  const [installed] = await installs(page, workspaceId);
  const products = page.getByRole("link", { name: $.d.done.products });
  await expect(products).toHaveAttribute(
    "href",
    developerProductsHref(workspaceId, installed!.requestId),
  );

  // A reload of Done shows Done, not a fresh wizard.
  await page.reload();
  await expect($.done).toBeVisible();
  await expect($.continue).toHaveCount(0);
  await $.step("done");

  const open = page.getByRole("link", { name: $.d.done.open });
  await hydrated(open);
  await open.click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );

  await expect(page.getByRole("tab")).toHaveText([
    locale === "de" ? "Übersicht" : "Overview",
    "Shop",
  ]);
  // The shown slide: the panel of the selected slide tab.
  const slide = page.getByRole("tabpanel");
  for (const title of locale === "de"
    ? [
        "Alle Dienste",
        "Was nicht läuft",
        "Deploys heute",
        "Kosten diesen Monat",
        "Aktive Nutzer gestern",
      ]
    : [
        "All services",
        "What is not up",
        "Deploys today",
        "Spend this month",
        "Active users yesterday",
      ])
    await expect(slide.getByText(title, { exact: true })).toBeVisible();
  // Yesterday's complete UTC day (70), not a sum of days, and its month.
  await expect(slide.getByText("70", { exact: true })).toBeVisible();
  await expect(slide.getByText("900", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Shop", exact: true }).click();
  await expect(
    slide.getByText(locale === "de" ? "Letzte Deploys" : "Latest deploys", {
      exact: true,
    }),
  ).toBeVisible();

  // Back from the dashboard: Done again, no Create anywhere.
  await page.goBack();
  await expect($.done).toBeVisible();
  await expect($.continue).toHaveCount(0);
  await expect($.create).toHaveCount(0);
  // One Back from Done leaves the wizard, to Templates.
  await page.goBack();
  await expect(page).toHaveURL(`${ORIGIN}${templatesHref(workspaceId)}`);
  await expect(
    page.getByRole("heading", { level: 1, name: list.title }),
  ).toBeVisible();
  expect(await installs(page, workspaceId)).toHaveLength(1);
});

/**
 * The same gesture never acts on two steps: a double click on Continue
 * opens Review and does not install (a second press of one gesture is
 * not taken for Create). Back and Forward between the steps keep every
 * choice. After the install, a direct link to an earlier step shows
 * Done; "Install another" starts anew on purpose.
 */
test("a double click on Continue advances one step and installs nothing; the steps keep the choices", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = wizard(page, locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(workspaceId);
  const sent = countInstalls(page);

  await gotoReady(page, developerPortfolioHref(workspaceId));
  const posthog = $.frame.getByRole("checkbox", { name: /PostHog EU/ });
  await hydrated(posthog);
  await posthog.click();
  await expect(posthog).not.toBeChecked();

  // A double click whose second press comes after Review has rendered
  // (as a person's does on a fast page): the second press lands on
  // Create, at the same place as Continue, and must do nothing.
  await hydrated($.continue);
  const box = (await $.continue.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await page.mouse.down({ clickCount: 1 });
  await page.mouse.up({ clickCount: 1 });
  await $.step("review");
  await expect($.create).toBeVisible();
  const createBox = (await $.create.boundingBox())!;
  expect(x).toBeGreaterThan(createBox.x);
  expect(x).toBeLessThan(createBox.x + createBox.width);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  // A slow second click (or a touch tap reporting detail 1) just after
  // Review showed does not count either.
  await page.mouse.down({ clickCount: 1 });
  await page.mouse.up({ clickCount: 1 });
  await expect($.frame.getByText("Railway team (Railway)")).toBeVisible();
  await expect($.frame.getByText("PostHog EU (PostHog)")).toHaveCount(0);
  // Long enough for a second request to have left.
  await page.waitForTimeout(1_000);
  expect(sent()).toBe(0);
  await $.step("review");

  // Back between the steps: nothing asked, nothing lost.
  const question = page.getByRole("alertdialog", {
    name: common(locale).leaveUnsaved,
  });
  await page.goBack();
  await expect(page).toHaveURL(
    `${ORIGIN}${developerPortfolioHref(workspaceId)}`,
  );
  await expect(posthog).not.toBeChecked();
  await expect(question).toHaveCount(0);
  // A press counts once its step has been on screen a moment.
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.continue.click();
  await $.step("review");
  await expect($.create).toBeVisible();
  await expect($.frame.getByText("PostHog EU (PostHog)")).toHaveCount(0);

  // A press counts once its step has been on screen a moment.
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.create.click();
  await expect($.done).toBeVisible();
  expect(sent()).toBe(1);

  // A link to an earlier step after the install: Done, nothing to send.
  await page.goto(`${developerPortfolioHref(workspaceId)}?step=review`);
  await expect($.done).toBeVisible();
  await $.step("done");
  await expect($.create).toHaveCount(0);
  await page.goto(developerPortfolioHref(workspaceId));
  await expect($.done).toBeVisible();
  expect(sent()).toBe(1);
  expect(await installs(page, workspaceId)).toHaveLength(1);

  // Install another: a fresh wizard on Sources, every ready source.
  const another = page.getByRole("button", { name: $.d.done.another });
  await hydrated(another);
  await another.click();
  await $.step("sources");
  await expect(posthog).toBeChecked();
});

/** The installs leave this page: the Templates index lists them. */
test("the page no longer lists installs and the Templates index does", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = wizard(page, locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId } = await installDeveloper(page, workspaceId, {
    name: "Shop services",
  });

  await gotoReady(page, developerPortfolioHref(workspaceId));
  await expect(
    page.getByRole("heading", { name: $.d.sources.title }),
  ).toBeVisible();
  await expect(page.getByText("Shop services")).toHaveCount(0);
  await expect(
    page.getByRole("link", {
      name: new RegExp(catalog(locale).developerProducts.title),
    }),
  ).toHaveCount(0);

  await gotoReady(page, templatesHref(workspaceId));
  const list = templates(page, locale);
  await expect(list.row("Shop services")).toContainText(
    catalog(locale).developerTemplate.title,
  );
  await expect(list.rowLink("Shop services")).toHaveAttribute(
    "href",
    developerProductsHref(workspaceId, requestId),
  );
});

/**
 * A self-hosted instance served over plain HTTP, such as a LAN address, is
 * not a secure context (#993): the browser has no crypto.randomUUID and no
 * crypto.subtle there. The journeys run on localhost, which is one, so the
 * page loses both before it starts; the install still works.
 */
test("the Developer portfolio installs on a plain-HTTP origin", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const $ = wizard(page, locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await seed(workspaceId);
  await page.addInitScript(() => {
    delete (Crypto.prototype as { randomUUID?: unknown }).randomUUID;
    Object.defineProperty(Crypto.prototype, "subtle", { get: () => undefined });
  });

  await page.goto(developerPortfolioHref(workspaceId));
  expect(
    await page.evaluate(() => typeof crypto.randomUUID === "undefined"),
  ).toBe(true);
  await expect($.frame.getByRole("checkbox")).toHaveCount(2);
  await hydrated($.continue);
  // A press counts once its step has been on screen a moment.
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.continue.click();
  await $.step("review");
  // A press counts once its step has been on screen a moment (the URL
  // moves before the step shows).
  await expect($.create).toBeVisible();
  await page.waitForTimeout(PRESS_SETTLE_MS);
  await $.create.click();
  await expect($.done).toBeVisible();
  await page.getByRole("link", { name: $.d.done.open }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );
  // The shown slide: the panel of the selected slide tab.
  const slide = page.getByRole("tabpanel");
  await page.getByRole("tab", { name: "Shop", exact: true }).click();
  await expect(
    slide.getByText(locale === "de" ? "Letzte Deploys" : "Latest deploys", {
      exact: true,
    }),
  ).toBeVisible();
});
