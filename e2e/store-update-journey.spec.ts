import { expect, test } from "@playwright/test";
import { dashboardsDe } from "../apps/web/src/messages/dashboards/de.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dashboardsEn } from "../apps/web/src/messages/dashboards/en.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { pairScreen } from "./support/pairing.ts";
import { startWorkspace } from "./support/session.ts";
import {
  finishUpdate,
  installWithUpdate,
  OLD_MEASURE_NAME,
  publishedMeasureName,
} from "./support/store-template.ts";

/** One branch of a `{count, plural, …}` message, e.g. `=0`. */
const pluralBranch = (message: string, branch: string) =>
  // A branch may hold `{name}` placeholders, one level deep.
  new RegExp(`${branch} \\{((?:[^{}]|\\{[^{}]*\\})*)\\}`).exec(message)![1]!;

const updateLabels = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn)
    .storeUpdate as (typeof dashboardsEn)["storeUpdate"];
const listLabels = (locale: Locale) =>
  (locale === "de" ? dashboardsDe : dashboardsEn)
    .dashboardsPage as (typeof dashboardsEn)["dashboardsPage"];

/**
 * Template updates (11E) in the browser, in English and in German: the
 * template's dashboard says "Update available"; the customer reviews the
 * update, decides the one conflict (nothing is decided for them), applies
 * it as drafts, publishes the model draft in data settings through the
 * impact confirmation, creates the updated copy, swaps it onto the screens
 * (the original is archived) and switches back.
 */
test("a customer reviews and applies a store-template update", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const u = updateLabels(locale),
    listT = listLabels(locale),
    data = labels(locale),
    { stay, leave } = (locale === "de" ? commonDe : commonEn).common;
  const name = "App portfolio";

  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, dashboardId, modelId } = await installWithUpdate(
    page,
    workspaceId,
  );
  const updatePath = `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`;
  // A paired screen shows the original throughout, until the swap.
  const servedOnLobby = await pairScreen(page, workspaceId, {
    name: "Lobby",
    dashboardId,
  });
  expect(await servedOnLobby()).toBe(dashboardId);
  const titles = async (id: string) => {
    const response = await page.request.get(
      `/v1/workspaces/${workspaceId}/dashboards/${id}`,
    );
    expect(response.status()).toBe(200);
    const body = (await response.json()) as {
      dashboard: { slides: { widgets: { title: string | null }[] }[] };
    };
    return body.dashboard.slides.flatMap((slide) =>
      slide.widgets.map((widget) => widget.title),
    );
  };
  const originalTitles = await titles(dashboardId);
  expect(originalTitles).toEqual(
    expect.arrayContaining(["My downloads", "Proceeds (v0)"]),
  );
  /** Nothing the customer's screens or dashboards use has changed yet. */
  const nothingChangedYet = async () => {
    expect(await publishedMeasureName(workspaceId, modelId)).toBe(
      OLD_MEASURE_NAME,
    );
    expect(await titles(dashboardId)).toEqual(originalTitles);
    expect(await servedOnLobby()).toBe(dashboardId);
  };
  // Swaps ask first, in the app's dialog (never a native one, #625); the
  // questions name the screens.
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  /** Answers the app's question with its confirm button; returns its text. */
  const confirmIn = async (confirm: string) => {
    const question = page.getByRole("dialog");
    await expect(question).toBeVisible();
    // The question's text is its description (aria-describedby).
    await expect(question).toHaveAttribute("aria-describedby", /.+/);
    const text = await question.evaluate(
      (element) =>
        document.getElementById(element.getAttribute("aria-describedby")!)
          ?.textContent ?? null,
    );
    expect(text, "the question has no description").not.toBeNull();
    await question.getByRole("button", { name: confirm, exact: true }).click();
    await expect(question).toBeHidden();
    return text;
  };

  // 1. The dashboard's card says an update is available; Review update in
  // its menu opens it.
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const card = page.getByRole("article", { name, exact: true });
  await expect(card.getByText(u.badge, { exact: true })).toBeVisible();
  await card
    .getByRole("button", { name: fill(listT.menuLabel, { name }) })
    .click();
  await page.getByRole("menuitem", { name: listT.menu.review }).click();
  await expect(page).toHaveURL(updatePath);
  await expect(
    page.getByRole("heading", { level: 1, name: fill(u.title, { name }) }),
  ).toBeVisible();

  // 2. Review, in the update's frame: its step is the update's state on
  // the server, so the Stepper marks Review current, links nothing, and
  // the URL has no ?step=; a reload shows the same step.
  const stepper = page.getByRole("navigation", { name: u.stepper.label });
  const currentStep = stepper.locator('[aria-current="step"]');
  await expect(currentStep).toContainText(u.stepper.review);
  await expect(stepper.getByRole("link")).toHaveCount(0);
  await page.reload();
  await expect(page).toHaveURL(updatePath);
  await expect(currentStep).toContainText(u.stepper.review);
  await expect(stepper.getByRole("link")).toHaveCount(0);
  // At 1280 px the Stepper keeps to the step's column, every name whole
  // (German has the longest).
  await page.setViewportSize({ width: 1280, height: 800 });
  const stepperWidth = (await stepper.boundingBox())!.width;
  expect(stepperWidth).toBeGreaterThan(600);
  expect(stepperWidth).toBeLessThanOrEqual(720);
  for (const step of await stepper.getByRole("listitem").all())
    expect(
      await step.evaluate((item) =>
        // A name cut short ends in an ellipsis (the package's Truncate).
        [item, ...item.querySelectorAll("*")].some(
          (element) =>
            getComputedStyle(element).textOverflow === "ellipsis" &&
            element.scrollWidth > element.clientWidth + 1,
        ),
      ),
      `cut: ${await step.textContent()}`,
    ).toBe(false);

  // Each record says in a line what the template changes; the item list
  // is behind a disclosure. The conflict waits for the choice.
  await expect(
    page.getByText(
      fill(u.changes.fromTemplate, {
        changes: pluralBranch(u.changes.measure.changed, "one").replace(
          "#",
          "1",
        ),
      }),
    ),
  ).toBeVisible();
  // A disclosure's summary has no role of its own: found by its text.
  const details = page
    .getByText(fill(u.changes.details, { count: "1" }), { exact: true })
    .first();
  // Closed: its lines are hidden until it is opened.
  const detailLine = page
    .getByRole("listitem")
    .filter({ hasText: new RegExp(` · ${u.change.changed}$`) })
    .first();
  await expect(detailLine).toBeHidden();
  await hydrated(details);
  await details.click();
  await expect(detailLine).toBeVisible();
  await details.click();
  await expect(detailLine).toBeHidden();
  await expect(
    page.getByRole("heading", { name: u.groups.choose }),
  ).toBeVisible();
  await expect(page.getByText(u.why.both).first()).toBeVisible();
  const apply = page.getByRole("button", { name: u.apply });
  await expect(apply).toBeDisabled();
  for (const radio of await page.getByRole("radio").all())
    await expect(radio).not.toBeChecked();
  // "Before you continue" names the missing decision; its link moves the
  // focus to the decision's radio group.
  const issues = page.getByRole("group", { name: u.issues.title });
  const missing = issues.getByRole("link");
  await expect(missing).toHaveCount(1);
  await hydrated(missing);
  await missing.click();
  const focused = page.locator(":focus");
  await expect(focused).toHaveRole("radio");
  await expect(
    page.getByRole("radiogroup").filter({ has: focused }),
  ).toHaveCount(1);
  await expect(page).toHaveURL(updatePath);
  for (const choice of await page
    .getByRole("radio", { name: u.useTemplate })
    .all())
    await choice.check();
  for (const removal of await page
    .getByRole("radio", { name: u.keep, exact: true })
    .all())
    await removal.check();
  await expect(issues).toHaveCount(0);
  // Decided and not applied: leaving asks, by the back link and by the
  // browser's Back; Stay keeps every choice.
  const decided = page.getByRole("radio", { checked: true });
  const choices = await decided.count();
  expect(choices).toBeGreaterThan(0);
  for (const leave of [
    () => page.getByRole("link", { name: u.back }).click(),
    () => page.goBack(),
  ]) {
    await leave();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: stay, exact: true }).click();
    await expect(ask).toBeHidden();
    await expect(page).toHaveURL(updatePath);
    await expect(decided).toHaveCount(choices);
  }
  // Leave goes back past the page (it pushes no states of its own) to the
  // Dashboards list it was opened from; the decisions are gone.
  await page.goBack();
  const leaving = page.getByRole("alertdialog");
  await leaving.getByRole("button", { name: leave, exact: true }).click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}/dashboards`);
  await page.goto(updatePath);
  await expect(issues.getByRole("link")).toHaveCount(1);
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  for (const choice of await page
    .getByRole("radio", { name: u.useTemplate })
    .all())
    await choice.check();
  for (const removal of await page
    .getByRole("radio", { name: u.keep, exact: true })
    .all())
    await removal.check();
  await expect(issues).toHaveCount(0);
  await expect(apply).toBeEnabled();
  await apply.click();
  // Applied: focus moves to the progress, and a notice says what
  // happened; the Stepper stands on Publish.
  await expect(
    page.getByRole("status").filter({ hasText: u.done.applied }),
  ).toBeVisible();
  const progress = page.getByRole("region", { name: u.steps.label });
  await expect(progress).toBeFocused();
  await expect(currentStep).toContainText(u.stepper.publish);
  // Drafts only: the published model and the dashboard are as they were.
  await nothingChangedYet();

  // 3. The model draft is published in data settings, impact first. The
  // drafts are a table in publishing order, each row a link to its draft.
  const publishStep = page.getByRole("region", { name: u.steps.publish });
  const drafts = publishStep.getByRole("table", {
    name: u.progress.draftsLabel,
  });
  await expect(drafts.getByText(u.progress.draft)).toBeVisible();
  // The dashboard's card says what its screens show and what comes next.
  const dashboardCard = page.getByRole("region", { name, exact: true });
  await expect(dashboardCard.getByText(u.progress.liveOriginal)).toBeVisible();
  const createCopy = dashboardCard.getByRole("button", {
    name: u.progress.createCopy,
  });
  // Disabled with its reason: the copy shows published data only.
  await expect(createCopy).toHaveAttribute("aria-disabled", "true");
  await expect(createCopy).toHaveAccessibleDescription(u.progress.copyWaiting);
  await hydrated(drafts.getByRole("link").first());
  await drafts.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/data\?model=/);
  // The normal flow: preview the draft, then publish it. Store measures
  // keep stores separate; the editor already groups the preview by Store,
  // and only by Store (#603), so nothing needs choosing.
  const groupBy = page.getByRole("group", { name: data.groupBy });
  await expect(
    groupBy.getByRole("checkbox", { name: "Store", exact: true }),
  ).toBeChecked();
  await expect(groupBy.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await page
    .getByRole("region", { name: data.preview, exact: true })
    .getByRole("button", { name: data.preview, exact: true })
    .click();
  const publish = page.getByRole("button", { name: data.publish, exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: data.impact.confirm, exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: data.publishedNotice }),
  ).toBeVisible();
  expect(await publishedMeasureName(workspaceId, modelId)).not.toBe(
    OLD_MEASURE_NAME,
  );

  // 4. Back on the update: the copy is made from the published data.
  await page.goto(updatePath);
  await expect(drafts.getByText(u.progress.published)).toBeVisible();
  await expect(currentStep).toContainText(u.stepper.copy);
  await hydrated(createCopy);
  await expect(createCopy).not.toHaveAttribute("aria-disabled", "true");
  await expect(createCopy).toBeEnabled();
  await createCopy.click();
  await expect(
    page.getByRole("status").filter({ hasText: u.done.copy }),
  ).toBeVisible();
  await expect(progress).toBeFocused();
  // Comparing and switching are one stretch: the Stepper stands on Switch.
  await expect(currentStep).toContainText(u.stepper.switch);
  const openCopy = dashboardCard.getByRole("link", {
    name: u.progress.openCopy,
  });
  await expect(
    dashboardCard.getByRole("link", { name: u.progress.openOriginal }),
  ).toHaveAttribute(
    "href",
    `/workspaces/${workspaceId}/dashboards/${dashboardId}`,
  );
  await expect(openCopy).toBeVisible();
  const copyHref = await openCopy.getAttribute("href");
  const copyId = copyHref!.split("/").at(-2)!;
  expect(copyId).not.toBe(dashboardId);
  // The copy has the template's titles; the original and the screen are
  // untouched.
  expect(await titles(copyId)).not.toContain("My downloads");
  expect(await titles(copyId)).not.toContain("Proceeds (v0)");
  expect(await titles(dashboardId)).toEqual(originalTitles);
  expect(await servedOnLobby()).toBe(dashboardId);

  // 5. Compare in Studio: the copy says what it is.
  await openCopy.click();
  await expect(
    page.getByText(u.studioCopy.split(".")[0]!, { exact: false }),
  ).toBeVisible();
  await page.goto(updatePath);

  // 6. Swap onto the screens, after a question naming them.
  await expect(
    page.getByText(
      pluralBranch(u.progress.screens, "one")
        .replace("#", "1")
        .replace("{screens}", "Lobby"),
    ),
  ).toBeVisible();
  const switchOne = pluralBranch(u.progress.switchScreens, "one").replace(
    "#",
    "1",
  );
  const switchScreens = dashboardCard.getByRole("button", {
    name: switchOne,
  });
  await hydrated(switchScreens);
  await switchScreens.click();
  // The question's confirm button repeats the button that asked.
  expect(await confirmIn(switchOne)).toContain(
    pluralBranch(u.progress.confirmSwap, "one")
      .replace("#", "1")
      .replace("{screens}", "Lobby"),
  );
  await expect(
    page.getByRole("status").filter({ hasText: u.done.swap }),
  ).toBeVisible();
  await expect(dashboardCard.getByText(u.progress.swapped)).toBeVisible();
  // Finished: every step done, and the update says so with its way out.
  const done = page.getByRole("region", { name: u.progress.doneTitle });
  await expect(done.getByText(u.progress.doneOnScreens)).toBeVisible();
  await expect(
    done.getByRole("link", { name: u.progress.closeUpdate }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/dashboards`);
  await expect(currentStep).toHaveCount(0);
  await expect(
    stepper.getByText(u.stepper.finished, { exact: true }),
  ).toBeAttached();
  expect(await servedOnLobby()).toBe(copyId);

  // The archived original opens read-only, never in the Studio.
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/${dashboardId}`,
  );
  await expect(page.getByText(u.studioArchived)).toBeVisible();

  // 7. The original is archived: not in the grid, under its own tile,
  // with a dated name; the copy on the screens keeps the name (#783).
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const grid = page.getByRole("list", { name: listT.list });
  await expect(grid.getByText(name, { exact: true })).toHaveCount(1);
  await page
    .getByRole("group", { name: listT.tilesLabel })
    .getByRole("button", { name: new RegExp(`^${listT.tiles.archived}`) })
    .click();
  const archivedName = new RegExp(
    `^${name} \\((?:archived|archiviert) \\d{4}-\\d{2}-\\d{2}\\)$`,
  );
  const archived = grid.getByRole("article", { name: archivedName });
  await expect(archived).toBeVisible();
  await expect(grid.getByRole("article")).toHaveCount(1);
  await archived.getByRole("button", { name: /./ }).click();
  // Opened read-only from its menu, or back to its update.
  await expect(page.getByRole("menuitem")).toHaveText([
    listT.menu.open,
    listT.menu.switchBack,
  ]);
  await page.getByRole("menuitem", { name: listT.menu.switchBack }).click();
  await expect(page).toHaveURL(updatePath);

  // 8. Switch back: the original returns, the update is offered again.
  const switchBack = page.getByRole("button", { name: u.progress.switchBack });
  await hydrated(switchBack);
  await switchBack.click();
  expect(await confirmIn(u.progress.switchBack)).toContain(
    pluralBranch(u.progress.confirmSwapBack, "one")
      .replace("#", "1")
      .replace("{screens}", "Lobby"),
  );
  await expect(
    page.getByRole("status").filter({ hasText: u.done.swapBack }),
  ).toBeVisible();
  // The update is reviewed anew; the switched-back one waits below it,
  // behind a disclosure (#783).
  await expect(page.getByRole("button", { name: u.apply })).toBeVisible();
  const previous = page.getByText(u.previousUpdate, { exact: true });
  await expect(page.getByText(u.progress.switchedBack)).toBeHidden();
  await previous.click();
  await expect(page.getByText(u.progress.switchedBack)).toBeVisible();
  expect(await servedOnLobby()).toBe(dashboardId);
  await expect(
    page.getByRole("button", { name: u.progress.swapAgain }),
  ).toBeVisible();
  const list = await page.request.get(
    `/v1/workspaces/${workspaceId}/dashboards`,
  );
  const { dashboards } = (await list.json()) as {
    dashboards: { id: string }[];
  };
  expect(dashboards.map((d) => d.id)).toContain(dashboardId);
  expect(dashboards.map((d) => d.id)).not.toContain(copyId);
  // The archived copy is read-only too, and says why.
  await expect(
    page.getByRole("link", { name: u.progress.viewArchivedCopy }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/dashboards/${copyId}`);
  await page.goto(`/workspaces/${workspaceId}/dashboards/${copyId}/studio`);
  await expect(page).toHaveURL(
    `/workspaces/${workspaceId}/dashboards/${copyId}`,
  );
  await expect(page.getByText(u.studioArchivedCopy)).toBeVisible();
});

/**
 * An update that changes data only (#625, #626): once its draft is
 * published it is finished and stays finished, also after an input of the
 * model is published again; no empty update is offered afterwards (no
 * badge, no data banner, no review), and stopping an update asks in the
 * app's dialog.
 */
test("a data-only update finishes and offers nothing empty afterwards", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const u = updateLabels(locale);
  const name = "App portfolio";
  page.on("dialog", (dialog) => {
    throw new Error(`native dialog: ${dialog.message()}`);
  });
  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId, modelId } = await installWithUpdate(page, workspaceId, {
    dashboard: false,
  });
  const updatePath = `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`;
  const api = `/v1/workspaces/${workspaceId}`;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, {
      headers: { origin: ORIGIN },
      data,
    });
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json()) as Record<string, unknown>;
  };
  const install = async () => {
    const response = await page.request.get(
      `${api}/dashboard-templates/stores/installs`,
    );
    expect(response.status()).toBe(200);
    const { installs } = (await response.json()) as {
      installs: {
        requestId: string;
        updateAvailable: boolean;
        openUpdate: unknown;
        preparationIds: string[];
      }[];
    };
    return installs.find((candidate) => candidate.requestId === requestId)!;
  };

  // Review and apply: one record, summarised.
  await page.goto(updatePath);
  await expect(
    page.getByText(
      fill(u.changes.fromTemplate, {
        changes: pluralBranch(u.changes.measure.changed, "one").replace(
          "#",
          "1",
        ),
      }),
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: u.apply }).click();
  await expect(
    page.getByRole("status").filter({ hasText: u.done.applied }),
  ).toBeVisible();
  await expect(page.getByText(u.progress.noDashboards)).toBeVisible();

  // Stopping asks in the app's dialog; cancelling keeps the update.
  await page.getByRole("button", { name: u.progress.close }).click();
  const question = page.getByRole("dialog");
  await expect(question).toBeVisible();
  await expect(
    question.getByRole("heading", { name: u.confirm.closeTitle }),
  ).toBeVisible();
  await question
    .getByRole("button", { name: u.confirm.cancel, exact: true })
    .click();
  await expect(question).toBeHidden();
  expect((await install()).openUpdate).not.toBeNull();

  // The model draft is published: the update is finished.
  const readModel = async () => {
    const response = await page.request.get(`${api}/data/models/${modelId}`);
    expect(response.status()).toBe(200);
    return ((await response.json()) as { model: { version: number } }).model;
  };
  await post(`/data/models/${modelId}/publish`, {
    version: (await readModel()).version,
  });
  await page.goto(updatePath);
  await expect(page.getByText(u.upToDate)).toBeVisible();
  await expect(page.getByRole("button", { name: u.apply })).toHaveCount(0);

  // An input of the model is published again, for another reason: the
  // finished update stays finished and nothing is offered.
  const [preparationId] = (await install()).preparationIds;
  const prepared = await page.request.get(
    `${api}/data/preparations/${preparationId}`,
  );
  const { preparation } = (await prepared.json()) as {
    preparation: { name: string; graph: unknown; version: number };
  };
  const saved = (await (
    await page.request.put(`${api}/data/preparations/${preparationId}`, {
      headers: { origin: ORIGIN },
      data: {
        name: `${preparation.name} (renamed)`,
        graph: preparation.graph,
        version: preparation.version,
      },
    })
  ).json()) as { preparation: { version: number } };
  await post(`/data/preparations/${preparationId}/publish`, {
    version: saved.preparation.version,
  });
  expect(await install()).toMatchObject({
    updateAvailable: false,
    openUpdate: null,
  });
  await page.goto(updatePath);
  await expect(page.getByText(u.upToDate)).toBeVisible();
  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const card = page.getByRole("article", { name, exact: true });
  await expect(card).toBeVisible();
  await expect(card.getByText(u.badge, { exact: true })).toHaveCount(0);
  await page.goto(`/workspaces/${workspaceId}/data`);
  await expect(
    page.getByRole("region", { name: fill(u.dataBanner, { name }) }),
  ).toHaveCount(0);
});

/**
 * "Publish all in order" publishes once, however often its confirmation
 * is pressed: a double click on Publish sends one request, and the
 * drafts table then shows every draft published.
 */
test("Publish clicked twice publishes once", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const u = updateLabels(locale),
    data = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const { requestId } = await installWithUpdate(page, workspaceId);
  await finishUpdate(page, workspaceId, requestId, { stopBefore: "publish" });
  const published: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/updates\/[^/]+\/publish$/.test(request.url())
    )
      published.push(request.url());
  });
  await page.goto(
    `/workspaces/${workspaceId}/dashboards/stores/updates/${requestId}`,
  );
  const stepper = page.getByRole("navigation", { name: u.stepper.label });
  await expect(stepper.locator('[aria-current="step"]')).toContainText(
    u.stepper.publish,
  );
  const publishAll = page.getByRole("button", { name: u.progress.publishAll });
  await hydrated(publishAll);
  await publishAll.click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", {
    name: data.impact.confirm,
    exact: true,
  });
  await expect(confirm).toBeEnabled();
  await confirm.dblclick();
  await expect(dialog).toBeHidden();
  const drafts = page
    .getByRole("region", { name: u.steps.publish })
    .getByRole("table", { name: u.progress.draftsLabel });
  await expect(drafts.getByText(u.progress.draft)).toHaveCount(0);
  await expect(drafts.getByText(u.progress.published).first()).toBeVisible();
  expect(published).toHaveLength(1);
});
