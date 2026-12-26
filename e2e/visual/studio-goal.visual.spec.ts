import { expect, test, type Locator, type Page } from "@playwright/test";

import { goalsDe } from "../../apps/web/src/messages/goals/de.ts";
import { goalsEn } from "../../apps/web/src/messages/goals/en.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  RAIL,
  STAGE,
  studioMasks,
  studioVariants,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import {
  goalButton,
  goalFlyout,
  inspectorFields,
  widgetTypeField,
  widgetTypeLabel,
} from "../support/studio.ts";
import { pageVariants, type Variant } from "./variants.ts";

/*
 * Task 17's states (web UI redesign, stage 5). The goal flyout over the
 * Studio: a gauge's New goal opens the Goals page's flyout in place. A
 * layer state: it snaps the window with everything behind the layer that
 * other tasks rebuild hidden (the rail, the stage, the inspector and the
 * bar; Task 22 shows them again), as Task 13's Choose image. And (fix
 * round 1) a countdown's Content tab, where clipping is most likely in
 * the 304 px inspector: Date and Time (stacked: side by side they clipped in Firefox), in German at laptop
 * and in English in the three engines (native date fields differ).
 */

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;
const goals = (v: Variant) =>
  (v.locale === "de" ? goalsDe : goalsEn).goals as typeof goalsEn.goals;

/** axe leaves out the surfaces and the old fields of other families. */
const AXE_EXCLUDE = [...SURFACE_AXE_EXCLUDE, `${INSPECTOR} .studio-page`];

/**
 * Behind the layer, what other tasks rebuild is hidden rather than
 * masked: a mask paints over the flyout where it lies above them.
 */
const BEHIND_LAYER = `${RAIL}, ${STAGE}, aside:has(${INSPECTOR}), [data-testid="studio-bar"] { visibility: hidden !important; }`;

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/** New goal from the selected gauge (the sheet opened on a tablet). */
async function openNewGoal(page: Page, v: Variant): Promise<Locator> {
  if (v.size.name === "tablet") {
    const handle = page.getByRole("button", {
      name: studio(v).bar.sheetHandle,
      exact: true,
    });
    if ((await handle.getAttribute("aria-expanded")) !== "true")
      await handle.click();
  }
  await goalButton(page, v.locale, "newGoal").click();
  // The pointer off the flyout, so no field shows its hover.
  await page.mouse.move(0, 0);
  const flyout = goalFlyout(page, goals(v).flyout.newTitle);
  await expect(flyout).toBeVisible();
  // Its enter motion and its first field's focus run on the page's
  // timers, which the paused clock holds.
  await page.clock.runFor(1000);
  await expect(flyout).not.toHaveAttribute("data-starting-style");
  // Its first field has the focus; the metric's lists are read.
  await expect(
    flyout.getByRole("textbox", { name: goals(v).flyout.name }),
  ).toBeFocused();
  await expect(
    flyout.getByRole("combobox", { name: goals(v).flyout.metric }),
  ).not.toBeEmpty();
  return flyout;
}

test.describe("studio-goal-flyout", () => {
  studioVariants((v) => {
    test(`studio-goal-flyout ${v.id}`, async ({ page }) => {
      await openStudioState(page, v, { widget: "gauge" });
      const flyout = await openNewGoal(page, v);
      // Task 22 removes this style tag with the masks it lifts.
      await page.addStyleTag({ content: BEHIND_LAYER });
      await resumeForChecks(page, v);
      await checkAreaPage(page, "studio-goal-flyout", v, {
        layer: flyout,
        target: flyout,
        mask: studioMasks(page),
        axeExclude: AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-countdown-content", () => {
  pageVariants(
    ["laptop-de-light", "laptop-en-light"],
    (v) => {
      test(`studio-countdown-content ${v.id}`, async ({ page }) => {
        await openStudioState(page, v, { widget: "gauge" });
        // A taller window at the laptop's width (the 304 px inspector):
        // the whole panel above the inspector's footer, in German too.
        await page.setViewportSize({ width: v.size.width, height: 1000 });
        // The Type list opens and closes on the page's timers, which the
        // paused clock holds.
        await widgetTypeField(page, v.locale).click();
        await page.clock.runFor(500);
        await page
          .getByRole("option", {
            name: new RegExp(`^${widgetTypeLabel(v.locale, "countdown")}`),
          })
          .click();
        await page.clock.runFor(500);
        const t = studio(v).fields.countdown;
        const fields = inspectorFields(page);
        // Its own title, not the gauge's it was switched from.
        await page
          .locator(INSPECTOR)
          .getByRole("textbox", {
            name: new RegExp(`^${studio(v).widgetPanel.title}`),
          })
          .fill(v.locale === "de" ? "Launch" : "Launch day");
        // A fixed moment: the new countdown's own default is today's.
        await fields.getByLabel(t.date, { exact: true }).fill("2027-03-01");
        await fields.getByLabel(t.time, { exact: true }).fill("09:30");
        await expect(
          fields.getByRole("group", { name: t.target, exact: true }),
        ).toBeVisible();
        await page.mouse.move(0, 0);
        await page.locator("body").evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
        });
        await page.clock.runFor(500);
        await resumeForChecks(page, v);
        // Task 17's fields only (the tab panel, not the inspector's
        // chrome other tasks own), the group and the zone whole.
        await fields.evaluate((element) =>
          element.scrollIntoView({ block: "start" }),
        );
        await checkAreaPage(page, "studio-countdown-content", v, {
          window: true,
          target: fields,
          mask: studioMasks(page),
          axeExclude: AXE_EXCLUDE,
        });
      });
    },
    { checks: ["laptop-en-light"] },
  );
});
