import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { sourcesDe } from "../apps/web/src/messages/sources/de.ts";
import { sourcesEn } from "../apps/web/src/messages/sources/en.ts";
import { workspaceDe } from "../apps/web/src/messages/workspace/de.ts";
import { workspaceEn } from "../apps/web/src/messages/workspace/en.ts";
import { vercelManifest } from "../packages/connectors/src/vercel/index.ts";
import {
  addSourceArrivesWhole,
  addSourceReady,
  followToAddSource,
  openAddSource,
} from "./support/add-source.ts";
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
    list: (de ? sourcesDe : sourcesEn).sources
      .connectedList as typeof sourcesEn.sources.connectedList,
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
  await openAddSource(
    page,
    `/workspaces/${workspaceId}/connections/new${query}`,
  );
}

/** Vercel's token field, by its label in the viewer's language. */
function tokenField(page: Page, locale: Locale) {
  const english = (
    vercelManifest.authStrategies[0] as unknown as {
      credentialsSchema: { properties: { token: { title: string } } };
    }
  ).credentialsSchema.properties.token.title;
  const label =
    locale === "de"
      ? vercelManifest.translations!.de!.credentials!.token!.title!
      : english;
  return page.getByLabel(label, { exact: true });
}

/** Choose Vercel, type a token, check: on pick. */
async function toPick(page: Page, t: Text, locale: Locale) {
  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await tokenField(page, locale).fill("vercel_not_a_real_token");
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
  await toPick(page, t, locale);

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
  // Back from done does not return to a form for a second, duplicate
  // source: the step it was created from is done now.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.done);
  await expect(page).toHaveURL(
    new RegExp(`\\?connection=${connectionId}&step=done$`),
  );
  await expect(tokenField(page, locale)).toHaveCount(0);

  // Three ways on: build a dashboard (step 2 of the Overview's "Get
  // started": one slide per connected source, now that a real source
  // exists), add another, open the source.
  await expect(
    page.getByRole("link", { name: t.buildDashboard }),
  ).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/dashboards?new=overview`,
  );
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
  await toPick(page, t, locale);

  // Done steps are links, the upcoming one is plain text.
  const nav = stepper(page, t);
  await expect(nav.getByRole("link")).toHaveCount(2);
  await expect(nav.locator('[data-slot="stepper-upcoming"]')).toContainText(
    t.steps.done,
  );
  // Back to connect: the token is still there, and so is the check.
  await nav.getByRole("link", { name: new RegExp(t.steps.connect) }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(tokenField(page, locale)).toHaveValue("vercel_not_a_real_token");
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
  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);

  await page.reload();
  await addSourceReady(page);
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: fill(t.connectTitle, { name: "Vercel" }),
    }),
  ).toBeVisible();

  await tokenField(page, locale).fill("vercel_not_a_real_token");
  await page.getByRole("button", { name: t.checkAndContinue }).click();
  await expect(current(page, t)).toContainText(t.steps.pick);
  // The token lived in memory only (the browser asks first: accept).
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await addSourceReady(page);
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(page).toHaveURL(/\?connector=vercel&step=connect$/);
  await expect(tokenField(page, locale)).toHaveValue("");
});

test("Back in the browser walks the steps", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  await vercelFixtures(page, workspaceId, connectionId);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await openAddSource(page, `/workspaces/${workspaceId}/connections/new`);
  await toPick(page, t, locale);

  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(tokenField(page, locale)).toHaveValue("vercel_not_a_real_token");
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
  await tokenField(page, locale).fill("vercel_not_a_real_token");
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
  await expect(tokenField(page, locale)).toHaveCount(0);
  await expect(page.getByTestId("add-source")).toHaveCount(0);
});

/** A Railway source made at a sign-in, its settings not saved yet. */
async function seedPendingConnection(workspaceId: string): Promise<string> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into connections
        (workspace_id, connector_id, name, setup_pending, config,
         credentials_encrypted)
      values (${workspaceId}, 'railway', 'Railway', true, ${sql.json({})},
        ${Buffer.from("not-a-real-envelope")})
      returning id`;
    await sql`
      insert into connection_state (connection_id, workspace_id, next_due_at)
      values (${row!.id}, ${workspaceId}, now() + interval '10 years')`;
    return row!.id;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

test("Apple Ads' setup asks once before browser Back or a step link drops it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openWizard(page, workspaceId);
  await page.getByRole("link", { name: /Apple Ads/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  const clientId = page.getByLabel(
    locale === "de" ? "Client-ID" : "Client ID",
    { exact: true },
  );
  await clientId.fill("SEARCHADS.not-a-real-client");

  // Browser Back would drop the setup (it lives in its step): one question.
  await page.goBack();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText(common.leaveUnsaved);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(clientId).toHaveValue("SEARCHADS.not-a-real-client");

  // So would the Stepper's link back to choose.
  await stepper(page, t)
    .getByRole("link", { name: new RegExp(t.steps.choose) })
    .click();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(dialog).toHaveCount(0);
});

test("after the provider's sign-in, leaving the unsaved setup asks once, by the Stepper or browser Back", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const edit = (locale === "de" ? workspaceDe : workspaceEn).connections
    .edit as typeof workspaceEn.connections.edit;
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedPendingConnection(workspaceId);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await openWizard(page, workspaceId, `?connection=${connectionId}`);
  await expect(current(page, t)).toContainText(t.steps.pick);
  const name = page.getByLabel(edit.name, { exact: true });
  await name.fill("Railway production");

  const dialog = page.getByRole("alertdialog");
  await stepper(page, t)
    .getByRole("link", { name: new RegExp(t.steps.choose) })
    .click();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(current(page, t)).toContainText(t.steps.pick);
  await expect(name).toHaveValue("Railway production");

  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(name).toHaveValue("Railway production");
  await page.goBack();
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );
});

test("done for a source this page did not just create says how it stands", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  // An old link, with a count typed by hand.
  await openWizard(
    page,
    workspaceId,
    `?connection=${connectionId}&step=done&count=999`,
  );
  await expect(current(page, t)).toContainText(t.steps.done);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: fill(t.doneTitle, { name: "Marketing sites" }),
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      fill(t.doneDescriptionExisting, {
        name: "Marketing sites",
        connector: "Vercel",
      }),
    ),
  ).toBeVisible();
  // Its sync as it stands: not "started" by anyone here.
  await expect(page.getByText(t.syncWaiting)).toBeVisible();
  await expect(page.getByText(t.syncStarted)).toHaveCount(0);
  await expect(page.getByRole("link", { name: t.openSource })).toBeVisible();
});

test("choose keeps its search and category when the wizard's links return to it", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openWizard(page, workspaceId);
  const search = page.getByRole("searchbox", { name: t.searchLabel });
  await search.fill("Vercel");
  await expect(page).toHaveURL(/\?q=Vercel$/);

  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await page.getByRole("link", { name: t.back, exact: true }).click();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(search).toHaveValue("Vercel");
  await expect(page).toHaveURL(/[?&]q=Vercel(&|$)/);

  await page.getByRole("link", { name: /Vercel/ }).click();
  await stepper(page, t)
    .getByRole("link", { name: new RegExp(t.steps.choose) })
    .click();
  await expect(search).toHaveValue("Vercel");
  await expect(page.getByRole("link", { name: /Vercel/ })).toHaveCount(1);
});

test("a typed token, Back to choose, then Apple Ads typed: Back asks exactly once, Stay keeps both", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openWizard(page, workspaceId);
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");
  // Back to the wizard's first entry, with a typed draft: guarded there.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);

  await page.getByRole("link", { name: /Apple Ads/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  const clientId = page.getByLabel(
    locale === "de" ? "Client-ID" : "Client ID",
    { exact: true },
  );
  await clientId.fill("SEARCHADS.not-a-real-client");

  await page.goBack();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(current(page, t)).toContainText(t.steps.connect);
  await expect(clientId).toHaveValue("SEARCHADS.not-a-real-client");
  // The Vercel draft is still there too.
  await stepper(page, t)
    .getByRole("link", { name: new RegExp(t.steps.choose) })
    .click();
  await dialog.getByRole("button", { name: common.leave }).click();
  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(tokenField(page, locale)).toHaveValue("vercel_not_a_real_token");
});

test("after a confirmed step link, a typed draft still asks once at Back off the first entry", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await openWizard(page, workspaceId);
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");
  // Back on the wizard's first entry with a typed draft: guarded there.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await page.getByRole("link", { name: /Apple Ads/ }).click();
  await page
    .getByLabel(locale === "de" ? "Client-ID" : "Client ID", { exact: true })
    .fill("SEARCHADS.not-a-real-client");
  // Leaving the Apple Ads setup by the Stepper is confirmed.
  await stepper(page, t)
    .getByRole("link", { name: new RegExp(t.steps.choose) })
    .click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(dialog).toHaveCount(0);
  await expect(current(page, t)).toContainText(t.steps.choose);

  // The Vercel draft is still typed: Back walks the steps and, before it
  // would leave the wizard, asks once. It never leaves without asking.
  const sources = new RegExp(`/workspaces/${workspaceId}/sources$`);
  let asked = false;
  for (let i = 0; i < 5 && !asked; i++) {
    await page.goBack();
    // Either the question comes, or the step this Back landed on shows.
    asked = await dialog.waitFor({ state: "visible", timeout: 2_000 }).then(
      () => true,
      () => false,
    );
    expect(page.url()).not.toMatch(sources);
    if (!asked) await addSourceReady(page);
  }
  expect(asked).toBe(true);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await page.goBack();
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(sources);
});

test("a search typed while Back is guarded on choose: after Stay the URL and the box still agree, one question each time", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await openWizard(page, workspaceId);
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");
  // Back on the wizard's first entry with a typed draft: guarded there.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  const search = page.getByRole("searchbox", { name: t.searchLabel });
  await search.fill("Vercel");
  await expect(page).toHaveURL(/[?&]q=Vercel(&|$)/);

  const dialog = page.getByRole("alertdialog");
  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]q=Vercel(&|$)/);
  await expect(search).toHaveValue("Vercel");
  await expect(page.getByRole("link", { name: /Vercel/ })).toHaveCount(1);

  // Guarded still: the next Back asks again, once.
  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );
});

test("following a step from the guarded choose adds no history entry of its own", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await openWizard(page, workspaceId);
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  /** History's length once the page has had time to settle. */
  const settledLength = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) =>
          // An observation window: an arm and release would show here.
          setTimeout(() => resolve(window.history.length), 500),
        ),
    );
  const armed = await settledLength();

  // The guard's extra entry becomes Apple Ads' entry: no push of its own,
  // no arm and release behind it (which would leave a twin to go Forward
  // to).
  await page.getByRole("link", { name: /Apple Ads/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  expect(await settledLength()).toBe(armed);
});

// Entered by a link of the app (fix round 4). The journeys above open
// the wizard with a page load; a user comes by the Connected list's "Add
// source", or by done's "Add another source". Whether browser Back leaves
// the wizard must not depend on how it was entered, nor on when the
// router writes its URL into the history.

/** The Connected list's "Add source" (its header's, with an empty list too). */
const addSourceLink = (page: Page, locale: Locale) =>
  page.getByRole("link", { name: text(locale).list.addSource }).first();

/**
 * On the Connected list with the wizard's code loaded (it was open once),
 * so the next "Add source" can render the wizard at once. Two entries lie
 * below: the list, then the wizard's first visit.
 */
async function listAfterAVisit(
  page: Page,
  workspaceId: string,
  locale: Locale,
) {
  const sources = new RegExp(`/workspaces/${workspaceId}/sources$`);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await followToAddSource(page, addSourceLink(page, locale));
  await page.getByTestId("nav-sources").click();
  await expect(page).toHaveURL(sources);
  return sources;
}

for (const arrival of ["as the link loads it", "arriving whole"] as const) {
  test(`entered by the list's Add source (${arrival}): Back with a typed token asks once, Stay keeps it, Leave lands on the list`, async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const { t, common } = text(locale);
    const { workspaceId } = await startWorkspace(page, locale);
    if (arrival === "arriving whole") await addSourceArrivesWhole(page);
    const sources = await listAfterAVisit(page, workspaceId, locale);
    await followToAddSource(page, addSourceLink(page, locale));

    await page.getByRole("link", { name: /Vercel/ }).click();
    await tokenField(page, locale).fill("vercel_not_a_real_token");
    // Back between the steps loses nothing: no question.
    await page.goBack();
    await expect(current(page, t)).toContainText(t.steps.choose);
    await expect(page).toHaveURL(/\/connections\/new$/);
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toHaveCount(0);

    // Back would leave the wizard and the token: one question.
    await page.goBack();
    await expect(dialog).toHaveCount(1);
    await expect(dialog).toContainText(common.leaveUnsaved);
    await dialog.getByRole("button", { name: common.stay }).click();
    await expect(dialog).toHaveCount(0);
    // Page and URL agree, and the token is still there.
    await expect(page).toHaveURL(/\/connections\/new$/);
    await expect(current(page, t)).toContainText(t.steps.choose);
    await page.getByRole("link", { name: /Vercel/ }).click();
    await expect(tokenField(page, locale)).toHaveValue(
      "vercel_not_a_real_token",
    );
    await page.goBack();
    await expect(current(page, t)).toContainText(t.steps.choose);
    await expect(dialog).toHaveCount(0);

    // Back again, and once more while the question is open: still one
    // question, and the page stays.
    await page.goBack();
    await expect(dialog).toHaveCount(1);
    await page.evaluate(() => window.history.back());
    await expect(page).toHaveURL(/\/connections\/new$/);
    await expect(dialog).toHaveCount(1);
    await dialog.getByRole("button", { name: common.leave }).click();
    // The page before the wizard.
    await expect(page).toHaveURL(sources);
    await expect(dialog).toHaveCount(0);

    // Forward opens a new wizard: nothing typed, nothing to ask.
    await page.goForward();
    await expect(page).toHaveURL(/\/connections\/new$/);
    await addSourceReady(page);
    await expect(current(page, t)).toContainText(t.steps.choose);
    await page.goBack();
    await expect(page).toHaveURL(sources);
    await expect(dialog).toHaveCount(0);
  });
}

test("entered by the list's Add source with nothing typed: Back walks out without a question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  await addSourceArrivesWhole(page);
  const sources = await listAfterAVisit(page, workspaceId, locale);
  await followToAddSource(page, addSourceLink(page, locale));
  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await page.goBack();
  await expect(page).toHaveURL(sources);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("leaving by the menu from the guarded choose leaves no extra history entry behind", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sources = await listAfterAVisit(page, workspaceId, locale);
  await followToAddSource(page, addSourceLink(page, locale));
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");
  // Guarded on choose: the page stands on the guard's extra entry.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await page.getByTestId("nav-sources").click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(sources);

  // Back: the wizard's one entry (a new, clean wizard), then the list it
  // was entered from. A twin of the wizard's entry would show it twice.
  await page.goBack();
  await expect(page).toHaveURL(/\/connections\/new$/);
  await addSourceReady(page);
  await page.goBack();
  await expect(page).toHaveURL(sources);
  await expect(dialog).toHaveCount(0);
});

test("opened in a new tab, nothing below the wizard: Back asks once, Leave goes to the list", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  // A tab whose first entry is the wizard, as a bookmark opens it or the
  // provider's sign-in returns to it.
  const tab = await page.context().newPage();
  await openWizard(tab, workspaceId);
  await tab.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(tab, locale).fill("vercel_not_a_real_token");
  await tab.goBack();
  await expect(current(tab, t)).toContainText(t.steps.choose);
  const dialog = tab.getByRole("alertdialog");
  await expect(dialog).toHaveCount(0);

  await tab.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(tab).toHaveURL(/\/connections\/new$/);
  await tab.goBack();
  await expect(dialog).toHaveCount(1);
  // Nowhere to go back to: Leave is not a dead end.
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(tab).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/sources$`),
  );
  await expect(dialog).toHaveCount(0);
});

test("Add another source from done, then a typed token: Back shows done again, then asks once before it leaves", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const connectionId = await seedConnection(workspaceId);
  await addSourceArrivesWhole(page);
  const sources = new RegExp(`/workspaces/${workspaceId}/sources$`);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await openWizard(page, workspaceId, `?connection=${connectionId}&step=done`);
  const doneTitle = page.getByRole("heading", {
    level: 2,
    name: fill(t.doneTitle, { name: "Marketing sites" }),
  });
  await expect(doneTitle).toBeVisible();
  await followToAddSource(page, page.getByRole("link", { name: t.addAnother }));
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");

  const dialog = page.getByRole("alertdialog");
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  // Done lies below: the same wizard, which keeps the token. No question,
  // and done shows the source it was for.
  await page.goBack();
  await expect(page).toHaveURL(/[?&]step=done$/);
  await expect(doneTitle).toBeVisible();
  await expect(current(page, t)).toContainText(t.steps.done);
  await expect(dialog).toHaveCount(0);

  // Below done is the page before the wizard: one question.
  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.stay }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]step=done$/);
  await expect(doneTitle).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(sources);
});

test("after a reload on a later step, Back to choose and a new token: no question between the steps, one before leaving", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, common } = text(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sources = new RegExp(`/workspaces/${workspaceId}/sources$`);
  await gotoReady(page, `/workspaces/${workspaceId}/sources`);
  await followToAddSource(page, addSourceLink(page, locale));
  await page.getByRole("link", { name: /Vercel/ }).click();
  await expect(current(page, t)).toContainText(t.steps.connect);
  await page.reload();
  await addSourceReady(page);
  // The wizard's entries are one document again: Back is still a step.
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(page).toHaveURL(/\/connections\/new$/);
  await page.getByRole("link", { name: /Vercel/ }).click();
  await tokenField(page, locale).fill("vercel_not_a_real_token");

  const dialog = page.getByRole("alertdialog");
  await page.goBack();
  await expect(current(page, t)).toContainText(t.steps.choose);
  await expect(dialog).toHaveCount(0);
  await page.goBack();
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: common.leave }).click();
  await expect(page).toHaveURL(sources);
});
