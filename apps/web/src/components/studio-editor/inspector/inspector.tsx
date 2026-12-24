"use client";

import { useSyncExternalStore } from "react";

import { InspectorPanel } from "@netrics/ui/components/inspector-panel";

import { pinnedTableVersions } from "@/lib/dashboard-data-api";
import { useT } from "@/lib/i18n/client";
import { formatRatio } from "@/lib/studio-formats";
import { formulaDraftKey, widgetName } from "@/lib/studio-document";
import { slideTitle } from "@/lib/studio-widgets";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { DashboardSettingsPanel, WidgetPanel } from "../inspector";
import type { UnfinishedText } from "../session/unfinished-texts";
import { SharedFilterEditor } from "../shared-filters";
import { SlideSettings } from "../slide-settings";
import { StudioProblems } from "./studio-problems";

const noItems: readonly UnfinishedText[] = [];

/** What the inspector edits, by name: the widget, else the slide. */
export function useInspectorTitle(): string {
  const { locale } = useStudio();
  const { widget, slide, slideIndex } = useStudioModelContext();
  if (widget) return widgetName(widget, locale);
  return slide ? slideTitle(slide, slideIndex, locale) : "";
}

/**
 * The frame's inspector (web UI redesign, stage 5, Task 8): an
 * `InspectorPanel` named by what it edits (so the tablet's sheet has a
 * head), its problems in the panel's notes, and today's widget panel or
 * slide, filter and dashboard settings, read from the Studio's contexts,
 * inside the legacy wrapper (`.studio-page`, `.studio`) until Task 13
 * rebuilds them (plan "Surface roots, task by task").
 */
export function InspectorRegion() {
  const formatsT = useT("studio.formats");
  const session = useT("studio.session");
  const studio = useStudio();
  const { workspaceId, locale, catalogs, unfinished, can } = studio;
  const model = useStudioModelContext();
  const {
    draft,
    slide,
    widget,
    dispatch,
    problems,
    catalog,
    tableCatalog,
    documentTables,
    pickerMetrics,
    pickable,
    imagesInUse,
    theme,
    baseTheme,
    unreadable,
    degradable,
    load,
    products,
    onUploadImage,
    onDeleteImage,
    goals,
    onGoalCreated,
    projects,
    confirmDeleteSlide,
    setConfirmDeleteSlide,
    setFilterValues,
    format,
  } = model;
  const title = useInspectorTitle();
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const customFormat = format.customFormat;
  const own = widget
    ? problems.filter((problem) => problem.widgetId === widget.id)
    : problems.filter((problem) => problem.slideId === null);
  const formulaKey = widget ? formulaDraftKey(widget) : null;
  const filterDraft = formulaKey
    ? entries.find((entry) => entry.key === formulaKey)?.text
    : undefined;

  return (
    <InspectorPanel
      title={title}
      data-testid="studio-inspector"
      notes={
        own.length > 0 ? (
          <StudioProblems problems={own} title={session("problems")} />
        ) : undefined
      }
    >
      <div className="studio-page studio">
        <div className="studio-inspector">
          {widget && customFormat ? (
            <p className="help format-scope-note">
              {formatsT("contentEverywhere", {
                ratio: formatRatio(customFormat),
              })}
            </p>
          ) : null}
          {widget ? (
            <WidgetPanel
              widget={widget}
              filterDraft={filterDraft}
              onFilterDraftChange={(value) => {
                // Kept per widget and type: another type's editor never
                // reads it (#948 review).
                const key = formulaDraftKey(widget);
                if (value === undefined) unfinished.clear(key);
                else
                  unfinished.set({
                    key,
                    widgetId: widget.id,
                    slideId: slide?.id ?? null,
                    tab: "data",
                    fieldId: "",
                    text: value,
                    label: widgetName(widget, locale),
                  });
              }}
              models={catalog.models}
              tables={tableCatalog.tables}
              tablesFailed={tableCatalog.error}
              dataFilters={draft.settings.dataFilters ?? []}
              workspaceId={workspaceId}
              metrics={pickerMetrics}
              images={pickable}
              imagesInUse={imagesInUse}
              timeZone={studio.timeZone}
              fontScale={theme.tokens.fontScale}
              showHeader={draft.settings.showHeader}
              placement={format.formatPlacement}
              unreadable={unreadable.byWidget.get(widget.id)}
              currency={
                degradable.currency.value ?? {
                  displayCurrency: load.displayCurrency,
                  convertible: [],
                }
              }
              connections={catalogs.connections}
              {...(slide?.scope ? { slideScope: slide.scope } : {})}
              productApps={products.apps}
              dispatch={dispatch}
              onUploadImage={onUploadImage}
              onDeleteImage={onDeleteImage}
              goals={goals}
              canCreateGoals={can.createGoals}
              onGoalCreated={onGoalCreated}
              canPublishData={can.publishData}
              onRefreshModels={catalog.retry}
            />
          ) : (
            <>
              {slide ? (
                <SlideSettings
                  slides={draft.slides}
                  selectedSlideId={slide.id}
                  defaultSeconds={draft.settings.defaultSlideSeconds}
                  images={pickable}
                  dispatch={dispatch}
                  onUploadImage={onUploadImage}
                  confirmDelete={confirmDeleteSlide}
                  onConfirmDelete={setConfirmDeleteSlide}
                  filters={draft.settings.dataFilters ?? []}
                  workspaceId={workspaceId}
                />
              ) : null}
              <SharedFilterEditor
                workspaceId={workspaceId}
                valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
                filters={draft.settings.dataFilters ?? []}
                models={catalog.models}
                tables={documentTables}
                onChange={(dataFilters) => {
                  setFilterValues({});
                  dispatch({
                    type: "updateSettings",
                    patch: { dataFilters },
                  });
                }}
              />
              <DashboardSettingsPanel
                document={draft}
                themes={catalogs.themes}
                baseTokens={baseTheme.tokens}
                projects={projects}
                images={pickable}
                themesHref={`/workspaces/${workspaceId}/settings/themes`}
                dispatch={dispatch}
                onUploadImage={onUploadImage}
              />
            </>
          )}
        </div>
      </div>
    </InspectorPanel>
  );
}
