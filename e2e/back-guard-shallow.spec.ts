import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu } from "./fixtures/journey.ts";
import { createModel } from "./support/api.ts";
import { applyItem, editModelItem, itemFlyout } from "./support/data-page.ts";
import { labels, type Locale } from "./support/labels.ts";
import { flyout, opened, text } from "./support/layers.ts";
import { gotoReady } from "./support/ready.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/**
 * The Back guard and URL state (#1152, plan Review Focus 1): a shallow
 * URL write (a filter typed while an editor is dirty) keeps the guard's
 * mark, also in a browser without the Navigation API; a flyout that is
 * URL state (useFlyoutParam) asks at Back while dirty, and Leave closes
 * it on the page; a flyout opened by a direct load closes without leaving
 * the page; and on Data & measures a dirty flyout over a dirty editor is
 * asked about first, then the editor (two history guards on one page).
 */

const common = (locale: Locale) =>
  (locale === "de" ? commonDe : commonEn).common;

/** A browser without the Navigation API (Safari before 26, Firefox before 147). */
async function withoutNavigationApi(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, "navigation", {
      configurable: true,
      get: () => undefined,
    });
  });
}

async function openGallery(page: Page, locale: Locale, query = "") {
  await gotoReady(page, `/gallery?theme=light&locale=${locale}${query}`);
  await expect(page.getByTestId("gallery-layers")).toBeVisible();
}

const questions = (page: Page) => page.getByRole("alertdialog");

test.describe("the gallery's editor beside a filter, without the Navigation API", () => {
  test.beforeEach(async ({ page }) => {
    await withoutNavigationApi(page);
  });

  test("with window.navigation removed, a dirty editor, then a filter typed, then browser Back: the leave question shows", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openGallery(page, locale, "&galleryEditor=1");
    expect(
      await page.evaluate(() => "navigation" in window && !!window.navigation),
    ).toBe(false);
    await page.getByRole("textbox", { name: t.editorNotes }).fill("A note");
    await page.getByRole("searchbox", { name: t.editorFilter }).fill("rev");
    await expect(page).toHaveURL(/[?&]galleryFilter=rev/);

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await expect(questions(page)).toContainText(common(locale).leaveUnsaved);
    // While it asks, the page stays where it was: its URL with the filter
    // (the guard's entry kept its mark through the shallow write).
    await expect(page).toHaveURL(/\/gallery\?.*galleryFilter=rev/);
  });

  test("Stay keeps the URL and the input", async ({ page }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openGallery(page, locale, "&galleryEditor=1");
    const notes = page.getByRole("textbox", { name: t.editorNotes });
    const filter = page.getByRole("searchbox", { name: t.editorFilter });
    await notes.fill("A note");
    await filter.fill("rev");
    await expect(page).toHaveURL(/[?&]galleryFilter=rev/);

    await page.goBack();
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(questions(page)).toHaveCount(0);
    await expect(page).toHaveURL(/[?&]galleryFilter=rev/);
    await expect(notes).toHaveValue("A note");
    await expect(filter).toHaveValue("rev");
    // Still guarded: the next Back asks again.
    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(page).toHaveURL(/[?&]galleryFilter=rev/);
    await expect(notes).toHaveValue("A note");
  });
});

test.describe("a flyout that is URL state (?galleryFlyout=)", () => {
  test("a dirty flyout opened by a parameter, then Back: the question shows; Leave closes the flyout and stays on the page", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openGallery(page, locale);
    const trigger = page.getByTestId("gallery-layers-create");
    await trigger.click();
    const sheet = flyout(page);
    await opened(sheet);
    await expect(page).toHaveURL(/[?&]galleryFlyout=create/);
    await sheet.getByRole("textbox").first().fill("Typed");

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await expect(questions(page)).toContainText(common(locale).leaveUnsaved);
    // Asking, the page and its flyout stay.
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(/[?&]galleryFlyout=create/);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/gallery\?/);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    await expect(page.getByTestId("gallery-layers")).toBeVisible();

    // A clean flyout closes with Back, without a question.
    await trigger.click();
    await opened(sheet);
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(questions(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    // And Forward opens it again.
    await page.goForward();
    await opened(sheet);
    await expect(
      page.getByRole("dialog", { name: t.createTitle }),
    ).toBeVisible();
  });

  test("a flyout opened by a direct load closes without leaving the page", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await openGallery(page, locale, "&galleryFlyout=edit");
    const sheet = flyout(page);
    await opened(sheet);
    await expect(page.getByRole("dialog", { name: t.editTitle })).toBeVisible();
    await page.getByRole("button", { name: t.close, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/gallery\?/);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    await expect(page.getByTestId("gallery-layers")).toBeVisible();

    // Dirty, opened by a direct load: Back asks, and Leave closes it in
    // place (there is nothing of the page below to go back to).
    await openGallery(page, locale, "&galleryFlyout=edit");
    await opened(sheet);
    await sheet.getByRole("textbox").first().fill("Typed");
    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(sheet).toHaveCount(0);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    await expect(page.getByTestId("gallery-layers")).toBeVisible();
  });

  test("an unknown ?galleryFlyout= opens nothing and is written away", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await openGallery(page, locale, "&galleryFlyout=nope");
    await expect(page).not.toHaveURL(/galleryFlyout/);
    await expect(flyout(page)).toHaveCount(0);
  });
});

test("Data & measures: a dirty flyout over a dirty editor is asked about first, then the editor", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const t = labels(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const sales = await seedReferenceTable(page, workspaceId, salesEu);
  const modelId = await createModel(page, workspaceId, {
    name: "Two layers",
    definition: {
      version: 1,
      datasets: [sales],
      relationships: [],
      dimensions: [],
      measures: [
        {
          id: "orders",
          name: "Orders",
          kind: "aggregate",
          datasetId: sales,
          aggregate: { id: "orders", name: "Orders", op: "count" },
        },
        {
          id: "countries",
          name: "Countries",
          kind: "aggregate",
          datasetId: sales,
          aggregate: {
            id: "countries",
            name: "Countries",
            op: "sum",
            fieldId: "country",
          },
        },
      ],
    },
  });
  // From the list, so Back from the editor has the page below it.
  await page.goto(`/workspaces/${workspaceId}/data?section=models`);
  await page.goto(`/workspaces/${workspaceId}/data?model=${modelId}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Two layers" }),
  ).toBeVisible();

  // The editor dirty: a measure renamed and applied, not saved.
  await editModelItem(page, t, "measures", "Orders");
  await itemFlyout(page)
    .getByRole("textbox", { name: t.measureName, exact: true })
    .fill("All orders");
  await applyItem(page, t.modelEditor.applyChanges);
  // The flyout dirty above it: another measure's name typed.
  await editModelItem(page, t, "measures", "Countries");
  const sheet = itemFlyout(page);
  const name = sheet.getByRole("textbox", { name: t.measureName, exact: true });
  await name.fill("Markets");

  // Back asks about the flyout (the innermost dirty layer) first.
  await page.goBack();
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page)).toContainText(common(locale).leaveUnsaved);
  await questions(page)
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(questions(page)).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  // The editor stays, with its own unsaved change.
  await expect(page).toHaveURL(new RegExp(`model=${modelId}`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Two layers" }),
  ).toBeVisible();
  await expect(page.getByText("All orders").first()).toBeVisible();

  // The next Back asks about the editor; Stay keeps it.
  await page.goBack();
  await expect(questions(page)).toHaveCount(1);
  await expect(questions(page)).toContainText(t.unsaved);
  await questions(page)
    .getByRole("button", { name: common(locale).stay })
    .click();
  await expect(page).toHaveURL(new RegExp(`model=${modelId}`));
  await expect(page.getByText("All orders").first()).toBeVisible();
});
