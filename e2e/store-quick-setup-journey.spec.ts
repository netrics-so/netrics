import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import {
  appPortfolioHref,
  installedAppPortfolioHref,
  templatesHref,
} from "../apps/web/src/lib/build-links.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { pairScreen } from "./support/pairing.ts";
import { gotoReady, openPage } from "./support/ready.ts";
import { startWorkspace } from "./support/session.ts";
import { expectNoHorizontalOverflow } from "./visual/variants.ts";
import { PRESS_SETTLE_MS } from "../apps/web/src/lib/press-gate.ts";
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
 * English and German: the installed page's Products tab suggests the apps
 * of the same name in both stores, ticked, and one Save links them; the
 * header then offers the update, which asks about the old app slides
 * once each, with their widgets, and "Remove all suggested" decides them;
 * applying makes the updated copy at once (nothing to publish), and one
 * swap puts it on the screen.
 * The copy keeps the dashboard's name; the original is archived under a
 * dated one.
 */
test("links the same app across stores and updates the screens in a few clicks", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { installedPortfolio: p, storeUpdate: u } = catalog(locale);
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

  // 1. The installed page's Products tab suggests Focus in both stores,
  // ticked: one Save.
  await openPage(
    page,
    installedAppPortfolioHref(workspaceId, requestId, "products"),
  );
  const suggestion = page.getByRole("checkbox", {
    name: new RegExp(
      `^${escape(fill(p.products.suggestion, { name: "Focus" }))}`,
    ),
  });
  await expect(suggestion).toBeChecked();
  await expect(page.getByText("Notes")).toHaveCount(0);
  // While the link saves (held here), Save is busy and sends nothing more.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const linksRoute = `**/installs/${requestId}/links`;
  let sent = 0;
  await page.route(linksRoute, async (route) => {
    sent += 1;
    await held;
    await route.continue();
  });
  const save = page.getByRole("button", { name: p.products.save });
  await hydrated(save);
  // Save at the start of the row, as on the Apps and Identity tabs.
  const saveBox = await save.boundingBox();
  const textBox = await page.getByText(p.products.description).boundingBox();
  expect(Math.abs(saveBox!.x - textBox!.x)).toBeLessThan(1);
  await save.click();
  await expect(
    page.getByRole("button", { name: p.products.saving }),
  ).toBeDisabled();
  release();
  await expect(
    page.getByRole("status").filter({ hasText: p.products.saved }),
  ).toBeVisible();
  await page.unroute(linksRoute);
  expect(sent).toBe(1);
  // Linked now: a product to keep, no suggestion left.
  await expect(page.getByRole("checkbox", { name: /^Focus/ })).toBeChecked();
  await expect(suggestion).toHaveCount(0);

  // 2. The update for the linked apps, from the page's header: the old
  // app slides go, each one decided with its widgets; "Remove all
  // suggested" decides them all.
  await page.getByRole("link", { name: u.actions.review }).click();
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
  await openPage(page, `/workspaces/${workspaceId}/dashboards/${copyId}`);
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
  await openPage(
    page,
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
  await openPage(page, `/workspaces/${workspaceId}/dashboards`);
  const grid = page.getByRole("list", { name: dashboardsPage.list });
  await expect(grid.getByText("App portfolio", { exact: true })).toHaveCount(2);
  await expect(grid.getByText(u.copyChip, { exact: true })).toHaveCount(1);
});

// ─── The install wizard (stage 3, plan Task 22) ───────────────────────────

const url = (path: string) => `${ORIGIN}${path}`;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A workspace with two store sources and their apps, and the wizard. */
async function openWizard(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  await seedApps(workspaceId, [
    { connector: "apple", id: "1001", name: "Focus" },
    { connector: "play", id: "com.focus", name: "Focus" },
    { connector: "apple", id: "1002", name: "Notes" },
  ]);
  const i = catalog(locale).storeInstall;
  const base = appPortfolioHref(workspaceId);
  const continueButton = page.getByRole("button", {
    name: i.footer.continue,
    exact: true,
  });
  await gotoReady(page, base, continueButton);
  await expect(
    page.getByRole("heading", { level: 1, name: i.title }),
  ).toBeVisible();
  const stepper = page.getByRole("navigation", { name: i.stepper.label });
  return {
    workspaceId,
    i,
    base,
    continueButton,
    stepper,
    name: page.getByRole("textbox", { name: i.sources.name }),
    source: (name: string) =>
      page.getByRole("checkbox", { name: new RegExp(`^${escape(name)}`) }),
    /** The step in the URL and rendered: the next press is on it. */
    atStep: async (step: string) => {
      await expect(page).toHaveURL(url(`${base}?step=${step}`));
      await expect(page.getByTestId("store-install")).toHaveAttribute(
        "data-step",
        step,
      );
      // The person reads the step before its action (usePressGate).
      if (step === "products" || step === "review")
        await page.waitForTimeout(PRESS_SETTLE_MS);
    },
  };
}

test("the install wizard walks Sources, Scope, Products, Review and Done by its footer, each step in ?step=", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const w = await openWizard(page, locale);
  const { i } = w;
  // From Templates, as a person comes.
  await gotoReady(page, templatesHref(w.workspaceId));
  await gotoReady(page, w.base, w.continueButton);
  // Exactly one level-1 heading, the wizard's; the step is a level 2.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(
    page.getByRole("heading", { level: 2, name: i.sources.title }),
  ).toBeVisible();
  // Sources: both ready sources are chosen; a name is suggested.
  await expect(w.source("Apple team")).toBeChecked();
  await expect(w.source("Play account")).toBeChecked();
  await w.name.fill("My apps");
  await w.continueButton.click();

  await w.atStep("scope");
  await expect(
    page.getByRole("radio", {
      name: new RegExp(`^${escape(i.scope.portfolio)}`),
    }),
  ).toBeChecked();
  await w.continueButton.click();

  await w.atStep("products");
  // The suggestion links Focus in both stores at once.
  await page
    .getByRole("button", {
      name: fill(i.products.suggestion, { name: "Focus" }),
    })
    .click();
  await expect(
    page.getByRole("textbox", { name: i.products.name }),
  ).toHaveValue("Focus");
  await w.continueButton.click();

  await w.atStep("review");
  await expect(page.getByText("My apps", { exact: true })).toBeVisible();
  await expect(page.getByText(i.review.createsScreens)).toBeVisible();
  const create = page.getByRole("button", { name: i.footer.create });
  // One request, however often it is pressed.
  let requests = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/dashboard-templates/stores")
    )
      requests += 1;
  });
  await create.dblclick();

  await w.atStep("done");
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: fill(i.done.title, { name: "My apps" }),
    }),
  ).toBeVisible();
  expect(requests).toBe(1);
  const done = page.getByRole("heading", {
    level: 2,
    name: fill(i.done.title, { name: "My apps" }),
  });
  const doneShown = async () => {
    await expect(done).toBeVisible();
    await expect(create).toHaveCount(0);
  };

  // The session keeps it: a reload on Done shows Done, never the install,
  // and the URL stays on Done (no step is written before it is known).
  await page.reload();
  await doneShown();
  await expect(page).toHaveURL(url(`${w.base}?step=done`));
  // So does a link to any step.
  await gotoReady(page, `${w.base}?step=sources`);
  await doneShown();
  await page.goBack();
  await doneShown();
  // Back from the new dashboard: Done again, and one more Back leaves the
  // wizard, past every step, to Templates (where the person came from).
  await page.getByRole("link", { name: i.done.open }).click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${w.workspaceId}/dashboards/[0-9a-f-]{36}$`),
  );
  await page.goBack();
  await doneShown();
  await expect(page).toHaveURL(url(`${w.base}?step=done`));
  await hydrated(page.getByRole("link", { name: i.done.open }));
  await page.goBack();
  await expect(page).toHaveURL(url(templatesHref(w.workspaceId)));
  expect(requests).toBe(1);

  // Install another: a new wizard from Sources, the made one forgotten.
  await gotoReady(page, w.base);
  await doneShown();
  await page.getByRole("button", { name: i.done.another }).click();
  await w.atStep("sources");
  await expect(w.name).toHaveValue(catalog(locale).storeTemplate.defaultName);
  expect(requests).toBe(1);
});

test("a second press of the same gesture never acts on the next step", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const w = await openWizard(page, locale);
  const { i } = w;
  let requests = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/dashboard-templates/stores")
    )
      requests += 1;
  });
  // A double click on Continue: one step, not two.
  await w.continueButton.dblclick();
  await w.atStep("scope");
  await page.waitForTimeout(300);
  await w.atStep("scope");
  // A held Enter: one step too.
  await w.continueButton.focus();
  for (let n = 0; n < 6; n++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await w.atStep("products");
  await page.waitForTimeout(300);
  await w.atStep("products");
  // A double click on the last Continue lands on Create: it does not
  // install.
  await w.continueButton.dblclick();
  await w.atStep("review");
  await page.waitForTimeout(500);
  await w.atStep("review");
  expect(requests).toBe(0);
  await expect(
    page.getByRole("button", { name: i.footer.create }),
  ).toBeEnabled();
});

test("a reload on Products keeps the chosen sources or steps back, never ahead", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const w = await openWizard(page, locale);
  await w.source("Play account").uncheck();
  await w.continueButton.click();
  await w.atStep("scope");
  await w.continueButton.click();
  await w.atStep("products");
  await page.reload();
  // The choices lived in memory: it starts again at Sources, and says so
  // in the URL.
  await hydrated(w.continueButton);
  await w.atStep("sources");
  await expect(
    page.getByRole("heading", { level: 2, name: w.i.sources.title }),
  ).toBeVisible();
  // A step typed ahead of what is filled in steps back as well.
  await gotoReady(page, `${w.base}?step=review`, w.continueButton);
  await w.atStep("sources");
  await gotoReady(page, `${w.base}?step=nope`, w.continueButton);
  await w.atStep("sources");
});

test("a done step in the Stepper is a link back, an upcoming one is not", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const w = await openWizard(page, locale);
  const { i } = w;
  const step = (name: string) => new RegExp(`^${escape(name)}`);
  await w.name.fill("Kept");
  for (const next of ["scope", "products", "review"]) {
    await w.continueButton.click();
    await w.atStep(next);
  }
  for (const done of [
    i.stepper.steps.sources,
    i.stepper.steps.scope,
    i.stepper.steps.products,
  ])
    await expect(
      w.stepper.getByRole("link", { name: step(done) }),
    ).toBeVisible();
  await expect(
    w.stepper.getByRole("link", { name: step(i.stepper.steps.review) }),
  ).toHaveCount(0);
  await expect(
    w.stepper.getByRole("link", { name: step(i.stepper.steps.done) }),
  ).toHaveCount(0);
  await expect(w.stepper.getByText(i.stepper.steps.done)).toBeVisible();
  // Back to Sources by its link: every choice is kept.
  await w.stepper
    .getByRole("link", { name: step(i.stepper.steps.sources) })
    .click();
  await w.atStep("sources");
  await expect(w.name).toHaveValue("Kept");
  await expect(w.name).not.toBeFocused();
});

test("a changed name, then Back to Templates: the leave question", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const common = (locale === "de" ? commonDe : commonEn).common;
  const w = await openWizard(page, locale);
  // Untouched, leaving asks nothing: start from Templates.
  await gotoReady(page, templatesHref(w.workspaceId));
  await gotoReady(page, w.base, w.continueButton);
  await w.name.fill("Unsaved");
  await w.continueButton.click();
  await w.atStep("scope");
  // Back between steps keeps the work and asks nothing.
  await page.goBack();
  await expect(page).toHaveURL(url(w.base));
  await expect(w.name).toHaveValue("Unsaved");
  const question = page.getByRole("alertdialog", {
    name: common.leaveUnsaved,
  });
  await expect(question).toHaveCount(0);
  // The way out asks: Stay keeps everything.
  await page.getByRole("link", { name: w.i.back }).click();
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: common.stay, exact: true })
    .click();
  await expect(w.name).toHaveValue("Unsaved");
  await expect(page).toHaveURL(url(w.base));
  // Browser Back from the wizard asks too; Leave goes to Templates.
  await page.goBack();
  await expect(question).toBeVisible();
  await question
    .getByRole("button", { name: common.leave, exact: true })
    .click();
  await expect(page).toHaveURL(url(templatesHref(w.workspaceId)));
});

test('the German Stepper at 375 px shows "Schritt 2 von 5" without overflow', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  await page.setViewportSize({ width: 375, height: 760 });
  const w = await openWizard(page, locale);
  await w.continueButton.click();
  await w.atStep("scope");
  await expect(
    w.stepper.getByText(fill(w.i.stepper.compact, { current: 2, total: 5 })),
  ).toBeVisible();
  if (locale === "de")
    await expect(w.stepper.getByText("Schritt 2 von 5")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // A phone's footer buttons are 44 px high.
  const box = await w.continueButton.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});
