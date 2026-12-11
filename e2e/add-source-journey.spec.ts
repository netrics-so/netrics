import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { gotoReady } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { ownerUrl } from "./support/store-template.ts";
import { becomeViewer } from "./support/viewer.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";

// Add source (plan Task 19), in English and German: a wizard of four
// steps in the URL (choose, connect, pick, done). Without network: the
// two calls that would ask Vercel (the check and the create, which checks
// the token there) answer from fixtures, the create with a connection
// seeded in the database, so done shows a real one. The steps never open
// ahead of what exists (Review Focus 4), the typed token stays in memory
// only and leaving with it asks once (Review Focus 5), the phone's
// Stepper says where the user is in German without widening the page
// (Review Focus 1), and a viewer gets the no-access state (Review
// Focus 3).

type Text = typeof sourcesEn.sources.addSource;

function text(locale: Locale) {
  const de = locale === "de";
  return {
    t: (de ? sourcesDe : sourcesEn).sources.addSource as Text,
    common: (de ? commonDe : commonEn).common as typeof commonEn.common,
    health: (de ? workspaceDe : workspaceEn).health
      .states as typeof workspaceEn.health.states,
  };
}

const PROJECTS = [
  { id: "prj_alpha", name: "alpha-site", kind: "project" },
  { id: "prj_beta", name: "beta-site", kind: "project" },
];

/** A finished Vercel connection: what the fixture's create answers. */
async function seedConnection(workspaceId: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'vercel', 'Marketing sites', false,
        ${sql.json({ resourceSelection: ["prj_alpha"] })},
        ${Buffer.from("not-a-real-envelope")})
      returning id`;
    // Never due (nothing syncs during the journey); pending, as a new
    // source is.
    await sql`
      insert into connection_state (connection_id, workspace_id, next_due_at)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Vercel's check and create from fixtures: the check lists two projects,
 * the create answers the seeded connection. Returns the create bodies.
 */
async function vercelFixtures(
  page: Page,
  workspaceId: string,
  connectionId: string,
): Promise<Record<string, unknown>[]> {
  const base = `/v1/workspaces/${workspaceId}/connections`;
  const created: Record<string, unknown>[] = [];
  await page.route(`**${base}/preview`, (route) =>
    route.fulfill({ json: { check: { ok: true }, resources: PROJECTS } }),
  );
  await page.route(`**${base}`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    created.push(route.request().postDataJSON() as Record<string, unknown>);
    const current = await page.request.get(`${base}/${connectionId}`);
    const { connection } = (await current.json()) as { connection: unknown };
    return route.fulfill({ json: { connection } });
  });
  return created;
}

const stepper = (page: Page, t: Text) =>
  page.getByRole("navigation", { name: t.stepsLabel });

/** The current step's name in the Stepper (aria-current="step"). */
const current = (page: Page, t: Text) =>
  stepper(page, t).locator('[aria-current="step"]');

async function openWizard(page: Page, workspaceId: string, query = "") {
  await gotoReady(page, `/workspaces/${workspaceId}/connections/new${query}`);
  await expect(page.getByTestId("add-source")).toBeVisible();
}

/** Choose Vercel, type a token, check: on pick. */
async function toPick(page: Page, t: Text) {
  await page
    .getByRole("link", { name: /Vercel/ })
    .first()
    .click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await page.locator("#connection-token").fill("vercel_not_a_real_token");
  await page.getByRole("button", { name: t.checkAndContinue }).click();
  await expect(current(page, t)).toContainText(t.steps.pick);
  await expect(page).toHaveURL(/\?connector=vercel&step=pick$/);
}

test("choose → connect → pick → done with a token connector, then Open source", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  const created = await vercelFixtures(page, workspaceId, connectionId);

  await openWizard(page, workspaceId);
  await expect(
    page.getByRole("heading", { level: 1, name: t.title }),
  ).toBeVisible();
  await expect(current(page, t)).toContainText(t.steps.choose);
  // The search finds a connector by what it reads, too.
  await page.getByRole("searchbox", { name: t.searchLabel }).fill("Vercel");
  await expect(page.getByRole("link", { name: /Vercel/ })).toHaveCount(1);
  await toPick(page, t);

  // Both projects are ticked; one is left out.
  const beta = page.getByRole("checkbox", { name: /beta-site/ });
  await expect(
    page.getByRole("checkbox", { name: /alpha-site/ }),
  ).toBeChecked();
  await beta.uncheck();
  await page.getByRole("button", { name: t.create }).click();

  // Done: what was created and that the first sync has started.
  await expect(page).toHaveURL(
    new RegExp(`\\?connection=${connectionId}&step=done$`),
  );
  await expect(current(page, t)).toContainText(t.steps.done);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: fill(t.doneTitle, { name: "Marketing sites" }),
    }),
  ).toBeVisible();
  await expect(page.getByText(t.syncStarted)).toBeVisible();
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({
    connectorId: "vercel",
    name: "Vercel",
    credentials: { token: "vercel_not_a_real_token" },
    resources: ["prj_alpha"],
  });
  // Three ways on: build a dashboard, add another, open the source.
  await expect(
    page.getByRole("link", { name: t.buildDashboard }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: t.addAnother })).toBeVisible();
  await page.getByRole("link", { name: t.openSource }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/connections/${connectionId}$`),
  );
});

test("the Stepper's done steps go back, upcoming ones cannot be opened, also by URL", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  await vercelFixtures(page, workspaceId, connectionId);
  await openWizard(page, workspaceId);
  await toPick(page, t);

  // Done steps are links, the upcoming one is plain text.
  const nav = stepper(page, t);
  await expect(nav.getByRole("link")).toHaveCount(2);
  await expect(nav.locator('[data-slot="stepper-upcoming"]')).toContainText(
    t.steps.done,
  );
  // Back to connect: the token is still there, and so is the check.
  await nav.getByRole("link", { name: new RegExp(t.steps.connect) }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(page.locator("#connection-token")).toHaveValue(
    "vercel_not_a_real_token",
  );
  await nav.getByRole("link", { name: new RegExp(t.steps.choose) }).click();
  await expect(current(page, t)).toContainText(t.steps.choose);
  // The draft's connector can be continued with.
  await page
    .getByRole("link", { name: fill(t.continueWith, { name: "Vercel" }) })
    .click();
  await expect(current(page, t)).toContainText(t.steps.connect);

  // By URL: never ahead of what exists.
  const base = `/workspaces/${workspaceId}/connections/new`;
  await openWizard(page, workspaceId, "?connector=vercel&step=pick");
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(page).toHaveURL(
    new RegExp(`${base}\\?connector=vercel&step=connect$`),
  );
  await openWizard(page, workspaceId, "?step=done");
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  await openWizard(page, workspaceId, "?connector=vercel&step=done");
  await expect(current(page, t)).toContainText(t.steps.connect);
  await openWizard(page, workspaceId, "?connector=nope&step=connect");
  await expect(current(page, t)).toContainText(t.steps.choose);
  await openWizard(page, workspaceId, "?connector=vercel&step=nope");
  await expect(current(page, t)).toContainText(t.steps.connect);
});

test("reload at connect keeps the connector; reload at pick returns to connect", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  await vercelFixtures(page, workspaceId, connectionId);
  await openWizard(page, workspaceId);
  await page
    .getByRole("link", { name: /Vercel/ })
    .first()
    .click();
  await expect(current(page, t)).toContainText(t.steps.connect);

  await page.reload();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: fill(t.connectTitle, { name: "Vercel" }),
    }),
  ).toBeVisible();

  await page.locator("#connection-token").fill("vercel_not_a_real_token");
  await page.getByRole("button", { name: t.checkAndContinue }).click();
  await expect(current(page, t)).toContainText(t.steps.pick);
  // The token lived in memory only (the browser asks first: accept).
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(page).toHaveURL(/\?connector=vercel&step=connect$/);
  await expect(page.locator("#connection-token")).toHaveValue("");
});

test("Back in the browser walks the steps", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  await vercelFixtures(page, workspaceId, connectionId);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await page.goto(`/workspaces/${workspaceId}/connections/new`);
  await expect(page.getByTestId("add-source")).toBeVisible();
  await toPick(page, t);

  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(page.locator("#connection-token")).toHaveValue(
    "vercel_not_a_real_token",
  );
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(page).toHaveURL(new RegExp("/connections/new$"));

  // Back again would leave the wizard and the typed token: it asks once.
  await page.goBack();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(common.leaveUnsaved);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(current(page, t)).toContainText(t.steps.choose);
  await page.goBack();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common.leave })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );
});

test("typing a token then the Connected menu item asks before leaving; a clean wizard does not", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openWizard(page, workspaceId, "?connector=vercel");
  await expect(current(page, t)).toContainText(t.steps.connect);

  // Clean: the menu item just goes.
  await page.getByTestId("nav-sources").click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );

  await openWizard(page, workspaceId, "?connector=vercel");
  await page.locator("#connection-token").fill("vercel_not_a_real_token");
  // The wizard's own steps lose nothing: no question.
  await page.getByRole("link", { name: t.back }).click();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  await page.getByTestId("nav-sources").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(common.leaveUnsaved);
  // One question, not one per guard.
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(page).toHaveURL(/\/connections\/new/);
  // Cancel asks the same.
  await page.getByRole("link", { name: t.cancel }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: common.leave })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );
});

test('German at 375 px: "Schritt 2 von 4", no sideways scroll', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "de", "German only");
  const { t } = text("de");
  const { workspaceId } = await startWorkspace(page, "de");
  await page.setViewportSize({ width: 375, height: 800 });
  await openWizard(page, workspaceId, "?connector=vercel&step=connect");
  const compact = stepper(page, t).locator('[data-slot="stepper-compact"]');
  await expect(compact).toBeVisible();
  await expect(compact).toContainText("Schritt 2 von 4");
  await expect(compact).toContainText(t.steps.connect);
  await expectNoHorizontalOverflow(page);
  // The choose step's grid and toolbar too.
  await openWizard(page, workspaceId);
  await expect(compact).toContainText("Schritt 1 von 4");
  await expectNoHorizontalOverflow(page);
});

test("a viewer opening connections/new sees the no-access state", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { workspaceId } = await startWorkspace(page, locale);
  await becomeViewer(workspaceId);
  await gotoReady(page, `/workspaces/${workspaceId}/connections/new`);
  const state = page.locator('[data-slot="page-state"]');
  await expect(state).toHaveAttribute("data-kind", "no-access");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator("#connection-token")).toHaveCount(0);
  await expect(page.getByTestId("add-source")).toHaveCount(0);
});
