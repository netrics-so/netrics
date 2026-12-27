import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { salesEu } from "./fixtures/journey.ts";
import { createModel } from "./support/api.ts";
import { applyItem, editModelItem, itemFlyout } from "./support/data-page.ts";
import { fill, labels, type Locale } from "./support/labels.ts";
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

test.describe("fix round 1: page states over a dirty editor, a flyout across a reload", () => {
  test("two parts pushed over a dirty editor: Back, Back walk them quietly; the next Back asks; Stay keeps everything; Leave leaves", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    // A page below the gallery, so Leave has somewhere to go.
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    const notes = page.getByRole("textbox", { name: t.editorNotes });
    await notes.fill("A note");
    await page.getByRole("button", { name: t.editorPartA }).click();
    await expect(page).toHaveURL(/galleryPart=a/);
    await page.getByRole("button", { name: t.editorPartB }).click();
    await expect(page).toHaveURL(/galleryPart=b/);

    await page.goBack();
    await expect(page).toHaveURL(/galleryPart=a/);
    await expect(questions(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).not.toHaveURL(/galleryPart/);
    await expect(questions(page)).toHaveCount(0);
    await expect(notes).toHaveValue("A note");

    // The editor's own entry: Back would leave it, so it asks.
    const before = await page.evaluate(() => ({
      url: location.href,
      length: history.length,
      index: (
        window as unknown as {
          navigation?: { currentEntry?: { index: number } };
        }
      ).navigation?.currentEntry?.index,
    }));
    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(questions(page)).toHaveCount(0);
    await expect(notes).toHaveValue("A note");
    await expect
      .poll(() =>
        page.evaluate(() => ({
          url: location.href,
          length: history.length,
          index: (
            window as unknown as {
              navigation?: { currentEntry?: { index: number } };
            }
          ).navigation?.currentEntry?.index,
        })),
      )
      .toEqual(before);

    // Still guarded; Leave really leaves the editor.
    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });

  test("the router variant: two states pushed by the router (useUrlState().set) over a dirty editor: Back, Back walk them quietly; the next Back asks; Stay keeps everything; Leave leaves", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    const notes = page.getByRole("textbox", { name: t.editorNotes });
    await notes.fill("A note");
    const step = page.getByRole("button", { name: t.editorStep });
    await step.click();
    await expect(page).toHaveURL(/galleryStep=1/);
    await step.click();
    await expect(page).toHaveURL(/galleryStep=2/);

    await page.goBack();
    await expect(page).toHaveURL(/galleryStep=1/);
    await expect(questions(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).not.toHaveURL(/galleryStep/);
    await expect(questions(page)).toHaveCount(0);
    await expect(notes).toHaveValue("A note");

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(questions(page)).toHaveCount(0);
    await expect(notes).toHaveValue("A note");
    await expect(page).not.toHaveURL(/galleryStep/);

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });

  test("a flyout open across a reload closes by going back: no dead entry", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale);
    await page.getByTestId("gallery-layers-create").click();
    const sheet = flyout(page);
    await opened(sheet);
    await page.reload();
    await opened(sheet);
    await page
      .getByRole("button", { name: text(locale).close, exact: true })
      .click();
    await expect(sheet).toHaveCount(0);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    // The entry below is the gallery itself; one more Back leaves it.
    await page.goBack();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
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

/**
 * What Next's `router.refresh()` writes to the current entry: its own
 * router state only (`__NA` and its tree), same URL. Issued from the
 * test, so the case does not depend on a page that refreshes.
 */
async function routerRefreshWrite(page: Page) {
  await page.evaluate(() => {
    const state = window.history.state as Record<string, unknown>;
    window.history.replaceState(
      {
        __NA: true,
        __PRIVATE_NEXTJS_INTERNALS_TREE: state.__PRIVATE_NEXTJS_INTERNALS_TREE,
      },
      "",
      window.location.href,
    );
  });
}

test.describe("fix round 2: marks outlive the router's writes; a tab before typing", () => {
  test("O1: a part chosen before typing, then Back: back to the first state quietly; the next Back asks; Leave leaves", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    await page.getByRole("button", { name: t.editorPartA }).click();
    await expect(page).toHaveURL(/galleryPart=a/);
    const notes = page.getByRole("textbox", { name: t.editorNotes });
    await notes.fill("A note");

    await page.goBack();
    await expect(page).not.toHaveURL(/galleryPart/);
    await expect(questions(page)).toHaveCount(0);
    await expect(notes).toHaveValue("A note");

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });

  test("N1: saved work, the list refreshed by the router, then Back: no dead press", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    const notes = page.getByRole("textbox", { name: t.editorNotes });
    for (let i = 0; i < 3; i++) {
      // Dirty, then saved (clean again), then the router's refresh.
      await notes.fill("A note");
      await notes.fill("");
      await routerRefreshWrite(page);
    }
    // One Back leaves the gallery: no press that shows nothing.
    await page.goBack();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });

  test("N1: a URL flyout open across the router's refresh closes by going back", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale);
    await page.getByTestId("gallery-layers-create").click();
    const sheet = flyout(page);
    await opened(sheet);
    await routerRefreshWrite(page);
    await page
      .getByRole("button", { name: text(locale).close, exact: true })
      .click();
    await expect(sheet).toHaveCount(0);
    await expect(page).not.toHaveURL(/galleryFlyout/);
    await page.goBack();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });
});

test.describe("fix round 3: a guard mounted on only some states of a route", () => {
  test("one form per tab, the router's own push between them, typing in form B, then Back: asked; Stay keeps it exactly; Leave leaves", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    await page.getByRole("link", { name: t.editorFormB, exact: true }).click();
    await expect(page).toHaveURL(/galleryForm=b/);
    const formB = page.getByRole("textbox", {
      name: fill(t.editorFormText, { form: "B" }),
    });
    await formB.fill("Typed in B");

    const before = await page.evaluate(() => ({
      url: location.href,
      length: history.length,
    }));
    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(questions(page)).toHaveCount(0);
    await expect(formB).toHaveValue("Typed in B");
    await expect
      .poll(() =>
        page.evaluate(() => ({ url: location.href, length: history.length })),
      )
      .toEqual(before);

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(formB).toHaveCount(0);
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });
});

/** Counts the page's traversals (popstate) from now on. */
async function watchTraversals(page: Page) {
  await page.evaluate(() => {
    const counted = window as unknown as { traversals: number };
    counted.traversals = 0;
    window.addEventListener("popstate", () => (counted.traversals += 1));
  });
}
const traversals = (page: Page) =>
  page.evaluate(() => (window as unknown as { traversals: number }).traversals);

/**
 * Saved work leaves the guard's extra entry in the history; after a
 * reload the page stands on it, in a new document. Typing there arms the
 * guard without moving through the history; Back asks in the app, never
 * with the browser's own prompt; Leave lands on the page below, which an
 * earlier document made (a full navigation, not asked about twice).
 */
async function savedReloadedTypedBack(
  page: Page,
  locale: Locale,
  navigationApi: boolean,
) {
  const t = text(locale);
  const prompts: string[] = [];
  page.on("dialog", (dialog) => {
    prompts.push(dialog.type());
    void dialog.accept();
  });
  await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
  await openGallery(page, locale, "&galleryEditor=1");
  const notes = page.getByRole("textbox", { name: t.editorNotes });
  await notes.click();
  await notes.pressSequentially("A note");
  await notes.fill("");
  await page.reload();
  await expect(page.getByTestId("gallery-layers")).toBeVisible();
  const before = await page.evaluate(() => ({
    url: location.href,
    length: history.length,
  }));

  await watchTraversals(page);
  await notes.click();
  await notes.pressSequentially("Again");
  // Long enough for a traversal, had the module made one.
  await page.waitForTimeout(400);
  expect(await traversals(page)).toBe(0);
  // With the Navigation API the saved entry is taken up again; without
  // it nothing tells that no entry lies above, so one entry is pushed.
  expect(
    await page.evaluate(() => ({ url: location.href, length: history.length })),
  ).toEqual({ ...before, length: before.length + (navigationApi ? 0 : 1) });
  await expect(notes).toHaveValue("Again");

  await page.goBack();
  await expect(questions(page)).toHaveCount(1);
  await questions(page)
    .getByRole("button", { name: common(locale).stay })
    .click();
  await expect(notes).toHaveValue("Again");
  expect(page.url()).toBe(before.url);

  await page.goBack();
  await expect(questions(page)).toHaveCount(1);
  await questions(page)
    .getByRole("button", { name: common(locale).leave })
    .click();
  await expect(page).toHaveURL(/\/gallery\/page-frame/);
  // The app asked; the browser never did.
  expect(prompts).toEqual([]);
}

test.describe("fix round 4: typing never moves the page; entries of an earlier document", () => {
  test("I-B: a create flyout saved and moved to its item by the router's replace, then typing: the URL and the text stay; Back asks; Leave closes it", async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = text(locale);
    await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
    await openGallery(page, locale, "&galleryEditor=1");
    await page.getByRole("button", { name: t.editorGoalNew }).click();
    await expect(page).toHaveURL(/galleryGoal=new/);
    const name = page.getByRole("textbox", { name: t.editorGoalName });
    await name.fill("Draft");
    await page.getByRole("button", { name: t.save, exact: true }).click();
    // Saved: the flyout stays open and shows the goal it made.
    await expect(page).toHaveURL(/galleryGoal=7/);
    await expect(name).toHaveValue("");

    await watchTraversals(page);
    await name.click();
    await name.pressSequentially("Edited");
    await page.waitForTimeout(400);
    expect(await traversals(page)).toBe(0);
    await expect(page).toHaveURL(/galleryGoal=7/);
    await expect(name).toHaveValue("Edited");

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await expect(page).toHaveURL(/galleryGoal=7/);
    await questions(page)
      .getByRole("button", { name: common(locale).stay })
      .click();
    await expect(name).toHaveValue("Edited");
    await expect(page).toHaveURL(/galleryGoal=7/);

    await page.goBack();
    await expect(questions(page)).toHaveCount(1);
    await questions(page)
      .getByRole("button", { name: common(locale).leave })
      .click();
    await expect(name).toHaveCount(0);
    await expect(page).not.toHaveURL(/galleryGoal/);
    await expect(page).toHaveURL(/\/gallery\?/);
    // Back from the page never shows the create form again.
    await page.goBack();
    await expect(page).toHaveURL(/\/gallery\/page-frame/);
  });

  test("saved work, a reload, typing, then Back: no traversal at typing, the app's question, never the browser's; Leave lands on the page below", async ({
    page,
  }, testInfo) => {
    await savedReloadedTypedBack(page, testInfo.project.name as Locale, true);
  });

  test("the same without the Navigation API", async ({ page }, testInfo) => {
    await withoutNavigationApi(page);
    await savedReloadedTypedBack(page, testInfo.project.name as Locale, false);
  });
});

/**
 * Counts the router's writes onto the guard's extra entry, from the
 * page's first script on. The guard pushes that entry at the first
 * keystroke; Next.js takes the push over in a transition and, once it
 * has committed, writes its own state and the URL it knows onto
 * whichever entry is current then (HistoryUpdater's `replaceState`).
 */
async function countRouterWritesOnGuardEntry(page: Page) {
  await page.addInitScript(() => {
    const counted = window as unknown as { routerWritesOnGuardEntry: number };
    counted.routerWritesOnGuardEntry = 0;
    const replace = history.replaceState.bind(history);
    history.replaceState = function (data, unused, url) {
      const state = data as Record<string, unknown> | null;
      if (state?.__NA === true && typeof state.netricsLeaveGuard === "string")
        counted.routerWritesOnGuardEntry += 1;
      return replace(data, unused, url);
    };
  });
}

/**
 * Entries above unsaved work that the module did not make and cannot
 * mark (in-page anchors): the guard's extra entry stays live below them
 * (fix round 5, C-X1's class). Back walks the anchors, then the guard's
 * own entry, then asks.
 *
 * The anchors are set only once the router has written the guard's
 * entry (#1236): the router does not know a fragment set by script, so
 * a write of its own that commits later (on a slow machine, after the
 * anchors) puts its URL without the fragment onto an anchor's entry,
 * and Back from the second anchor then shows no `#s1`.
 */
async function anchorsAboveUnsavedWork(page: Page, locale: Locale) {
  const t = text(locale);
  await countRouterWritesOnGuardEntry(page);
  await page.goto(`/gallery/page-frame?theme=light&locale=${locale}`);
  await openGallery(page, locale, "&galleryEditor=1");
  const notes = page.getByRole("textbox", { name: t.editorNotes });
  await notes.fill("A note");
  // The guard's entry is pushed and the router has taken it over (on a
  // slow machine that commit can take many seconds).
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { routerWritesOnGuardEntry: number })
              .routerWritesOnGuardEntry,
        ),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  const length = await page.evaluate(() => history.length);
  await page.evaluate(() => (window.location.hash = "#s1"));
  await page.evaluate(() => (window.location.hash = "#s2"));
  await expect(page).toHaveURL(/#s2$/);
  // Two entries of the anchors' own, above the guard's.
  expect(await page.evaluate(() => history.length)).toBe(length + 2);

  await page.goBack();
  await expect(page).toHaveURL(/#s1$/);
  await page.goBack();
  await expect(page).not.toHaveURL(/#s/);
  await expect(questions(page)).toHaveCount(0);
  await page.goBack();
  await expect(questions(page)).toHaveCount(1);
  await expect(page).toHaveURL(/\/gallery\?/);
  await questions(page)
    .getByRole("button", { name: common(locale).stay })
    .click();
  await expect(notes).toHaveValue("A note");
  await expect(page).toHaveURL(/\/gallery\?/);
}

test.describe("fix round 5: entries above unsaved work that the guard did not make", () => {
  test("unsaved notes, two in-page anchors, then Back three times: the third asks; Stay keeps the notes", async ({
    page,
  }, testInfo) => {
    await anchorsAboveUnsavedWork(page, testInfo.project.name as Locale);
  });

  test("the same without the Navigation API", async ({ page }, testInfo) => {
    await withoutNavigationApi(page);
    await anchorsAboveUnsavedWork(page, testInfo.project.name as Locale);
  });
});
