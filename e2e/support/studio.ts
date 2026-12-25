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

/** The bar's state chip: "Saved", "Unsaved changes", "Saving…", … */
export function stateText(
  page: Page,
  locale: Locale,
  state: "saved" | "unsaved" | "saving" | "checking" | "offline",
): Locator {
  const text =
    state === "saving" ? common(locale).saving : studio(locale).bar[state];
  // Not a button's name, nor a disabled control's hidden reason ("Saving…").
  return studioBar(page)
    .getByText(text, { exact: true })
    .and(page.locator(":not(button):not([hidden])"));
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

// ── Task 8: the bar's menu and the banner ───────────────────────────────

/** The bar's More button. */
export function moreButton(page: Page, locale: Locale): Locator {
  return studioBar(page).getByRole("button", {
    name: studio(locale).bar.more,
    exact: true,
  });
}

/** Opens the bar's More menu; the menu. */
export async function openMore(page: Page, locale: Locale): Promise<Locator> {
  await moreButton(page, locale).click();
  const menu = page.getByRole("menu");
  await menu.waitFor();
  return menu;
}

/** More's "Discard changes" (open the menu first). */
export function discardItem(page: Page, locale: Locale): Locator {
  return page.getByRole("menuitem", {
    name: studio(locale).bar.discard,
    exact: true,
  });
}

/** Opens More and chooses "Discard changes" (the question follows). */
export async function discardChanges(page: Page, locale: Locale) {
  await openMore(page, locale);
  await discardItem(page, locale).click();
}

/** The Studio's banner by its title (an alert for Save's answers). */
export function studioBanner(page: Page, title: string): Locator {
  return page.getByRole("alert").filter({ hasText: title });
}

/**
 * A notice the Studio gave (a result, "Saved."), as the shell's search
 * pill shows it (the bottom bar and the announcer repeat it).
 */
export function studioNotice(page: Page, title: string): Locator {
  return page
    .getByTestId("search-pill")
    .getByText(title, { exact: true })
    .first();
}

// ── Task 10: the rail's Add slide and adding a widget ───────────────────

/** The rail's "Add slide" button. */
export function addSlideButton(page: Page, locale: Locale): Locator {
  return studioRail(page).getByRole("button", {
    name: studio(locale).rail.add,
    exact: true,
  });
}

/** "Add rows", "Zeilen hinzufügen": the add name of a widget type. */
export function addWidgetLabel(locale: Locale, type: string): string {
  return studio(locale)
    .addMenu.addType.replace(
      /\{type, select,(.*)\}\}/,
      (_, cases: string) =>
        new RegExp(`(?:^|\\s)${type} \\{([^}]*)\\}`).exec(cases)?.[1] ?? "",
    )
    .trim();
}

/**
 * Adds a widget of `type` at the first free spot from the rail: its tile
 * in the palette of the wide rail (from 1,440 px), else from the list the
 * compact rail's "Add widget" button opens.
 */
export async function addWidget(
  page: Page,
  locale: Locale,
  type: string,
): Promise<void> {
  const name = addWidgetLabel(locale, type);
  const tile = studioRail(page).getByRole("button", { name, exact: true });
  if (await tile.isVisible()) {
    await tile.click();
    return;
  }
  const t = studio(locale).addMenu;
  await studioRail(page)
    .getByRole("button", { name: t.add, exact: true })
    .click();
  await page
    .getByRole("dialog", { name: t.group, exact: true })
    .getByRole("button", { name, exact: true })
    .click();
}

// ── Task 19: Play and Show on screens ───────────────────────────────────

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The bar's "Show on screens" ("Show on screens (2)" while screens show
 * the dashboard), from 1,020 px; `count` asks for that count's name.
 */
export function showOnScreensButton(
  page: Page,
  locale: Locale,
  count?: number,
): Locator {
  const t = studio(locale).editor;
  return studioBar(page).getByRole("button", {
    name:
      count === undefined
        ? new RegExp(`^${escapeRegExp(t.showOnTvs)}`)
        : t.showOnTvsCount.replace("{count}", String(count)),
    exact: count !== undefined,
  });
}

/** The bar's Play, from 1,020 px. */
export function playButton(page: Page, locale: Locale): Locator {
  return studioBar(page).getByRole("button", {
    name: studio(locale).editor.play,
    exact: true,
  });
}

/** Play's layer, "Playing {name}". */
export function playLayer(page: Page, locale: Locale, name: string): Locator {
  return page.getByRole("dialog", {
    name: studio(locale).play.label.replace("{name}", name),
    exact: true,
  });
}

// ── Task 11: the stage head and the status line ─────────────────────────

/** The stage head's "All formats" toggle (`aria-pressed`). */
export function allFormatsToggle(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("button", {
    name: studio(locale).stage.allFormats,
    exact: true,
  });
}

/** The stage head's page stepper: "Previous page" or "Next page". */
export function pageStepButton(
  page: Page,
  locale: Locale,
  step: "previous" | "next",
): Locator {
  const t = studio(locale).stage;
  return studioStage(page).getByRole("button", {
    name: step === "next" ? t.nextPage : t.previousPage,
    exact: true,
  });
}

/** The status line's clipboard group ("Widget"). */
export function clipboardGroup(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("group", {
    name: studio(locale).stage.clipboard,
    exact: true,
  });
}

/**
 * Every widget on the canvas, by the name each widget's button has ("Share
 * (metric), column 1, row 1, 3 by 2 cells"), not the empty slide's "Add
 * widget" over it.
 */
export function canvasWidgets(page: Page, locale: Locale): Locator {
  const template = studio(locale).canvas.widgetLabel.split("{problem")[0]!;
  const pattern = template
    .split(/(\{[a-z]+\})/)
    .map((part) =>
      part === "{name}"
        ? ".+"
        : /^\{[a-z]+\}$/.test(part)
          ? "\\d+"
          : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");
  return canvasGroup(page, locale).getByRole("button", {
    name: new RegExp(`^${pattern}`),
  });
}
