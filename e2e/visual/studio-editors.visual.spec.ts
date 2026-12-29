import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { ORIGIN } from "../support/origin.ts";
import {
  inspectorFields,
  widgetTypeField,
  widgetTypeLabel,
} from "../support/studio.ts";
import { checkAreaPage } from "./area-page.ts";
import {
  INSPECTOR,
  openStudioState,
  studioMasks,
  SURFACE_AXE_EXCLUDE,
} from "./studio-page.ts";
import { pageVariants, type Variant } from "./variants.ts";

/*
 * The first tab (Data, or Content) of the widget editors no other state
 * of the `studio` suite pictures: of the sixteen families, rows, the
 * table-bound measure, compare and countdown have one; these seven are
 * taken (the metric, and the six editors of the gauge, review, status,
 * text, clock and image) within the stage's allowance. Of the other five
 * that qualify, line, bar and table share the metric's editor; latest
 * items and state have editors of their own and stay without a picture
 * of their first tab (latest items' Style tab is pictured).
 * At laptop in both themes, `laptop-en-light` also in WebKit and Firefox.
 * Region states: the inspector as its region shows it.
 *
 * The metric and the gauge are the seed's own (the Details slide); the
 * others are the gauge turned into them with the Type field, as a person
 * does, with a title of their own. The image takes the library's one
 * image, uploaded before the Studio opens.
 */

type Family =
  "metric" | "gauge" | "review" | "status" | "text" | "clock" | "image";

const studio = (v: Variant) =>
  (v.locale === "de" ? studioDe : studioEn).studio as typeof studioEn.studio;

/** axe leaves out the dashboard surfaces. */
const AXE_EXCLUDE = SURFACE_AXE_EXCLUDE;

/** The inspector as its region shows it. */
const inspectorRegion = (page: Page, v: Variant) =>
  page.getByRole("complementary", {
    name: studio(v).editor.inspector,
    exact: true,
  });

/** As studio-banner's: axe waits on timers the paused clock stops. */
async function resumeForChecks(page: Page, v: Variant) {
  if (test.info().project.name === "chromium" && v.size.name === "laptop")
    await page.clock.resume();
}

/** The image the image widget takes: the server's test fixture. */
const IMAGE = path.join(
  import.meta.dirname,
  "..",
  "..",
  "apps",
  "server",
  "src",
  "images",
  "fixtures",
  "plain.png",
);

/** A title of its own for a widget the gauge was turned into. */
const TITLES: Record<"en" | "de", Partial<Record<Family, string>>> = {
  en: {
    review: "Latest review",
    status: "Sources",
    text: "Welcome",
    clock: "Office time",
    image: "Logo",
  },
  de: {
    review: "Neueste Bewertung",
    status: "Quellen",
    text: "Willkommen",
    clock: "Bürozeit",
    image: "Logo",
  },
};

/** The label the family's first field shows once its tab is drawn. */
function firstLabel(v: Variant, family: Family): string {
  const fields = studio(v).fields;
  switch (family) {
    case "metric":
      return fields.metric.metric;
    case "gauge":
      return fields.gauge.goal;
    case "review":
      return fields.review.connection;
    case "status":
      return fields.status.sources;
    case "text":
      return fields.text.text;
    case "clock":
      return fields.clock.timeZone;
    case "image":
      return fields.image.image;
  }
}

/** Opens the Studio with `family`'s widget selected on its first tab. */
async function openEditor(page: Page, v: Variant, family: Family) {
  await openStudioState(
    page,
    v,
    { widget: family === "metric" ? "metric" : "gauge" },
    family === "image"
      ? async (seeded) => {
          const uploaded = await page.request.post(
            `/v1/workspaces/${seeded.workspaceId}/images`,
            {
              headers: {
                origin: ORIGIN,
                "content-type": "image/png",
                "x-netrics-image-name": "Logo",
              },
              data: readFileSync(IMAGE),
            },
          );
          expect(uploaded.status(), await uploaded.text()).toBe(200);
        }
      : undefined,
  );
  if (family !== "metric" && family !== "gauge") {
    // The Type list opens and closes on the page's timers, which the
    // paused clock holds.
    await widgetTypeField(page, v.locale).click();
    await page.clock.runFor(500);
    await page
      .getByRole("option", {
        name: new RegExp(`^${widgetTypeLabel(v.locale, family)}`),
      })
      .click();
    await page.clock.runFor(1_000);
    await page
      .locator(INSPECTOR)
      .getByRole("textbox", {
        name: new RegExp(`^${studio(v).widgetPanel.title}`),
      })
      .fill(TITLES[v.locale][family]!);
    // A text of its own too: the type change keeps the title it had.
    if (family === "text")
      await inspectorFields(page)
        .getByRole("textbox", { name: studio(v).fields.text.text })
        .fill(
          v.locale === "de"
            ? "## Willkommen\n\nSchön, dass du da bist."
            : "## Welcome\n\nGood to see you here.",
        );
  }
  const fields = inspectorFields(page);
  await expect(
    fields.getByText(firstLabel(v, family), { exact: true }).first(),
  ).toBeVisible();
  // The lists the fields read have answered: nothing says it loads.
  await page.clock.runFor(1_000);
  await page.mouse.move(0, 0);
  await page.locator("body").evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.clock.runFor(500);
}

const FAMILIES: readonly Family[] = [
  "metric",
  "gauge",
  "review",
  "status",
  "text",
  "clock",
  "image",
];

for (const family of FAMILIES) {
  test.describe(`studio-editor-${family}`, () => {
    pageVariants(
      ["laptop-en-light", "laptop-en-dark"],
      (v) => {
        test(`studio-editor-${family} ${v.id}`, async ({ page }) => {
          await openEditor(page, v, family);
          await resumeForChecks(page, v);
          await checkAreaPage(page, `studio-editor-${family}`, v, {
            window: true,
            target: inspectorRegion(page, v),
            mask: studioMasks(page),
            axeExclude: AXE_EXCLUDE,
          });
        });
      },
      // The Studio has no editors on a phone (review mode): the checks at
      // laptop, both themes.
      { checks: ["laptop-en-light", "laptop-en-dark"] },
    );
  });
}
