import { expect, test, type Page } from "@playwright/test";
import type { PreparationGraph } from "@netrics/domain";
import { salesEu } from "./fixtures/journey.ts";
import { ORIGIN } from "./support/origin.ts";
import { labels, type Locale } from "./support/labels.ts";
import { stepRows } from "./support/data-page.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * A preparation with a Score column from Revenue, Score to a number, App to
 * a decimal stopping on a failure ("app-1" fails), and the output.
 */
async function failingPreparation(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const datasetId = await seedReferenceTable(page, workspaceId, salesEu);
  const graph: PreparationGraph = {
    version: 1,
    nodes: [
      { id: "source", type: "source", datasetId },
      {
        id: "score",
        type: "calculate",
        input: "source",
        fieldId: "score",
        name: "Score",
        expression: { kind: "field", fieldId: "revenue" },
      },
      {
        id: "score_number",
        type: "cast",
        input: "score",
        fieldId: "score",
        to: "number",
        onError: "null",
      },
      {
        id: "app",
        type: "cast",
        input: "score_number",
        fieldId: "app",
        to: "decimal",
        onError: "reject",
      },
      // The output keeps its identity, so it never moves itself.
      {
        id: "unique",
        type: "deduplicate",
        input: "app",
        keys: ["day"],
        keep: "first",
      },
    ],
    outputs: ["unique"],
  };
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/data/preparations`,
    { headers: { origin: ORIGIN }, data: { name: "Failing sales", graph } },
  );
  expect(response.status(), await response.text()).toBe(200);
  const { preparation } = (await response.json()) as {
    preparation: { id: string };
  };
  return `/workspaces/${workspaceId}/data?preparation=${preparation.id}`;
}

/**
 * A refused reorder leaves the graph as it was, and so the sample: when a
 * step already failed and the sample was out of date, it stays marked out
 * of date, with the failed step still marked (#654).
 */
test("a refused move keeps an earlier out-of-date sample", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const exact = { exact: true } as const;

  await page.goto(await failingPreparation(page, locale));

  const steps = stepRows(page, t);
  await expect(steps).toHaveCount(5);
  const preview = page.getByRole("table");
  const rows = salesEu.rows.length + 1;
  const outdated = page.getByText(t.sampleOutdated);
  // The failed step says so in words, with its message.
  const failed = steps.filter({
    has: page.getByText(t.stepStatus.failed, { exact: true }),
  });
  // The editor's one banner (a @netrics/ui part).
  const banner = page.locator('[data-slot="banner"][role="alert"]');
  // The Score type change previews; the App type change then fails, so the
  // sample stays, out of date, and the Score step stays selected.
  const scoreType = steps.nth(2).getByRole("button").first();
  await scoreType.click();
  await expect(scoreType).toHaveAttribute("aria-current", "step");
  await expect(preview.getByRole("row")).toHaveCount(rows);
  await expect(outdated).toBeHidden();
  await steps.nth(3).getByRole("button").first().click();
  await expect(outdated).toBeVisible();
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText(t.cast);
  await expect(scoreType).toHaveAttribute("aria-current", "step");

  // Before the Score column exists its type change fails: refused. The
  // graph and its failed step are as before, so the sample stays marked.
  // The banner showed the failed App step; now it says why the move was
  // refused (the step stays marked in the list).
  await expect(banner).toContainText("App");
  await steps.nth(2).getByRole("button").last().click();
  await page.getByRole("menuitem", { name: t.moveStepUp }).click();
  await expect(banner).toBeVisible();
  await expect(banner).not.toContainText("App");
  await expect(steps.nth(1)).toContainText("Score");
  await expect(scoreType).toHaveAttribute("aria-current", "step");
  await expect(outdated).toBeVisible();
  await expect(failed).toHaveCount(1);
  await expect(failed).toContainText("App");
  await expect(preview.getByRole("row")).toHaveCount(rows);
  await expect(
    page.getByRole("button", { name: t.undo, ...exact }),
  ).toBeDisabled();
});

/**
 * The server markup shows the steps before the page is interactive, and the
 * first check of the graph starts once it is. A step clicked in between was
 * lost, so the steps wait for that check (#729).
 */
test("a step chosen while the page loads is selected", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const url = await failingPreparation(page, locale);
  // The scripts (not the styles, which hold the markup back) arrive only
  // after the click, as on a busy machine where the markup is there well
  // before the page is interactive.
  let release = () => {};
  const scripts = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto(url, { waitUntil: "commit" });

  const steps = stepRows(page, labels(locale));
  await expect(steps).toHaveCount(5);
  const scoreType = steps.nth(2).getByRole("button").first();
  const click = scoreType.click();
  // Long enough for a click on an enabled step to land before the scripts.
  await page.waitForTimeout(500);
  release();
  await click;
  await expect(scoreType).toHaveAttribute("aria-current", "step");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(
    salesEu.rows.length + 1,
  );
});
