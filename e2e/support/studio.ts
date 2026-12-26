import type { Locator, Page } from "@playwright/test";

import { commonDe } from "../../apps/web/src/messages/common/de.ts";
import { commonEn } from "../../apps/web/src/messages/common/en.ts";
import { dataDe } from "../../apps/web/src/messages/data/de.ts";
import { dataEn } from "../../apps/web/src/messages/data/en.ts";
import { screensDe } from "../../apps/web/src/messages/screens/de.ts";
import { screensEn } from "../../apps/web/src/messages/screens/en.ts";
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
 * A format in the stage head's format tabs by its accessible name ("TV
 * 16:9, Primary"): pass a RegExp such as `/\b9:16\b/` to take it by its
 * ratio.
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

// ── Task 13: the inspector's tabs, the Type, images, the slide's scope ──

/** The inspector's tabs by their key, the words each reads. */
type InspectorTabKey =
  "slide" | "filters" | "dashboard" | "data" | "content" | "style" | "layout";

/**
 * An inspector tab by its label; its name may go on with a problem mark
 * ("Layout, needs attention").
 */
export function inspectorTab(
  page: Page,
  locale: Locale,
  tab: InspectorTabKey,
): Locator {
  return studioInspector(page).getByRole("tab", {
    name: new RegExp(`^${escapeText(studio(locale).inspector[tab])}`),
  });
}

/** Shows an inspector tab (a click, then it is the selected one). */
export async function openInspectorTab(
  page: Page,
  locale: Locale,
  tab: InspectorTabKey,
): Promise<void> {
  const trigger = inspectorTab(page, locale, tab);
  await trigger.click();
  await trigger.and(page.locator('[aria-selected="true"]')).waitFor();
}

/** A widget type's name, as the Studio says it ("Bar chart"). */
export function widgetTypeLabel(locale: Locale, type: string): string {
  const names = studio(locale).document.typeName;
  return new RegExp(`\\b${type} \\{([^}]*)\\}`).exec(names)?.[1] ?? type;
}

/** The widget inspector's Type field (a combobox naming the type). */
export function widgetTypeField(page: Page, locale: Locale): Locator {
  return studioInspector(page).getByRole("combobox", {
    name: studio(locale).widgetPanel.type,
    exact: true,
  });
}

/** Chooses a widget type in the Type field. */
export async function chooseWidgetType(
  page: Page,
  locale: Locale,
  type: string,
): Promise<void> {
  await widgetTypeField(page, locale).click();
  await page
    .getByRole("option", {
      name: new RegExp(`^${escapeText(widgetTypeLabel(locale, type))}`),
    })
    .click();
}

/** An image setting of the inspector ("Background", "Logo") by its label. */
export function imageField(page: Page, label: string): Locator {
  return studioInspector(page).getByRole("group", { name: label, exact: true });
}

/** The Choose image flyout. */
export function chooseImageFlyout(page: Page, locale: Locale): Locator {
  return page.getByRole("dialog", {
    name: studio(locale).images.chooseTitle,
  });
}

/**
 * Limits the selected slide to `value` of a shared filter (a values
 * filter): ticks the filter in the Slide tab's scope and takes the value
 * as typed.
 */
export async function scopeSlide(
  page: Page,
  locale: Locale,
  filter: string,
  value: string,
): Promise<void> {
  const flyout = (locale === "de" ? screensDe : screensEn).screens.flyout;
  const scope = studioInspector(page).getByRole("group", {
    name: flyout.scopeLabel,
    exact: true,
  });
  await scope.getByRole("checkbox", { name: filter, exact: true }).click();
  await scope
    .getByRole("combobox", {
      name: flyout.scopeValues.replace("{name}", filter),
    })
    .click();
  await page
    .getByRole("combobox", { name: flyout.valuesSearch, exact: true })
    .fill(value);
  await page
    .getByRole("option", {
      name: flyout.useValue.replace("{value}", value),
      exact: true,
    })
    .or(page.getByRole("option", { name: value, exact: true }))
    .first()
    .click();
  await page.keyboard.press("Escape");
}

function escapeText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The inspector's tab panel in sight: a widget's old field groups are
 * found here, not beside the panel's own group, which its type names too.
 */
export function inspectorFields(page: Page): Locator {
  return studioInspector(page).getByRole("tabpanel");
}

// ── Task 12: previews, all formats, custom formats ──────────────────────

/** A preview's device choice in the stage head ("Shown on"). */
export function deviceSelect(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("combobox", {
    name: studio(locale).formats.shownOn,
    exact: true,
  });
}

/** A preview's "Customize" in the stage head. */
export function customizeButton(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("button", {
    name: studio(locale).formats.customize,
    exact: true,
  });
}

/** "Make primary" in the stage head (disabled with a reason when blocked). */
export function makePrimaryButton(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("button", {
    name: studio(locale).formats.makePrimary,
    exact: true,
  });
}

/** A custom format's "Back to auto". */
export function backToAutoButton(page: Page, locale: Locale): Locator {
  return studioStage(page).getByRole("button", {
    name: studio(locale).formats.backToAuto,
    exact: true,
  });
}

/** The cards of "All formats" (a list named "All formats"). */
export function formatCards(page: Page, locale: Locale): Locator {
  return studioStage(page)
    .getByRole("list", { name: studio(locale).stage.allFormats, exact: true })
    .getByRole("listitem");
}

/** A card's button in "All formats", by how its name begins ("Portrait 9:16"). */
export function formatCard(page: Page, locale: Locale, name: string): Locator {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return formatCards(page, locale).getByRole("button", {
    name: new RegExp(`^${escaped}(,|$)`),
  });
}

/**
 * A device preview's frame, a figure named by its label ("Portrait TV ·
 * 1,080 × 1,920"); a RegExp for a name in either language.
 */
export function deviceFrame(page: Page, name: string | RegExp): Locator {
  return studioStage(page).getByRole("figure", {
    name,
    ...(typeof name === "string" ? { exact: true } : {}),
  });
}

/** The Undo of the notice a removal raised (in the shell's search pill). */
export function noticeUndo(page: Page, locale: Locale): Locator {
  return page
    .getByTestId("search-pill")
    .getByRole("button", { name: studio(locale).session.undo, exact: true });
}

// ── Task 15: a measure widget's fields ──────────────────────────────────

/** A measure widget's view: its name in the View control. */
export type MeasureView = "value" | "line" | "bar" | "table";

/** The View control (Style tab): Value, Line, Bars, Table. */
export function measureViewControl(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("radiogroup", {
    name: studio(locale).fields.measure.view,
    exact: true,
  });
}

/** Shows the Style tab and chooses a measure widget's view there. */
export async function chooseMeasureView(
  page: Page,
  locale: Locale,
  view: MeasureView,
): Promise<void> {
  await openInspectorTab(page, locale, "style");
  await measureViewControl(page, locale)
    .getByRole("radio", {
      name: studio(locale).fields.measure.views[view],
      exact: true,
    })
    .click();
}

/**
 * What a measure widget is split or grouped by (Data tab): a group of
 * checkboxes (a value, a table) or a radiogroup (a chart), by its label.
 */
export function measureGrouping(page: Page, name: string): Locator {
  const fields = inspectorFields(page);
  return fields
    .getByRole("group", { name, exact: true })
    .or(fields.getByRole("radiogroup", { name, exact: true }));
}

/** A measure widget's Source (Data tab). */
export function measureSource(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("combobox", {
    name: studio(locale).fields.measure.source,
    exact: true,
  });
}

// ── Task 18: the Filters and Dashboard tabs ─────────────────────────────

/** The Dashboard tab's Name field (open the tab first). */
export function dashboardNameField(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("textbox", {
    name: studio(locale).dashboardTab.name,
    exact: true,
  });
}

/**
 * A shared filter's section on the Filters tab: the inspector's group
 * named by the filter's label, the one with a Type field.
 */
export function filterSection(
  page: Page,
  locale: Locale,
  label: string,
): Locator {
  return studioInspector(page)
    .getByRole("group", { name: label, exact: true })
    .filter({
      has: page.getByRole("combobox", {
        name: studio(locale).filtersTab.type,
        exact: true,
      }),
    });
}

/**
 * A filter section's field for a source, inside its kind's group
 * ("Fields in each model" / "Fields in each table"): a model and a table
 * may share a name.
 */
export function filterSourceField(
  section: Locator,
  locale: Locale,
  kind: "model" | "table",
  source: string,
): Locator {
  const words = studio(locale).filtersTab;
  return section
    .getByRole("group", {
      name: kind === "model" ? words.models : words.tables,
      exact: true,
    })
    .getByRole("combobox", { name: source, exact: true });
}

// ── Task 14: the metric family's and a compare widget's fields ─────────

/** A field of the metric binding (Data tab) by its catalog name. */
export function metricField(
  page: Page,
  locale: Locale,
  name: "source" | "metric" | "aggregation" | "period" | "currency",
): Locator {
  return inspectorFields(page).getByRole("combobox", {
    name: studio(locale).fields.metric[name],
    exact: true,
  });
}

/** A compare widget's side: the section "Top" or "Bottom". */
export function compareSide(
  page: Page,
  locale: Locale,
  side: "top" | "bottom",
): Locator {
  return inspectorFields(page).getByRole("group", {
    name: studio(locale).fields.compare[side],
    exact: true,
  });
}

/** A compare widget's "Save as measure" section. */
export function saveAsMeasure(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("group", {
    name: studio(locale).fields.compare.saveTitle,
    exact: true,
  });
}

// ── Task 16: a rows widget's columns, the package's lists ───────────────

function rowsWords(
  locale: Locale,
): (typeof dataEn)["data"]["dashboard"]["rows"] {
  return ((locale === "de" ? dataDe : dataEn).data as (typeof dataEn)["data"])
    .dashboard.rows;
}

/** A rows widget's Columns group (Data tab). */
export function rowsColumns(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("group", {
    name: rowsWords(locale).columns,
    exact: true,
  });
}

/**
 * A rows widget's column by its place: the section that says "Column n"
 * (it is named by the column's heading or field).
 */
export function rowsColumnAt(
  page: Page,
  locale: Locale,
  number: number,
): Locator {
  return rowsColumns(page, locale)
    .getByRole("group")
    .filter({
      has: page.getByText(
        rowsWords(locale).columnNumber.replace("{number}", String(number)),
        { exact: true },
      ),
    });
}

/** A column's Field (the field it shows). */
export function rowsColumnField(column: Locator, locale: Locale): Locator {
  return column.getByRole("combobox", {
    name: rowsWords(locale).field,
    exact: true,
  });
}

/**
 * Chooses an option that may ask a question at once (a personal field,
 * a source with one): opens the list and clicks the option by its name.
 * The question's dialog then takes the page, so the list's own close is
 * not waited for (`choose` would look for the control behind the dialog).
 */
export async function chooseAsking(
  page: Page,
  control: Locator,
  option: string,
): Promise<void> {
  await control.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** The rows widget's "Add column" (Data tab). */
export function addColumnField(page: Page, locale: Locale): Locator {
  return rowsColumns(page, locale).getByRole("combobox", {
    name: rowsWords(locale).add,
    exact: true,
  });
}

/**
 * "Add column": a new last column of `field` (checked by the server, and
 * asked for when personal). Once the last free field is taken, "Add
 * column" goes, so its close is not waited for either.
 */
export async function addRowsColumn(
  page: Page,
  locale: Locale,
  field: string,
): Promise<void> {
  await chooseAsking(page, addColumnField(page, locale), field);
}

// ── Task 20: the tablet's sheet, touch, and the phone's review mode ─────

/** The inspector as a region (the tablet's bottom sheet below 1,020 px). */
export function inspectorRegion(page: Page, locale: Locale): Locator {
  return page.getByRole("complementary", {
    name: studio(locale).editor.inspector,
    exact: true,
  });
}

/** The tablet sheet's handle: it cycles peek, half and full. */
export function sheetHandle(page: Page, locale: Locale): Locator {
  return page.getByRole("button", {
    name: studio(locale).bar.sheetHandle,
    exact: true,
  });
}

/** The widget inspector's Title field (open on a selected widget). */
export function widgetTitleField(page: Page, locale: Locale): Locator {
  return studioInspector(page).getByRole("textbox", {
    name: new RegExp(`^${escapeText(studio(locale).widgetPanel.title)}`),
  });
}

/**
 * Opens the Studio where it shows review mode (a phone, a short window)
 * and waits until its bar answers: More is hydrated (Save shows there only
 * when there is something to save).
 */
export async function openReview(
  page: Page,
  workspaceId: string,
  dashboardId: string,
  locale: Locale,
): Promise<void> {
  await gotoReady(
    page,
    `/workspaces/${workspaceId}/dashboards/${dashboardId}/studio`,
  );
  await hydrated(moreButton(page, locale));
}

/** Review mode's note: arranging widgets needs a larger screen. */
export function reviewNote(page: Page, locale: Locale): Locator {
  return page.getByText(studio(locale).review.note, { exact: true });
}

/** Review mode's list of slides. */
export function reviewSlides(page: Page, locale: Locale): Locator {
  return page.getByRole("list", {
    name: studio(locale).review.slides,
    exact: true,
  });
}

/** A slide row's "Edit slide 3" in review mode. */
export function editSlideButton(
  page: Page,
  locale: Locale,
  number: number,
): Locator {
  return reviewSlides(page, locale).getByRole("button", {
    name: studio(locale).review.editSlide.replace("{number}", String(number)),
    exact: true,
  });
}

/** The slide sheet of review mode ("Slide 3"). */
export function slideSheet(
  page: Page,
  locale: Locale,
  number: number,
): Locator {
  return page.getByRole("dialog", {
    name: studio(locale).review.sheetTitle.replace("{number}", String(number)),
    exact: true,
  });
}

/** The rail's scrolling region (the slides' navigation landmark). */
export function railScroller(page: Page, locale: Locale): Locator {
  return page.getByRole("navigation", {
    name: studio(locale).rail.title,
    exact: true,
  });
}

/** A layer's "Done" (the slide sheet's). */
export function doneButton(layer: Locator, locale: Locale): Locator {
  return layer.getByRole("button", { name: common(locale).done, exact: true });
}

/** The Studio's heading (the dashboard's name), in the bar shown. */
export function studioHeading(page: Page): Locator {
  return studioBar(page).getByRole("heading", { level: 1 });
}

// ── Task 17: a gauge's Goal and the goal flyout ────────────────────────

/** A gauge's Goal field (Data tab). */
export function goalField(page: Page, locale: Locale): Locator {
  return inspectorFields(page).getByRole("combobox", {
    name: studio(locale).fields.gauge.goal,
    exact: true,
  });
}

/** A gauge's "New goal" or "Edit goal" button (Data tab). */
export function goalButton(
  page: Page,
  locale: Locale,
  which: "newGoal" | "editGoal",
): Locator {
  return inspectorFields(page).getByRole("button", {
    name: studio(locale).fields.gauge[which],
    exact: true,
  });
}

/**
 * The goal flyout over the Studio (the Goals page's): "New goal", or a
 * goal's flyout by its name.
 */
export function goalFlyout(page: Page, name: string): Locator {
  return page.getByRole("dialog", { name, exact: true });
}

// ── Final review of stage 5: the widget's menu, the regions' toggles ────

/** The widget inspector's head menu (Copy, Duplicate, Delete widget). */
export function widgetMenuButton(page: Page, locale: Locale): Locator {
  return studioInspector(page).getByRole("button", {
    name: studio(locale).inspector.widgetMenu,
    exact: true,
  });
}

/** The bar's button that hides or shows the inspector. */
export function inspectorToggle(page: Page, locale: Locale): Locator {
  const { hideInspector, showInspector } = studio(locale).bar;
  return studioBar(page).getByRole("button", {
    name: new RegExp(
      `^(${escapeText(hideInspector)}|${escapeText(showInspector)})$`,
    ),
  });
}

/** The bar's button that hides or shows the slides. */
export function railToggle(page: Page, locale: Locale): Locator {
  const { hideSlides, showSlides } = studio(locale).bar;
  return studioBar(page).getByRole("button", {
    name: new RegExp(`^(${escapeText(hideSlides)}|${escapeText(showSlides)})$`),
  });
}
