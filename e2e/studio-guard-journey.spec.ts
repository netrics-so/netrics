import { expect, test, type Page } from "@playwright/test";

import { commonDe } from "../apps/web/src/messages/common/de.ts";
import { commonEn } from "../apps/web/src/messages/common/en.ts";
import { dataDe } from "../apps/web/src/messages/data/de.ts";
import { dataEn } from "../apps/web/src/messages/data/en.ts";
import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import type { Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { gotoReady } from "./support/ready.ts";
import { seedReferenceTable, startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  inspectorFields,
  moreButton,
  openStudio,
  saveButton,
  stateText,
  studioBar,
  studioRail,
} from "./support/studio.ts";

/**
 * The Studio's session guards (web UI redesign, stage 5, Task 8; spec
 * "Leave guard for every dirty state", call 23, #1035): a running check
 * says "Checking…" and holds Save with its reason, and leaving asks; the
 * browser's Back asks too, with the save's own words while one runs; Stay
 * keeps everything. And the bar keeps Save and More in view with a long
 * name in German (Review Focus 4); the tablet's sheet follows the
 * selection (`nextSheet`).
 */

function words(locale: Locale) {
  const de = locale === "de";
  return {
    studio: (de ? studioDe : studioEn).studio as typeof studioEn.studio,
    common: (de ? commonDe : commonEn).common as typeof commonEn.common,
    data: (de ? dataDe : dataEn).data as typeof dataEn.data,
  };
}

/** A new dashboard named `name` with `slides`; its id. */
async function dashboardOf(
  page: Page,
  workspaceId: string,
  name: string,
  slides?: unknown[],
): Promise<string> {
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    {
      headers: { origin: ORIGIN },
      data: { name, ...(slides ? { slides } : {}) },
    },
  );
  expect(created.status(), await created.text()).toBe(200);
  return ((await created.json()) as { dashboard: { id: string } }).dashboard.id;
}

/** Adds a slide: an unsaved change. */
async function addSlide(page: Page, locale: Locale) {
  const { studio } = words(locale);
  await studioRail(page)
    .getByRole("button", { name: studio.rail.add, exact: true })
    .click();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
}

const text = (title: string) => ({
  type: "text",
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title,
  text: "Hello",
  options: { size: "body", align: "start" },
});

test('a held rows check shows "Checking…", disables Save with its reason, and a menu link asks', async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio, common, data } = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const table = await seedReferenceTable(page, workspaceId, {
    name: "Teams",
    key: "teams",
    keyFields: ["id"],
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      { id: "team", name: "Team", type: "string", nullable: false },
    ],
    rows: [
      { id: "t1", team: "Red" },
      { id: "t2", team: "Blue" },
    ],
  });
  const dashboardId = await dashboardOf(page, workspaceId, "Teams board", [
    {
      widgets: [
        {
          type: "rows",
          x: 0,
          y: 0,
          w: 6,
          h: 4,
          title: "Teams",
          binding: {
            source: { table: { ref: table } },
            columns: [{ id: "id" }],
            sort: { columnId: "id", direction: "asc" },
            limit: 4,
            exclusions: [],
          },
        },
      ],
    },
  ]);
  await openStudio(page, workspaceId, dashboardId);
  await canvasGroup(page, locale).getByRole("button").click();
  const fields = inspectorFields(page).getByRole("group", {
    name: data.dashboard.rows.legend,
    exact: true,
  });
  await expect(fields).toBeVisible();
  await expect(stateText(page, locale, "saved")).toBeVisible();

  // The server's check of the new column is held until released.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route("**/dashboards/data/preview", async (route) => {
    held = true;
    await gate;
    await route.continue().catch(() => {});
  });
  await fields
    .getByRole("button", { name: data.dashboard.rows.add, exact: true })
    .click();
  await expect.poll(() => held).toBe(true);

  // Nothing else is unsaved: the chip says the check, Save says why.
  await expect(stateText(page, locale, "checking")).toBeVisible();
  const save = saveButton(page, locale);
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toHaveAccessibleDescription(studio.bar.waiting);

  // A link of the shell's menu asks: the check's result would be lost.
  await page.getByTestId("nav-dashboards").click();
  const leave = page.getByRole("alertdialog", {
    name: studio.session.leaveChecking,
  });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay, exact: true }).click();
  await expect(leave).toHaveCount(0);
  await expect(page).toHaveURL(
    `${ORIGIN}/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );

  // Answered: the column is added, an unsaved change, and Save is free.
  release();
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
  await expect(save).not.toHaveAttribute("aria-disabled", "true");
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a dirty draft and the browser's Back ask; Stay keeps everything", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio, common } = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await dashboardOf(page, workspaceId, "Back board");
  // The dashboards list first, so Back has somewhere to go.
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  await openStudio(page, workspaceId, dashboardId);
  const studioUrl = `${ORIGIN}/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`;
  await addSlide(page, locale);
  const slides = studioRail(page).getByRole("button", {
    name: /^\d+ \S+ \d+: /,
  });
  await expect(slides).toHaveCount(2);

  await page.goBack();
  const leave = page.getByRole("alertdialog", {
    name: studio.editor.leaveConfirm,
  });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay, exact: true }).click();
  await expect(leave).toHaveCount(0);
  await expect(page).toHaveURL(studioUrl);
  await expect(slides).toHaveCount(2);
  await expect(stateText(page, locale, "unsaved")).toBeVisible();
});

test("a held save and Back say the save finishes on its own", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio, common } = words(locale);
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await dashboardOf(page, workspaceId, "Saving board");
  await gotoReady(page, `/workspaces/${workspaceId}/dashboards`);
  await openStudio(page, workspaceId, dashboardId);
  await addSlide(page, locale);

  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let sent = false;
  await page.route(
    `**/v1/workspaces/${workspaceId}/dashboards/${dashboardId}`,
    async (route) => {
      if (route.request().method() === "PUT") {
        sent = true;
        await gate;
      }
      await route.fallback();
    },
  );
  await page.keyboard.press("ControlOrMeta+s");
  await expect.poll(() => sent).toBe(true);
  await expect(stateText(page, locale, "saving")).toBeVisible();

  await page.goBack();
  const leave = page.getByRole("alertdialog", {
    name: studio.session.leaveSaving,
  });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: common.stay, exact: true }).click();
  await expect(leave).toHaveCount(0);
  release();
  await expect(stateText(page, locale, "saved")).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

for (const width of [1020, 1280]) {
  test(`at ${width} px with a 100-character name without spaces the name is cut, nothing scrolls sideways, and Save and More are in view`, async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    await page.setViewportSize({ width, height: 800 });
    const { workspaceId } = await startWorkspace(page, locale);
    // Worst case in German: the bar's words are longest there.
    const name = "Q".repeat(100);
    const dashboardId = await dashboardOf(page, workspaceId, name);
    await openStudio(page, workspaceId, dashboardId);
    await addSlide(page, locale);

    const heading = studioBar(page).getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(name);
    // Cut: the text is wider than the box it shows in.
    const cut = await heading.evaluate((element) => {
      const text = element.firstElementChild as HTMLElement;
      return text.scrollWidth > text.clientWidth;
    });
    expect(cut).toBe(true);
    // A mouse user reads the whole name in the cut text's native title.
    const text = heading.locator(":scope > span");
    await text.hover();
    await expect(text).toHaveAttribute("title", name);
    await expect(saveButton(page, locale)).toBeInViewport({ ratio: 1 });
    await expect(moreButton(page, locale)).toBeInViewport({ ratio: 1 });
    // Nothing sideways: not the page, not the bar.
    const overflow = await page.evaluate(() => {
      const root = document.scrollingElement!;
      const bar = document.querySelector('[data-testid="studio-bar"]')!;
      return {
        page: root.scrollWidth - root.clientWidth,
        bar: bar.scrollWidth - bar.clientWidth,
      };
    });
    expect(overflow).toEqual({ page: 0, bar: 0 });
  });
}

test("at 768 px selecting a widget moves the peeking sheet to half", async ({
  page,
}, testInfo) => {
  const locale = testInfo.project.name as Locale;
  const { studio } = words(locale);
  await page.setViewportSize({ width: 768, height: 1024 });
  const { workspaceId } = await startWorkspace(page, locale);
  const dashboardId = await dashboardOf(page, workspaceId, "Tablet board", [
    { widgets: [text("Notes")] },
  ]);
  await openStudio(page, workspaceId, dashboardId);
  const handle = page.getByRole("button", {
    name: studio.bar.sheetHandle,
    exact: true,
  });
  const sheet = page.getByRole("complementary", {
    name: studio.editor.inspector,
    exact: true,
  });
  // Peeking with nothing selected.
  await expect(handle).toHaveAttribute("aria-expanded", "false");
  const peek = (await sheet.boundingBox())!.height;
  expect(peek).toBeLessThan(120);

  await canvasGroup(page, locale).getByRole("button").click();
  await expect(handle).toHaveAttribute("aria-expanded", "true");
  // Half the frame: the canvas stays whole above it.
  await expect
    .poll(async () => (await sheet.boundingBox())!.height)
    .toBeGreaterThan(300);
  const viewport = page.viewportSize()!;
  expect((await sheet.boundingBox())!.height).toBeLessThan(
    viewport.height * 0.6,
  );
});
