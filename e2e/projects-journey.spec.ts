import { expect, test, type Page } from "@playwright/test";
import type { SemanticModelDefinition } from "@netrics/domain";
import { salesEu } from "./fixtures/journey.ts";
import { createModel } from "./support/api.ts";
import { hydrated } from "./support/hydrated.ts";
import { fill, labels, projectLabels, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { choose } from "./support/select.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  chooseProject,
  openWorkspaceSwitcher,
  workspaceSwitcher,
} from "./support/switcher.ts";

/**
 * Projects are managed from an obvious place, and moving an item into one
 * says so (#640): Settings and the menu's workspace switcher lead to the
 * projects page; the Dashboards page counts archived projects and says
 * what they hide; moving a data item to a project says "Saved to …".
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

  // 1. Settings lead to the projects page; a project is created there.
  await page.goto(`/workspaces/${workspaceId}/settings`);
  await page.getByRole("link", { name: t.settings.projects.manage }).click();
  await expect(
    page.getByRole("heading", { name: t.page.title, level: 1 }),
  ).toBeVisible();
  await page.getByLabel(t.workspace.newProject.label, exact).fill("Marketing");
  await page
    .getByRole("button", { name: t.workspace.newProject.create })
    .click();
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.page.createdDone, { name: "Marketing" }),
    }),
  ).toBeVisible();
  const rename = page.getByRole("button", {
    name: fill(t.page.renameNamed, { name: "Marketing" }),
  });
  await expect(rename).toBeVisible();

  // Renaming trims the name and says so; whitespace alone is refused
  // with its own message.
  const renameField = page.getByLabel(
    fill(t.page.renameLabel, { name: "Marketing" }),
  );
  await rename.click();
  await renameField.fill("   ");
  await page.getByRole("button", { name: t.page.save, ...exact }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: t.page.nameRequired }),
  ).toBeVisible();
  await renameField.fill("  Marketing  ");
  await page.getByRole("button", { name: t.page.save, ...exact }).click();
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.page.renamedDone, { name: "Marketing" }),
    }),
  ).toBeVisible();
  await expect(rename).toBeVisible();

  // 2. The menu's switcher links back to it.
  const popover = await openWorkspaceSwitcher(page);
  await expect(
    popover.getByRole("link", { name: t.shell.manageProjects }),
  ).toHaveAttribute("href", `/workspaces/${workspaceId}/settings/projects`);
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

  // 4. A dashboard in the project, then the project archived: the
  // Dashboards page counts it and says what the archive hides.
  const listed = await page.request.get(
    `/v1/workspaces/${workspaceId}/projects`,
  );
  const projectId = (
    (await listed.json()) as { projects: { id: string; name: string }[] }
  ).projects.find((project) => project.name === "Marketing")!.id;
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Launch wall", projectId } },
  );
  expect(created.status(), await created.text()).toBe(200);
  await page.goto(`/workspaces/${workspaceId}/settings/projects`);
  // Archive the active project: the confirmation stays while the page
  // refreshes onto "All projects".
  const switcher = workspaceSwitcher(page);
  await chooseProject(page, "Marketing");
  await expect.poll(() => activeProject(page, workspaceId)).toBe(projectId);
  await page
    .getByRole("button", {
      name: fill(t.page.archiveNamed, { name: "Marketing" }),
    })
    .click();
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.page.archivedDone, { name: "Marketing" }),
    }),
  ).toBeVisible();
  // The switcher has no project left to list (it names the workspace
  // kind), the note stays.
  await expect(switcher).toContainText(t.shell.workspaceKind);
  await expect(switcher).not.toContainText("Marketing");
  await expect(
    page.getByRole("status").filter({
      hasText: fill(t.page.archivedDone, { name: "Marketing" }),
    }),
  ).toBeVisible();

  await page.goto(`/workspaces/${workspaceId}/dashboards`);
  const content = page.getByTestId("content");
  const projectsLine = content.getByText(
    locale === "de"
      ? "Projekte: keine aktiven · 1 archiviert."
      : "Projects: none active · 1 archived.",
  );
  await expect(projectsLine).toBeVisible();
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
