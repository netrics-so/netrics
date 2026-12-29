import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  chooseImageFlyout,
  imageField,
  inspectorFields,
  noticeUndo,
  openStudio,
  railSlide,
  stateText,
  studioNotice,
} from "./support/studio.ts";

/**
 * Images in the Studio (web UI redesign, stage 5; spec "Layers", "Choose
 * image"): an image setting's Change opens "Choose image", which uploads
 * a file from the chooser, takes one from the library, and deletes one
 * from the library unless the dashboard uses it or Undo could bring it
 * back; Remove offers Undo; an upload whose slide was left meanwhile is
 * not applied when it lands (#1035).
 */

const FIXTURES = path.join(
  import.meta.dirname,
  "..",
  "apps",
  "server",
  "src",
  "images",
  "fixtures",
);
const PLAIN = path.join(FIXTURES, "plain.png");

function catalogs(locale: Locale) {
  const de = locale === "de";
  return {
    studio: (de ? studioDe : studioEn).studio as typeof studioEn.studio,
    common: (de ? commonDe : commonEn).common as typeof commonEn.common,
  };
}

/** An image in the workspace's library, uploaded as the Studio does. */
async function libraryImage(
  page: Page,
  workspaceId: string,
  name: string,
  file: string,
): Promise<string> {
  const response = await page.request.post(
    `/v1/workspaces/${workspaceId}/images`,
    {
      headers: {
        origin: ORIGIN,
        "content-type": file.endsWith(".jpg") ? "image/jpeg" : "image/png",
        "x-netrics-image-name": encodeURIComponent(name),
      },
      data: readFileSync(file),
    },
  );
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { image: { id: string } }).image.id;
}

/**
 * A dashboard of two slides, "Alpha" and "Beta"; the library holds
 * Office.jpg and Spare.png, then the `more` images named.
 */
async function setup(
  page: Page,
  locale: Locale,
  background?: string,
  more: readonly string[] = [],
) {
  const { workspaceId } = await startWorkspace(page, locale);
  const used = await libraryImage(
    page,
    workspaceId,
    "Office.jpg",
    path.join(FIXTURES, "plain.jpg"),
  );
  const spare = await libraryImage(page, workspaceId, "Spare.png", PLAIN);
  for (const name of more) await libraryImage(page, workspaceId, name, PLAIN);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Images board",
        slides: [
          {
            name: "Alpha",
            widgets: [],
            ...(background ? { background: { imageId: used, dim: 40 } } : {}),
          },
          { name: "Beta", widgets: [] },
        ],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  return { workspaceId, dashboardId, used, spare };
}

/** Opens Choose image from the selected slide's Background. */
async function chooseBackground(page: Page, locale: Locale) {
  const { studio } = catalogs(locale);
  await imageField(page, studio.slideTab.background)
    .getByRole("button", { name: studio.images.change, exact: true })
    .click();
  const flyout = chooseImageFlyout(page, locale);
  await expect(flyout).toBeVisible();
  return flyout;
}

test("upload by the file chooser shows “Image uploaded.” and the image", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  const { workspaceId } = await setup(page, locale);
  const background = imageField(page, studio.slideTab.background);
  await expect(background).toContainText(studio.images.none);
  const flyout = await chooseBackground(page, locale);
  const chooser = page.waitForEvent("filechooser");
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/v1/workspaces/${workspaceId}/images`) &&
      response.request().method() === "POST",
  );
  await flyout
    .getByRole("button", { name: new RegExp(studio.images.chooseFile) })
    .click();
  await (await chooser).setFiles(PLAIN);
  expect((await uploaded).status()).toBe(200);
  await expect(studioNotice(page, studio.images.uploaded)).toBeVisible();
  await expect(flyout).toBeHidden();
  await expect(background).toContainText("plain.png");
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
});

test("choose from the library", async ({ page }, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  await setup(page, locale);
  const flyout = await chooseBackground(page, locale);
  const tile = flyout.getByRole("button", {
    name: "Spare.png",
    exact: true,
  });
  await expect(tile).toHaveAttribute("aria-pressed", "false");
  await tile.click();
  await expect(flyout).toBeHidden();
  const background = imageField(page, studio.slideTab.background);
  await expect(background).toContainText("Spare.png");
  // With a background, its dim.
  await expect(
    page.getByRole("slider", { name: studio.slideTab.dim }),
  ).toHaveAttribute("aria-valuetext", "40 %");
});

test("delete is refused while in use with “Used on this dashboard.”", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio, common } = catalogs(locale);
  await setup(page, locale, "used");
  const flyout = await chooseBackground(page, locale);
  const remove = (name: string) =>
    flyout.getByRole("button", {
      name: studio.images.deleteNamed.replace("{name}", name),
      exact: true,
    });
  // The slide's background: in use, so it says why it cannot go.
  await expect(remove("Office.jpg")).toHaveAttribute("aria-disabled", "true");
  await expect(remove("Office.jpg")).toHaveAccessibleDescription(
    new RegExp(studio.images.usedOnDashboard.replace(".", "\\.")),
  );
  // One that is not used: asked, then gone from the library.
  await remove("Spare.png").click();
  const question = page.getByRole("alertdialog", {
    name: studio.images.deleteConfirm.replace("{name}", "Spare.png"),
  });
  await question
    .getByRole("button", { name: common.delete, exact: true })
    .click();
  await expect(remove("Spare.png")).toHaveCount(0);
  await expect(remove("Office.jpg")).toHaveCount(1);
});

test("Remove offers Undo, and an image Undo could bring back cannot be deleted until a save", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  await setup(page, locale, "used");
  const background = imageField(page, studio.slideTab.background);
  await expect(background).toContainText("Office.jpg");
  await background
    .getByRole("button", { name: studio.images.remove, exact: true })
    .click();
  await expect(background).toContainText(studio.images.none);
  await expect(
    studioNotice(
      page,
      studio.images.removed.replace("{label}", studio.slideTab.background),
    ),
  ).toBeVisible();
  // No longer on the slide, but Undo would bring it back: Delete says so.
  const flyout = await chooseBackground(page, locale);
  const remove = flyout.getByRole("button", {
    name: studio.images.deleteNamed.replace("{name}", "Office.jpg"),
    exact: true,
  });
  await expect(remove).toHaveAttribute("aria-disabled", "true");
  await expect(remove).toHaveAccessibleDescription(
    new RegExp(studio.images.undoCanRestore.replace(/\./g, "\\.")),
  );
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await noticeUndo(page, locale).click();
  await expect(background).toContainText("Office.jpg");
});

test("a deleted image hands the focus to the next tile, the last one to the drop field", async ({
  page,
}, testInfo) => {
  // In a real browser: the deleted tile and the question's opener
  // unmount; the focus must not fall to the page.
  const locale = testInfo.project.name as Locale;
  const { studio, common } = catalogs(locale);
  // Three images, newest first: Third.png, Spare.png, Office.jpg.
  await setup(page, locale, undefined, ["Third.png"]);
  const flyout = await chooseBackground(page, locale);
  const remove = async (name: string) => {
    await flyout
      .getByRole("button", {
        name: studio.images.deleteNamed.replace("{name}", name),
        exact: true,
      })
      .click();
    await page
      .getByRole("alertdialog", {
        name: studio.images.deleteConfirm.replace("{name}", name),
      })
      .getByRole("button", { name: common.delete, exact: true })
      .click();
  };
  const tile = (name: string) =>
    flyout.getByRole("button", { name, exact: true });
  const tiles = flyout.getByRole("button", { name: /^\w+\.(png|jpg)$/ });
  await expect(tiles).toHaveCount(3);
  for (const [index, name] of [
    "Third.png",
    "Spare.png",
    "Office.jpg",
  ].entries())
    await expect(tiles.nth(index)).toHaveAccessibleName(name);
  // A tile in the middle: the next tile, the one now at its place.
  await remove("Spare.png");
  await expect(tile("Spare.png")).toHaveCount(0);
  await expect(tile("Office.jpg")).toBeFocused();
  // The last tile: the one before it, now the last.
  await remove("Office.jpg");
  await expect(tile("Office.jpg")).toHaveCount(0);
  await expect(tile("Third.png")).toBeFocused();
  // The only tile: the drop field.
  await remove("Third.png");
  await expect(tile("Third.png")).toHaveCount(0);
  await expect(
    flyout.getByRole("button", { name: new RegExp(studio.images.chooseFile) }),
  ).toBeFocused();
});

test("an upload whose flyout was closed and slide left is not applied", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  const { workspaceId } = await setup(page, locale);
  // The upload is held until the slide was left and shown again.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route(`**/v1/workspaces/${workspaceId}/images`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held = true;
    await gate;
    await route.continue();
  });
  const flyout = await chooseBackground(page, locale);
  const chooser = page.waitForEvent("filechooser");
  await flyout
    .getByRole("button", { name: new RegExp(studio.images.chooseFile) })
    .click();
  await (await chooser).setFiles(PLAIN);
  await expect.poll(() => held).toBe(true);
  await expect(stateText(page, locale, "checking")).toBeVisible();
  // Slide A left (the flyout closed), slide B, slide A again.
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await railSlide(page, /^2 /).click();
  await railSlide(page, /^1 /).click();
  // Save no longer waits for it.
  await expect(stateText(page, locale, "saved")).toBeVisible();
  const answered = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/v1/workspaces/${workspaceId}/images`) &&
      response.request().method() === "POST",
  );
  release();
  expect((await answered).status()).toBe(200);
  // Landed, but not applied: slide A has no background, nothing to save.
  await expect(imageField(page, studio.slideTab.background)).toContainText(
    studio.images.none,
  );
  await expect(stateText(page, locale, "saved")).toBeVisible();
});

test("an upload started for widget A, then B, then A again is not applied (#1035)", async ({
  page,
}, testInfo) => {
  // The inspector stays mounted while the selection moves between two
  // image widgets (their Image field): A, then B, then A again
  // is a new showing of A, and the answer started in the first is
  // dropped.
  const locale = testInfo.project.name as Locale;
  const { studio } = catalogs(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const office = await libraryImage(
    page,
    workspaceId,
    "Office.jpg",
    path.join(FIXTURES, "plain.jpg"),
  );
  const image = (x: number) => ({
    type: "image",
    x,
    y: 0,
    w: 3,
    h: 3,
    title: null,
    imageId: office,
    options: { fit: "contain", align: "center" },
  });
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: {
        name: "Pictures board",
        slides: [{ name: "Alpha", widgets: [image(0), image(4)] }],
      },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route(`**/v1/workspaces/${workspaceId}/images`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held = true;
    await gate;
    await route.continue();
  });
  const widgets = canvasGroup(page, locale).getByRole("button");
  await expect(widgets).toHaveCount(2);
  await widgets.nth(0).click();
  // In the tab panel: the panel itself is named "Image" too (an untitled
  // image widget).
  const field = inspectorFields(page).getByRole("group", {
    name: studio.fields.image.image,
    exact: true,
  });
  await field
    .getByRole("button", { name: studio.images.change, exact: true })
    .click();
  const flyout = chooseImageFlyout(page, locale);
  await expect(flyout).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await flyout
    .getByRole("button", { name: new RegExp(studio.images.chooseFile) })
    .click();
  await (await chooser).setFiles(path.join(FIXTURES, "plain.png"));
  await expect.poll(() => held).toBe(true);
  await expect(stateText(page, locale, "checking")).toBeVisible();
  // The flyout closed; B, then A again: the field shows A once more, in a
  // new showing.
  await page.keyboard.press("Escape");
  await expect(flyout).toBeHidden();
  await widgets.nth(1).click();
  await widgets.nth(0).click();
  await expect(stateText(page, locale, "saved")).toBeVisible();
  const answered = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/v1/workspaces/${workspaceId}/images`) &&
      response.request().method() === "POST",
  );
  release();
  expect((await answered).status()).toBe(200);
  // Landed in the library, not on widget A: nothing to save.
  await expect(field).toContainText("Office.jpg");
  await expect(stateText(page, locale, "saved")).toBeVisible();
});
