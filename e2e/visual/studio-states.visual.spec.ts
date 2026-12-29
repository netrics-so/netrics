import { expect, type Page } from "@playwright/test";
import { test } from "./capture-resize.ts";

import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { hydrated } from "../support/hydrated.ts";
import { checkAreaPage, openAreaPage } from "./area-page.ts";
import { SURFACE_AXE_EXCLUDE } from "./studio-page.ts";
import { CLOCK } from "./surface-clock.ts";
import { forEachPageVariant, type Variant } from "./variants.ts";

/**
 * The Studio's page states (web UI redesign, stage 5, Task 7): its
 * loading skeleton (the frame's shape; the review mode's below 720 px)
 * and its error state (#1396). Both come from the Studio's server reads
 * inside the document's own response, so they are snapped on their page
 * of their own, `/gallery/studio-states`, which renders the real
 * `(editor)/loading.tsx` and `studio/error.tsx`; the not-found state's
 * 404 is studio-states-journey's. The reduced set of a page state
 * (forEachPageVariant: ten images a state), axe on the light English
 * phone and at laptop, the 320 px check on that phone.
 */

const t = studioEn.studio.states;

/** The states page, signed out: it reads nothing. */
async function open(
  page: Page,
  context: Parameters<typeof openAreaPage>[1],
  v: Variant,
  state: "loading" | "error",
) {
  await openAreaPage(
    page,
    context,
    v,
    async () => ({ workspaceId: "", clock: CLOCK }),
    () => `/gallery/studio-states?state=${state}`,
  );
  return page.getByTestId("studio-states");
}

test.describe("studio-loading", () => {
  forEachPageVariant((v) => {
    test(`studio-loading ${v.id}`, async ({ page, context }) => {
      const root = await open(page, context, v, "loading");
      const region = root.getByRole("region", { name: t.loading });
      await expect(region).toHaveAttribute("aria-busy", "true");
      // The frame's layout follows the width once hydrated.
      await hydrated(region);
      await checkAreaPage(page, "studio-loading", v, {
        viewport: true,
        target: root,
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});

test.describe("studio-error", () => {
  forEachPageVariant((v) => {
    test(`studio-error ${v.id}`, async ({ page, context }) => {
      const root = await open(page, context, v, "error");
      await expect(
        root.getByRole("heading", { level: 1, name: t.errorTitle }),
      ).toBeVisible();
      const retry = root.getByRole("button", {
        name: workspaceEn.workspace.routeStates.retry,
        exact: true,
      });
      await hydrated(retry);
      await expect(
        root.getByRole("link", { name: t.backToDashboard, exact: true }),
      ).toBeVisible();
      await checkAreaPage(page, "studio-error", v, {
        viewport: true,
        target: root,
        axeExclude: SURFACE_AXE_EXCLUDE,
      });
    });
  });
});
