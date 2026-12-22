import { expect, test, type Page } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";

import { THEME_COOKIE } from "../apps/web/src/lib/preference-cookies.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu } from "./fixtures/journey.ts";
import { createModel } from "./support/api.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, projectLabels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { choose } from "./support/select.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  chooseProject,
  openWorkspaceSwitcher,
  workspaceSwitcher,
} from "./support/switcher.ts";
import { becomeViewer } from "./support/viewer.ts";
import {
  expectNoA11yViolations,
  expectNoHorizontalOverflow,
} from "./visual/variants.ts";

// The Projects page (stage 4 of milestone 18, spec "Projects"): a table
// with the Active and Archived tiles, the project flyout (`?project=`),
// Archive behind a question with Undo, Unarchive at once, and what a
// viewer sees. Its words are `settings.projectsPage`.

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "0 dashboards, 0 sources" as the Contents column says it. */
function contents(locale: Locale, dashboards: number, sources: number) {
  const de = locale === "de";
  const d = de
    ? `${dashboards} ${dashboards === 1 ? "Dashboard" : "Dashboards"}`
    : `${dashboards} ${dashboards === 1 ? "dashboard" : "dashboards"}`;
  const s = de
    ? `${sources} ${sources === 1 ? "Quelle" : "Quellen"}`
    : `${sources} ${sources === 1 ? "source" : "sources"}`;
  return `${d}, ${s}`;
}

const projectsUrl = (workspaceId: string, query = "") =>
  `/workspaces/${workspaceId}/settings/projects${query}`;

async function post<T = unknown>(
  page: Page,
  path: string,
  data?: unknown,
): Promise<T> {
  const response = await page.request.post(path, {
    headers: { origin: ORIGIN },
    ...(data === undefined ? {} : { data }),
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as T;
}

/** A project made through the API; its id. */
const newProject = (page: Page, workspaceId: string, name: string) =>
  post<{ project: { id: string } }>(
    page,
    `/v1/workspaces/${workspaceId}/projects`,
    { name },
  ).then((body) => body.project.id);

/** The projects table. */
const projectsTable = (page: Page, locale: Locale) =>
  page.getByRole("table", {
    name: projectLabels(locale).page.tableLabel,
    exact: true,
  });

/** A project's row, by its name. */
const projectRow = (page: Page, locale: Locale, name: string) =>
  projectsTable(page, locale)
    .getByRole("row")
    .filter({ hasText: new RegExp(`^${escape(name)}`) });

/** Opens the Projects page and waits for its table to answer clicks. */
async function openProjects(
  page: Page,
  locale: Locale,
  workspaceId: string,
  query = "",
) {
  await gotoReady(page, projectsUrl(workspaceId, query));
  const table = projectsTable(page, locale);
  await expect(table).not.toHaveAttribute("aria-busy", "true");
  await hydrated(table);
  return table;
}

/** A project's row menu, opened; the menu. */
async function openRowMenu(page: Page, locale: Locale, name: string) {
  const button = page.getByRole("button", {
    name: fill(projectLabels(locale).page.menuLabel, { name }),
    exact: true,
  });
  await hydrated(button);
  await button.click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  return menu;
}

/** The archive question for `name`. */
const archiveQuestion = (page: Page, locale: Locale, name: string) =>
  page.getByRole("dialog", {
    name: fill(projectLabels(locale).page.questions.archiveTitle, { name }),
  });

/** The project flyout. */
const projectFlyout = (page: Page) => page.getByTestId("project-flyout");

/** The archived state of each project, by name, read through the API. */
async function archivedByName(page: Page, workspaceId: string) {
  const response = await page.request.get(
    `/v1/workspaces/${workspaceId}/projects`,
  );
  const { projects } = (await response.json()) as {
    projects: { name: string; archivedAt: string | null }[];
  };
  return Object.fromEntries(projects.map((p) => [p.name, p.archivedAt]));
}

/** The active project stored with the membership; null is All projects. */
async function activeProject(
  page: Page,
  workspaceId: string,
): Promise<string | null> {
  const response = await page.request.get("/v1/workspaces");
  const body = (await response.json()) as {
    workspaces: { id: string; activeProjectId: string | null }[];
  };
  return body.workspaces.find((w) => w.id === workspaceId)!.activeProjectId;
}

test("create through the flyout; the notice names it; the row shows 0 dashboards, 0 sources", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  await gotoReady(page, projectsUrl(workspaceId));
  // No project yet: the empty state offers New project.
  await expect(page.getByText(t.emptyDescription)).toBeVisible();
  const create = page
    .getByTestId("content")
    .getByRole("link", { name: t.newProject, exact: true })
    .first();
  await hydrated(create);
  await create.click();
  await expect(page).toHaveURL(/[?&]project=new/);
  const flyout = projectFlyout(page);
  await expect(flyout).toBeVisible();
  const name = flyout.getByLabel(t.flyout.name, { exact: true });
  await hydrated(name);
  // A name of spaces is the field's error.
  await name.fill("   ");
  await flyout
    .getByRole("button", { name: t.flyout.create, exact: true })
    .click();
  await expect(flyout.getByText(t.flyout.nameEmpty)).toBeVisible();
  await name.fill("  Mobile apps  ");
  await flyout
    .getByRole("button", { name: t.flyout.create, exact: true })
    .click();
  await expect(
    page.getByText(fill(t.done.created, { name: "Mobile apps" })).first(),
  ).toBeVisible();
  await expect(flyout).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]project=/);
  await expect(projectRow(page, locale, "Mobile apps")).toContainText(
    contents(locale, 0, 0),
  );
  await expect(page.getByTestId("content")).toContainText(
    locale === "de" ? "1 aktiv" : "1 active",
  );
});

test("rename", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  await newProject(page, workspaceId, "Marketing");
  await openProjects(page, locale, workspaceId);
  // The row's link opens the rename flyout.
  await projectsTable(page, locale)
    .getByRole("link", { name: /^Marketing/ })
    .click();
  const flyout = projectFlyout(page);
  await expect(flyout).toBeVisible();
  const rename = flyout.getByRole("button", {
    name: t.flyout.rename,
    exact: true,
  });
  // Unchanged: disabled with its reason.
  await expect(rename).toHaveAccessibleDescription(
    common(locale).nothingToSave,
  );
  const name = flyout.getByLabel(t.flyout.name, { exact: true });
  await hydrated(name);
  await name.fill("  Growth  ");
  await rename.click();
  await expect(
    page.getByText(fill(t.done.renamed, { name: "Growth" })).first(),
  ).toBeVisible();
  await expect(flyout).toHaveCount(0);
  await expect(projectRow(page, locale, "Growth")).toBeVisible();
  // The row menu's Rename opens the same flyout.
  const menu = await openRowMenu(page, locale, "Growth");
  await menu.getByRole("menuitem", { name: t.rename, exact: true }).click();
  await expect(projectFlyout(page)).toBeVisible();
  await expect(
    projectFlyout(page).getByLabel(t.flyout.name, { exact: true }),
  ).toHaveValue("Growth");
});

test('Archive asks and names what it hides; Cancel keeps it; confirming moves it under Archived and "Undo" brings it back', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  const projectId = await newProject(page, workspaceId, "Launch");
  await newProject(page, workspaceId, "Website");
  for (const name of ["Launch wall", "Launch metrics"])
    await post(page, `/v1/workspaces/${workspaceId}/dashboards`, {
      name,
      projectId,
    });
  await openProjects(page, locale, workspaceId);
  await expect(projectRow(page, locale, "Launch")).toContainText(
    contents(locale, 2, 0),
  );

  // The question names what leaves; Cancel keeps it.
  let menu = await openRowMenu(page, locale, "Launch");
  await menu.getByRole("menuitem", { name: t.archive, exact: true }).click();
  let question = archiveQuestion(page, locale, "Launch");
  await expect(question).toBeVisible();
  await expect(question).toContainText(
    locale === "de"
      ? "2 Dashboards und 0 Quellen dieses Projekts werden in Listen und Auswahlen ausgeblendet. Bildschirme zeigen seine Dashboards weiter."
      : "Its 2 dashboards and 0 sources leave the lists and pickers. Screens keep showing its dashboards.",
  );
  await question
    .getByRole("button", { name: common(locale).cancel, exact: true })
    .click();
  await expect(question).toHaveCount(0);
  expect((await archivedByName(page, workspaceId)).Launch).toBeNull();
  await expect(projectRow(page, locale, "Launch")).toBeVisible();

  // Confirmed: under Archived, with Undo in the notice.
  menu = await openRowMenu(page, locale, "Launch");
  await menu.getByRole("menuitem", { name: t.archive, exact: true }).click();
  question = archiveQuestion(page, locale, "Launch");
  await question
    .getByRole("button", { name: t.questions.archiveConfirm, exact: true })
    .click();
  await expect(
    page.getByText(fill(t.done.archived, { name: "Launch" })).first(),
  ).toBeVisible();
  await expect(projectRow(page, locale, "Launch")).toHaveCount(0);
  // The focus is on the next row's link.
  await expect(
    projectsTable(page, locale).getByRole("link", { name: /^Website/ }),
  ).toBeFocused();
  const archivedTile = page.getByRole("button", {
    name: new RegExp(`^${escape(t.tiles.archived)}`),
  });
  await archivedTile.click();
  await expect(page).toHaveURL(/[?&]show=archived/);
  await expect(projectRow(page, locale, "Launch")).toBeVisible();
  await page.getByRole("button", { name: t.undo, exact: true }).click();
  await expect
    .poll(async () => (await archivedByName(page, workspaceId)).Launch)
    .toBeNull();
  // The last archived one is back: the Archived tile goes, the list is
  // the active one.
  await expect(archivedTile).toHaveCount(0);
  await expect(projectRow(page, locale, "Launch")).toBeVisible();
});

test("archiving the project shown now leaves the member on All projects", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const labels = projectLabels(locale);
  const t = labels.page;
  const { workspaceId } = await startWorkspace(page, locale);
  const projectId = await newProject(page, workspaceId, "Marketing");
  await newProject(page, workspaceId, "Sales");
  await openProjects(page, locale, workspaceId);
  // "Show only this project" is the switcher's action.
  let menu = await openRowMenu(page, locale, "Marketing");
  await menu.getByRole("menuitem", { name: t.showOnly, exact: true }).click();
  await expect.poll(() => activeProject(page, workspaceId)).toBe(projectId);
  await expect(projectRow(page, locale, "Marketing")).toContainText(t.shownNow);
  await expect(workspaceSwitcher(page)).toContainText("Marketing");

  menu = await openRowMenu(page, locale, "Marketing");
  await menu.getByRole("menuitem", { name: t.archive, exact: true }).click();
  await archiveQuestion(page, locale, "Marketing")
    .getByRole("button", { name: t.questions.archiveConfirm, exact: true })
    .click();
  await expect(
    page.getByText(fill(t.done.archived, { name: "Marketing" })).first(),
  ).toBeVisible();
  // The server cleared the choice; the switcher says All projects at once
  // and after a reload.
  await expect.poll(() => activeProject(page, workspaceId)).toBeNull();
  await expect(workspaceSwitcher(page)).toContainText(labels.shell.allProjects);
  await page.reload();
  await expect(workspaceSwitcher(page)).toContainText(labels.shell.allProjects);
  await expect(workspaceSwitcher(page)).not.toContainText("Marketing");
  await expect(projectsTable(page, locale)).not.toContainText(t.shownNow);
});

test("Unarchive runs at once", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  for (const name of ["Old brand", "Legacy"]) {
    const id = await newProject(page, workspaceId, name);
    await post(page, `/v1/workspaces/${workspaceId}/projects/${id}/archive`);
  }
  await openProjects(page, locale, workspaceId, "?show=archived");
  const unarchive = projectRow(page, locale, "Legacy").getByRole("button", {
    name: `${t.unarchive} Legacy`,
    exact: true,
  });
  await hydrated(unarchive);
  await unarchive.focus();
  await page.keyboard.press("Enter");
  // No question: at once, with a notice.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByText(fill(t.done.unarchived, { name: "Legacy" })).first(),
  ).toBeVisible();
  await expect
    .poll(async () => (await archivedByName(page, workspaceId)).Legacy)
    .toBeNull();
  await expect(projectRow(page, locale, "Legacy")).toHaveCount(0);
  // The focus moves to the other archived row's Unarchive.
  await expect(
    projectRow(page, locale, "Old brand").getByRole("button", {
      name: `${t.unarchive} Old brand`,
      exact: true,
    }),
  ).toBeFocused();
});

test("?project=<unknown> shows the list and a notice", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  await newProject(page, workspaceId, "Marketing");
  await openProjects(
    page,
    locale,
    workspaceId,
    "?project=00000000-0000-4000-8000-000000000999",
  );
  await expect(page.getByText(t.projectGone).first()).toBeVisible();
  await expect
    .poll(() => new URL(page.url()).searchParams.has("project"))
    .toBe(false);
  await expect(projectFlyout(page)).toHaveCount(0);
  await expect(projectRow(page, locale, "Marketing")).toBeVisible();
});

test("Back with a typed name asks", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  await newProject(page, workspaceId, "Marketing");
  await openProjects(page, locale, workspaceId);
  await page
    .getByRole("link", { name: t.newProject, exact: true })
    .first()
    .click();
  const flyout = projectFlyout(page);
  await expect(flyout).toBeVisible();
  const name = flyout.getByLabel(t.flyout.name, { exact: true });
  await hydrated(name);
  await name.fill("Half typed");
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page).toHaveURL(/[?&]project=new/);
  await expect(name).toHaveValue("Half typed");
});

test("a viewer sees no actions", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await newProject(page, workspaceId, "Old brand");
  await post(page, `/v1/workspaces/${workspaceId}/projects/${id}/archive`);
  await newProject(page, workspaceId, "Marketing");
  await becomeViewer(workspaceId);
  await openProjects(page, locale, workspaceId);
  const table = projectsTable(page, locale);
  // The rows (the header's sort buttons aside).
  const rows = table.getByRole("rowgroup").last();
  await expect(projectRow(page, locale, "Marketing")).toBeVisible();
  await expect(table.getByRole("link")).toHaveCount(0);
  await expect(rows.getByRole("button")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: t.newProject, exact: true }),
  ).toHaveAccessibleDescription(t.createReason);
  await expect(
    page.getByRole("link", { name: t.newProject, exact: true }),
  ).toHaveCount(0);
  // Under Archived: no Unarchive either.
  await page
    .getByRole("button", { name: new RegExp(`^${escape(t.tiles.archived)}`) })
    .click();
  await expect(projectRow(page, locale, "Old brand")).toBeVisible();
  await expect(rows.getByRole("button")).toHaveCount(0);
  // ?project=new opens nothing for a viewer.
  await openProjects(page, locale, workspaceId, "?project=new");
  await expect(page.getByText(t.createReason).first()).toBeVisible();
  await expect(projectFlyout(page)).toHaveCount(0);
});

// The states without a baseline (plan "Global Constraints"): the empty
// page, the project flyout and the archive question, each checked by axe
// in the light and the dark theme, and at 320 px.
test("axe: the empty page, the project flyout and the archive question, light and dark", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale).page;
  const { workspaceId } = await startWorkspace(page, locale);
  // The page rises in as it opens: contrast is measured on what stands.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const content = '[data-testid="content"]';
  const useTheme = async (theme: "light" | "dark") => {
    await page
      .context()
      .addCookies([{ name: THEME_COOKIE, value: theme, url: ORIGIN }]);
    await page.setViewportSize({ width: 1280, height: 800 });
  };

  // No project yet: the empty state with New project.
  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    await gotoReady(page, projectsUrl(workspaceId));
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByText(t.emptyDescription)).toBeVisible();
    await expectNoA11yViolations(page, [], [content]);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
  }

  for (const theme of ["light", "dark"] as const) {
    await useTheme(theme);
    // The project flyout, with the field's error showing.
    await gotoReady(page, projectsUrl(workspaceId, "?project=new"));
    const flyout = projectFlyout(page);
    await expect(flyout).toBeVisible();
    const name = flyout.getByLabel(t.flyout.name, { exact: true });
    await hydrated(name);
    await name.fill("   ");
    await flyout
      .getByRole("button", { name: t.flyout.create, exact: true })
      .click();
    await expect(flyout.getByText(t.flyout.nameEmpty)).toBeVisible();
    await expectNoA11yViolations(page, [], ['[data-testid="project-flyout"]']);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    // The archive question, on a project with something in it.
    const name2 = `Launch ${theme}`;
    const id = await newProject(page, workspaceId, name2);
    await post(page, `/v1/workspaces/${workspaceId}/dashboards`, {
      name: "Wall",
      projectId: id,
    });
    await openProjects(page, locale, workspaceId);
    const menu = await openRowMenu(page, locale, name2);
    await menu.getByRole("menuitem", { name: t.archive, exact: true }).click();
    const question = archiveQuestion(page, locale, name2);
    await expect(question).toBeVisible();
    await expectNoA11yViolations(page, [], ['[role="dialog"]']);
    await page.setViewportSize({ width: 320, height: 700 });
    await expectNoHorizontalOverflow(page);
    await question
      .getByRole("button", { name: common(locale).cancel, exact: true })
      .click();
    await expect(question).toHaveCount(0);
  }
});

/**
 * The rest of the app leads here and says where things went (#640):
 * Settings' old `#projects` anchor and the switcher lead to the page, moving a model into a
 * project says so, and the Dashboards page counts an archived project and
 * says what it hides.
 */
test("projects are easy to find and assignments confirm", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = projectLabels(locale);
  const exact = { exact: true } as const;

  const { workspaceId } = await startWorkspace(page, locale);
  const datasetId = await seedReferenceTable(page, workspaceId, salesEu);
  const definition: SemanticModelDefinition = {
    version: 1,
    datasets: [datasetId],
    relationships: [],
    dimensions: [
      { id: "country", name: "Country", datasetId, fieldId: "country" },
    ],
    measures: [
      {
        id: "revenue",
        name: "Revenue",
        kind: "aggregate",
        datasetId,
        aggregate: {
          id: "revenue",
          name: "Revenue",
          op: "sum",
          fieldId: "revenue",
        },
      },
    ],
  };
  const modelId = await createModel(page, workspaceId, {
    name: "Sales",
    definition,
  });
  const projectId = await newProject(page, workspaceId, "Marketing");

  // 1. Settings' old anchor leads to the projects page (the link card
  // went with the Settings rebuild: the menu has Projects).
  await page.goto(`/workspaces/${workspaceId}/settings#projects`);
  await expect(page).toHaveURL(`${ORIGIN}${projectsUrl(workspaceId)}`);
  await expect(
    page.getByRole("heading", { name: t.page.title, level: 1 }),
  ).toBeVisible();

  // 2. The menu's switcher links to it.
  await gotoReady(page, projectsUrl(workspaceId));
  const popover = await openWorkspaceSwitcher(page);
  await expect(
    popover.getByRole("link", { name: t.shell.manageProjects }),
  ).toHaveAttribute("href", projectsUrl(workspaceId));
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);

  // 3. Moving the model to the project (its editor's "…" menu) says
  // where it was saved.
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  const data = labels(locale);
  const more = page
    .locator('[data-slot="page-header"]')
    .getByRole("button", { name: data.modelEditor.more, ...exact });
  await hydrated(more);
  await more.click();
  await page
    .getByRole("menuitem", { name: data.moveToProject.action, ...exact })
    .click();
  const move = page.getByRole("dialog");
  await choose(
    move.getByRole("combobox", {
      name: t.dashboards.projects.project,
      ...exact,
    }),
    "Marketing",
  );
  await move
    .getByRole("button", { name: data.moveToProject.move, ...exact })
    .click();
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.dashboards.projects.savedTo, { name: "Marketing" }),
    }),
  ).toBeVisible();

  // 4. A dashboard in the project, the project chosen in the switcher,
  // then archived on the page: the Dashboards page counts it and says
  // what the archive hides.
  await post(page, `/v1/workspaces/${workspaceId}/dashboards`, {
    name: "Launch wall",
    projectId,
  });
  await openProjects(page, locale, workspaceId);
  await chooseProject(page, "Marketing");
  await expect.poll(() => activeProject(page, workspaceId)).toBe(projectId);
  const menu = await openRowMenu(page, locale, "Marketing");
  await menu.getByRole("menuitem", { name: t.page.archive, ...exact }).click();
  await archiveQuestion(page, locale, "Marketing")
    .getByRole("button", { name: t.page.questions.archiveConfirm, ...exact })
    .click();
  await expect(
    page.getByText(fill(t.page.done.archived, { name: "Marketing" })).first(),
  ).toBeVisible();
  // The switcher has no project left to list (it names the workspace
  // kind).
  const switcher = workspaceSwitcher(page);
  await expect(switcher).toContainText(t.shell.workspaceKind);
  await expect(switcher).not.toContainText("Marketing");

  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const content = page.getByTestId("content");
  await expect(
    content.getByText(
      locale === "de"
        ? "Projekte: keine aktiven · 1 archiviert."
        : "Projects: none active · 1 archived.",
    ),
  ).toBeVisible();
  await expect(
    content.getByText(
      locale === "de"
        ? "1 Dashboard liegt in einem archivierten Projekt."
        : "1 dashboard is in an archived project.",
    ),
  ).toBeVisible();
  await content
    .getByRole("link", { name: t.dashboards.projects.summary })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/workspaces/${workspaceId}/settings/projects$`),
  );
});
