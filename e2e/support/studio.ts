import type { Locator, Page } from "@playwright/test";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { studioDe } from "../../apps/web/src/messages/studio/de.ts";
import { studioEn } from "../../apps/web/src/messages/studio/en.ts";
import { hydrated } from "./hydrated.ts";
import type { Locale } from "./labels.ts";
import { gotoReady } from "./ready.ts";

/**
 * The Studio's regions for the journeys (web UI redesign, stage 5): the
 * bar, the rail, the stage and the inspector by their test ids, and what
 * is inside them by role and accessible name, the names read from the
 * studio and common catalogs. Never a class or an id, so the journeys
 * survive the Studio's rebuild; each region's functions change with the
 * task that rebuilds that region, and a task appends its new helpers at
 * the end under a comment with its task number.
 */

function studio(locale: Locale): (typeof studioEn)["studio"] {
  return (locale === "de" ? studioDe : studioEn)
    .studio as (typeof studioEn)["studio"];
}

function common(locale: Locale): (typeof commonEn)["common"] {
  return (locale === "de" ? commonDe : commonEn)
    .common as (typeof commonEn)["common"];
}

/** "Save" in either language, exactly: the page's own language decides. */
const SAVE_ANY = new RegExp(
  `^(${[commonEn.common.save, commonDe.common.save].join("|")})$`,
);

/**
 * Opens the Studio of a dashboard and waits until it answers: the shell
 * listens and the Save button is hydrated, so a first click or key is
 * heard.
 */
export async function openStudio(
  page: Page,
  workspaceId: string,
  dashboardId: string,
): Promise<void> {
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await hydrated(studioBar(page).getByRole("button", { name: SAVE_ANY }));
}

// ── The bar ─────────────────────────────────────────────────────────────

/** The Studio's bar: title, state, history, Play, Save. */
export function studioBar(page: Page): Locator {
  return page.getByTestId("studio-bar");
}

/** The bar's Save button (named "Saving…" while a save runs). */
export function saveButton(page: Page, locale: Locale): Locator {
  return studioBar(page).getByRole("button", {
    name: common(locale).save,
    exact: true,
  });
}

/** The bar's state line: "Saved", "Unsaved changes" or "Saving…". */
export function stateText(
  page: Page,
  locale: Locale,
  state: "saved" | "unsaved" | "saving",
): Locator {
  const text =
    state === "saving"
      ? common(locale).saving
      : studio(locale).editor[state === "saved" ? "saved" : "unsaved"];
  // The Save button reads "Saving…" too while a save runs: the state is
  // the text that is not a button.
  return studioBar(page)
    .getByText(text, { exact: true })
    .and(page.locator(":not(button)"));
}

// ── The rail ────────────────────────────────────────────────────────────

/** The slide rail. */
export function studioRail(page: Page): Locator {
  return page.getByTestId("studio-rail");
}

/**
 * A slide's row in the rail, by its accessible name ("1 of 2: Sales, 20
 * seconds"): pass a RegExp such as `/^1 of 2\b/` to take it by position.
 */
export function railSlide(page: Page, name: string | RegExp): Locator {
  return studioRail(page).getByRole("button", { name });
}

// ── The stage ───────────────────────────────────────────────────────────

/** The stage: the format choice and the canvas or a preview. */
export function studioStage(page: Page): Locator {
  return page.getByTestId("studio-stage");
}

/** The canvas's editing overlay: the group of widget buttons. */
export function canvasGroup(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("group", {
    name: studio(locale).canvas.label,
    exact: true,
  });
}

/**
 * A widget on the canvas by its accessible name ("Share, column 1, row 1,
 * 3 by 2 cells"); a RegExp such as `/^Share,/` takes it by its name alone.
 */
export function canvasWidget(
  page: Page,
  locale: Locale,
  name: string | RegExp,
): Locator {
  return canvasGroup(page, locale).getByRole("button", { name });
}

/**
 * A format in the stage's format choice by its accessible name: today's
 * chips are tabs already (`role="tab"` in the switcher's tablist).
 */
export function formatTab(page: Page, name: string | RegExp): Locator {
  return studioStage(page).getByRole("tab", { name });
}

// ── The inspector ───────────────────────────────────────────────────────

/** The inspector: the widget's, the slide's and the dashboard's settings. */
export function studioInspector(page: Page): Locator {
  return page.getByTestId("studio-inspector");
}

/** A field of the inspector by its label. */
export function inspectorField(page: Page, label: string | RegExp): Locator {
  return studioInspector(page).getByLabel(label, {
    exact: typeof label === "string",
  });
}
