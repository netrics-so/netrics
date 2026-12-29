import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { salesEu } from "./fixtures/journey.ts";
import { hydrated } from "./support/hydrated.ts";
import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { labels, type Locale } from "./support/labels.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";

/*
 * A save that meets someone else's (#1207), with two real browsers on
 * the same reference table: B saves first, then A's save is refused by
 * the server (409). A's draft stays, and the save conflict Banner offers
 * "Save mine anyway" (A's values win: B sees them after a reload) or
 * "Load theirs" (asked first; A's editor then shows B's values, clean).
 * Nothing is faked: both saves reach the server.
 */

async function openReference(page: Page, url: string, locale: Locale) {
  await page.goto(url);
  const name = page.getByRole("textbox", {
    name: labels(locale).referenceName,
  });
  await hydrated(name);
  return name;
}

/** A second browser signed in as the same person: "someone else". */
async function secondBrowser(
  browser: Browser,
  page: Page,
  locale: Locale,
): Promise<BrowserContext> {
  return browser.newContext({
    storageState: await page.context().storageState(),
    locale: locale === "de" ? "de-DE" : "en-US",
  });
}

async function setUp(page: Page, browser: Browser, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const id = await seedReferenceTable(page, workspaceId, salesEu);
  const url = `/workspaces/${workspaceId}/data?reference=${encodeURIComponent(id)}`;
  const t = labels(locale);
  const conflict = (locale === "de" ? commonDe : commonEn).saveConflict;
  const other = await secondBrowser(browser, page, locale);
  const b = await other.newPage();
  // A and B open the same table.
  const nameA = await openReference(page, url, locale);
  const nameB = await openReference(b, url, locale);
  // B saves first.
  await nameB.fill("Sales EU (B)");
  await b.getByRole("button", { name: t.saveReference }).click();
  await expect(
    b.getByRole("heading", { level: 1, name: "Sales EU (B)" }),
  ).toBeHidden();
  // A, still on the version it opened, edits and saves.
  await nameA.fill("Sales EU (A)");
  await page.getByRole("button", { name: t.saveReference }).click();
  const banner = page.getByRole("alert").filter({
    hasText: conflict.title,
  });
  await expect(banner).toBeVisible();
  await expect(banner).toBeFocused();
  // The draft is intact.
  await expect(nameA).toHaveValue("Sales EU (A)");
  return { url, t, conflict, other, b, nameA, banner };
}

test("a save conflict: Save mine anyway overwrites theirs, and B's reload shows A's values", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { url, conflict, other, b, banner } = await setUp(
    page,
    browser,
    locale,
  );
  try {
    await banner.getByRole("button", { name: conflict.saveMine }).click();
    // Saved: the editor closes onto the list, no Banner left.
    await expect(banner).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sales EU (A)" }),
    ).toBeHidden();
    const nameB = await openReference(b, url, locale);
    await expect(nameB).toHaveValue("Sales EU (A)");
  } finally {
    await other.close();
  }
});

test("a save conflict: Load theirs asks, then shows B's values, clean", async ({
  page,
  browser,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { t, conflict, other, nameA, banner } = await setUp(
    page,
    browser,
    locale,
  );
  try {
    await banner.getByRole("button", { name: conflict.loadTheirs }).click();
    const question = page.getByRole("alertdialog");
    // Cancel keeps the draft and the choice.
    await question.getByRole("button", { name: conflict.loadCancel }).click();
    await expect(nameA).toHaveValue("Sales EU (A)");
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: conflict.loadTheirs }).click();
    await question.getByRole("button", { name: conflict.loadConfirm }).click();
    const name = page.getByRole("textbox", { name: t.referenceName });
    await expect(name).toHaveValue("Sales EU (B)");
    await expect(banner).toHaveCount(0);
    // Clean: leaving asks nothing.
    await page.getByRole("link", { name: t.back }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 1, name: "Sales EU (B)" }),
    ).toBeHidden();
  } finally {
    await other.close();
  }
});
