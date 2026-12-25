"use client";

import { Button } from "@netrics/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { InspectorPanel } from "@netrics/ui/components/inspector-panel";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS, isDataWidgetType } from "@netrics/domain";

import { reportInvalidFormat } from "@/components/data/format-editor";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatRatio } from "@/lib/studio-formats";
import { widgetTypeName, type WidgetPatch } from "@/lib/studio-document";
import { findMetric, labelPreview } from "@/lib/studio-inspector";
import type { DataWidget } from "@/lib/studio-widgets";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import {
  liveUnfinished,
  type UnfinishedText,
} from "../session/unfinished-texts";
import type { FormatPlacement } from "../studio-types";
import { hasLegacyFields, LegacyFields } from "./fields/legacy-fields";
import {
  hasWidgetFields,
  WidgetFields,
  WidgetFieldsScope,
} from "./fields/widget-fields";
import { useWidgetFieldsProps } from "./fields/widget-fields-props";
import { LayoutTab } from "./layout-tab";
import { StudioProblems } from "./studio-problems";
import { TypeField } from "./type-field";
import { WIDGET_TABS } from "./widget-tabs";

/** The widget inspector's tabs (the first is "Data" or "Content"). */
export type WidgetTab = "data" | "style" | "layout";

const noItems: readonly UnfinishedText[] = [];

/** What can take the focus inside a field Done leads to. */
const FOCUSABLE =
  'input:not([type="hidden"]), select, textarea, button, [tabindex]:not([tabindex="-1"])';

/** The Title field's id: an issue's link and Done lead to it. */
const TITLE_ID = "inspector-widget-title";

/**
 * The head's position line (spec "The widget inspector"): "Column 5, row 2
 * · 4 × 3", in a custom format with its ratio and, on more than one page,
 * the page ("… · page 2 of 3 in 9:16"), or "Hidden in 9:16".
 */
export function positionLine(
  widget: Pick<DashboardWidget, "x" | "y" | "w" | "h">,
  placement: FormatPlacement | undefined,
  t: WebTranslator<"studio.inspector">,
): string {
  if (!placement) {
    return t("position", {
      column: widget.x + 1,
      row: widget.y + 1,
      w: widget.w,
      h: widget.h,
    });
  }
  if (placement.hidden) return t("positionHidden", { ratio: placement.ratio });
  const values = {
    ratio: placement.ratio,
    column: placement.x + 1,
    row: placement.y + 1,
    w: placement.w,
    h: placement.h,
  };
  return placement.pages > 1
    ? t("positionPage", {
        ...values,
        page: placement.page + 1,
        pages: placement.pages,
      })
    : t("positionInFormat", values);
}

/*
 * A widget selected: the widget inspector (spec "The widget inspector";
 * web UI redesign, stage 5, Task 13). Head: the type's icon and name, the
 * position line, a menu (Copy, Duplicate, Hide in this format, Delete).
 * Notes: "Content changes apply in every format." in a custom format, and
 * the widget's problems. Pinned: the Title with "Shown as …" and the fit
 * warning, and the tabs (Data or Content, Style, Layout). Footer: Done,
 * which refuses while the widget holds an unfinished text (it shows that
 * tab and focuses the field), and Delete, which never asks: the widget
 * goes, the focus moves to the canvas group and the notice offers Undo.
 * The families' fields are today's until Tasks 14 to 17 rebuild them
 * (`legacy-fields.tsx`); a rebuilt family's are in `widget-fields.tsx`.
 */
export function WidgetInspector({
  widget,
  tab,
  onTab,
  removed,
}: {
  widget: DashboardWidget;
  tab: WidgetTab;
  onTab(tab: WidgetTab): void;
  /** The removal notice (`useRemovalNotice`, held by the region). */
  removed(input: { text: string }): void;
}) {
  const t = useT("studio.inspector");
  const panel = useT("studio.widgetPanel");
  const session = useT("studio.session");
  const common = useT("common");
  const locale = useLocale();
  const studio = useStudio();
  const { unfinished } = studio;
  const model = useStudioModelContext();
  const { slide, draft, dispatch, problems, format, clipboard, theme } = model;
  const props = useWidgetFieldsProps(widget);
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const held = liveUnfinished(entries, draft.slides).filter(
    (entry) => entry.widgetId === widget.id,
  );
  const own = problems.filter((problem) => problem.widgetId === widget.id);
  const customFormat = format.customFormat;
  const ratio = customFormat ? formatRatio(customFormat) : "";
  const tabs = WIDGET_TABS[widget.type];
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const metric = isDataWidgetType(widget.type)
    ? findMetric(props.metrics, widget as DataWidget)
    : undefined;
  const fontScale = theme.tokens.fontScale;
  const preview = labelPreview(widget, metric, locale, fontScale);

  // Done's refusal: once its tab shows, the field it leads to is focused.
  const [focus, setFocus] = useState<{ field: string } | null>(null);
  const dataPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    setFocus(null);
    if (focus.field) {
      // The field, or its first control where it names a group (the
      // filter's rows-or-formula switch).
      const target = document.getElementById(focus.field);
      const control = target?.matches(FOCUSABLE)
        ? target
        : target?.querySelector<HTMLElement>(FOCUSABLE);
      (control ?? target)?.focus();
    }
    // An old format editor's partial code, else (a filter formula not
    // applied, whose field has no id) the Data panel itself.
    else if (!reportInvalidFormat(dataPanel.current))
      dataPanel.current?.focus();
  }, [focus]);

  const done = () => {
    const first = held[0];
    if (first) {
      const at = first.tab;
      onTab(at === "style" || at === "layout" ? at : "data");
      setFocus({ field: first.fieldId });
      return;
    }
    // A partial currency code in an old format editor (until Task 16):
    // reported again once the Data tab shows.
    if (reportInvalidFormat(dataPanel.current)) {
      onTab("data");
      setFocus({ field: "" });
      return;
    }
    dispatch({ type: "selectWidget", widgetId: null });
  };
  const deleteWidget = () => {
    dispatch({ type: "deleteWidget", widgetId: widget.id });
    removed({ text: t("widgetDeleted") });
    // The next sensible place: the canvas's group of widgets.
    document.querySelector<HTMLElement>("[data-editor-overlay]")?.focus();
  };
  const remove = () => {
    if (customFormat) {
      dispatch({
        type: "setWidgetHidden",
        widgetId: widget.id,
        format: customFormat,
        hidden: true,
      });
      removed({ text: t("widgetHidden", { ratio }) });
      return;
    }
    deleteWidget();
  };
  const marked = (at: WidgetTab) =>
    held.some((entry) => (entry.tab === "slide" ? "data" : entry.tab) === at) ||
    (at === "data" && own.length > 0);
  const primaryOnly = customFormat !== null;

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTab(value as WidgetTab)}
      className="h-full"
    >
      <InspectorPanel
        icon={`widget-${widget.type}`}
        title={widgetTypeName(widget.type, locale)}
        description={positionLine(widget, format.formatPlacement, t)}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  variant="ghost"
                  icon="more"
                  label={t("widgetMenu")}
                />
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                icon="copy"
                disabled={primaryOnly}
                disabledReason={t("primaryOnly")}
                onClick={() => clipboard.copy()}
              >
                {t("copy")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="duplicate"
                disabled={primaryOnly}
                disabledReason={t("primaryOnly")}
                onClick={() => clipboard.duplicate()}
              >
                {t("duplicate")}
              </DropdownMenuItem>
              {customFormat ? (
                <DropdownMenuItem icon="hide" onClick={remove}>
                  {t("hideIn", { ratio })}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                onClick={deleteWidget}
              >
                {t("deleteWidget")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        notes={
          customFormat || own.length > 0 ? (
            <>
              {customFormat ? (
                <p className="m-0">{t("contentEverywhere")}</p>
              ) : null}
              {own.length > 0 ? (
                <StudioProblems problems={own} title={session("problems")} />
              ) : null}
            </>
          ) : undefined
        }
        pinned={
          <>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Field
                label={preview ? panel("titleOptional") : panel("title")}
                {...(preview
                  ? { description: panel("shownAs", { label: preview.label }) }
                  : {})}
              >
                <Input
                  id={TITLE_ID}
                  value={widget.title ?? ""}
                  maxLength={STUDIO_LIMITS.widgetTitleLength}
                  placeholder={preview?.defaultLabel || undefined}
                  onChange={(event) =>
                    update({
                      title:
                        event.target.value === "" ? null : event.target.value,
                    })
                  }
                />
              </Field>
              {preview?.warning ? (
                <p
                  role="status"
                  className="m-0 flex min-w-0 items-start gap-2 text-[13px] leading-5 text-warn-ink"
                >
                  <span className="flex h-5 shrink-0 items-center">
                    <Icon name="warning" size={16} />
                  </span>
                  <span className="min-w-0 break-words">{preview.warning}</span>
                </p>
              ) : null}
            </div>
            <TabsList aria-label={t("tabsLabel")}>
              {(["data", "style", "layout"] as const).map((at) => (
                <TabsTrigger
                  key={at}
                  value={at}
                  {...(marked(at) ? { problem: t("tabProblem") } : {})}
                >
                  {at === "data" ? t(tabs.first) : t(at)}
                </TabsTrigger>
              ))}
            </TabsList>
          </>
        }
        footer={
          <>
            <Button variant="secondary" size="small" onClick={done}>
              {common("done")}
            </Button>
            <Button
              variant="ghost"
              // Deleting is destructive; hiding in one format is not.
              tone={customFormat ? "default" : "danger"}
              size="small"
              icon={customFormat ? "hide" : "trash"}
              onClick={remove}
            >
              {customFormat ? t("hideIn", { ratio }) : t("deleteWidget")}
            </Button>
          </>
        }
      >
        <WidgetFieldsScope props={props}>
          <TabsContent value="data" keepMounted ref={dataPanel}>
            <div className="flex flex-col gap-4">
              <TypeField {...props} id="inspector-widget-type" />
              <WidgetFields tab="data" props={props} />
              <LegacyFields tab="data" props={props} />
            </div>
          </TabsContent>
          <TabsContent value="style" keepMounted>
            <div className="flex flex-col gap-4">
              {hasLegacyFields(widget.type, "style") ||
              hasWidgetFields(widget.type, "style") ? (
                <>
                  <WidgetFields tab="style" props={props} />
                  <LegacyFields tab="style" props={props} />
                </>
              ) : (
                <p className="m-0 text-[13px] leading-5 text-ink-muted">
                  {t("noStyle")}
                </p>
              )}
            </div>
          </TabsContent>
        </WidgetFieldsScope>
        <TabsContent value="layout" keepMounted>
          <div className="flex flex-col gap-4">
            {slide ? (
              <LayoutTab
                key={widget.id}
                widget={widget}
                slide={slide}
                primaryFormat={model.primaryFormat}
                customFormat={customFormat}
                dispatch={dispatch}
                onPage={(page) => {
                  format.formatDispatch({ type: "page", page });
                  format.announceTarget(format.formatView.target, page);
                }}
                label={preview?.label ?? ""}
                unreadable={props.unreadable}
                fontScale={fontScale}
                showHeader={draft.settings.showHeader}
                timeZone={studio.timeZone}
                removed={removed}
              />
            ) : null}
          </div>
        </TabsContent>
      </InspectorPanel>
    </Tabs>
  );
}
