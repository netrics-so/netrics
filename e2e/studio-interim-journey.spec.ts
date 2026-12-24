import { expect, test, type Locator, type Page } from "@playwright/test";

import { studioDe } from "../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../apps/web/src/messages/studio/en.ts";
import { fill, type Locale } from "./support/labels.ts";
import { ORIGIN } from "./support/origin.ts";
import { startWorkspace } from "./support/session.ts";
import {
  canvasGroup,
  openStudio,
  stateText,
  studioInspector,
  studioRail,
} from "./support/studio.ts";

/**
 * The Studio between its tasks (web UI redesign, stage 5, Task 8 review
 * B-I4): the rail, stage and inspector still hold today's components in
 * the new frame, and every function stays reachable, whole, at a laptop's
 * width and a tablet's: add a slide, add a widget, edit its title. Fails
 * when a region clips the control it needs (it must lie inside its
 * region). Tasks 10 and 13 rebuild the regions; this journey stays.
 */

function words(locale: Locale) {
  return (locale === "de" ? studioDe : studioEn)
    .studio as typeof studioEn.studio;
}

/** "Add {type, select, … text {text} …}" for the text type. */
const addTextLabel = (message: string) =>
  fill(message, {})
    .replace(
      /\{type, select,.*\}\}/,
      (select) => /text \{([^}]*)\}/.exec(select)![1]!,
    )
    .trim();

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `control` lies whole inside `region` and is in view. */
async function whollyIn(control: Locator, region: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 });
  const inner = (await control.boundingBox())!;
  const outer = (await region.boundingBox())!;
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - 0.5);
  expect(inner.x + inner.width).toBeLessThanOrEqual(
    outer.x + outer.width + 0.5,
  );
}

/**
 * Nothing in `region` is cut: no element's content is wider than its box
 * (a squeezed rail cuts its slide names and buttons), and the region does
 * not scroll sideways.
 */
async function nothingCut(region: Locator) {
  const cut = await region.evaluate((root) =>
    [root, ...root.querySelectorAll<HTMLElement>("*")]
      .filter(
        (element) =>
          element.getClientRects().length > 0 &&
          // Not a visually hidden text (1 px, read by screen readers only).
          element.clientWidth > 1 &&
          element.scrollWidth > element.clientWidth + 1,
      )
      .map(
        (element) =>
          `${element.tagName.toLowerCase()} "${(element.textContent ?? "").slice(0, 30)}"`,
      ),
  );
  expect(cut).toEqual([]);
}

async function openBoard(page: Page, locale: Locale) {
  const { workspaceId } = await startWorkspace(page, locale);
  const created = await page.request.post(
    `/v1/workspaces/${workspaceId}/dashboards`,
    { headers: { origin: ORIGIN }, data: { name: "Interim board" } },
  );
  expect(created.status(), await created.text()).toBe(200);
  const dashboardId = ((await created.json()) as { dashboard: { id: string } })
    .dashboard.id;
  await openStudio(page, workspaceId, dashboardId);
}

for (const size of [
  { width: 1280, height: 800 },
  { width: 800, height: 1024 },
])
  test(`at ${size.width} px the interim Studio adds a slide, adds a widget and edits its title`, async ({
    page,
  }, testInfo) => {
    const locale = testInfo.project.name as Locale;
    const t = words(locale);
    await page.setViewportSize(size);
    await openBoard(page, locale);
    const rail = page.getByRole("navigation", {
      name: t.rail.title,
      exact: true,
    });

    // A slide.
    const addSlide = studioRail(page).getByRole("button", {
      name: t.rail.add,
      exact: true,
    });
    await whollyIn(addSlide, rail);
    await addSlide.click();
    await expect(stateText(page, locale, "unsaved")).toBeVisible();
    await expect(
      studioRail(page).getByRole("button", { name: /^\d+ \S+ \d+: / }),
    ).toHaveCount(2);
    await nothingCut(rail);

    // A widget, from the rail's add menu.
    const addText = studioRail(page).getByRole("button", {
      name: addTextLabel(t.addMenu.addType),
      exact: true,
    });
    await whollyIn(addText, rail);
    await addText.click();
    const placed = canvasGroup(page, locale).getByRole("button");
    await expect(placed).toHaveCount(1);
    await placed.click();

    // Its title, in the inspector (the sheet on the tablet).
    const titleField = studioInspector(page).getByLabel(
      new RegExp(
        `^(${escape(t.widgetPanel.title)}|${escape(t.widgetPanel.titleOptional)})$`,
      ),
    );
    await whollyIn(
      titleField,
      page.getByRole("complementary", {
        name: t.editor.inspector,
        exact: true,
      }),
    );
    await titleField.fill("Opening hours");
    await expect(placed).toHaveAccessibleName(/Opening hours/);
  });
