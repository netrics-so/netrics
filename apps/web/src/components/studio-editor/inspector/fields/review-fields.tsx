"use client";

import { Button } from "@netrics/ui/components/button";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useEffect, useRef, useState } from "react";

import {
  RESOURCE_DIMENSION,
  REVIEW_MIN_RATING,
  connectorHasReviews,
} from "@netrics/domain";

import {
  reloadReviews,
  useLatestReviewData,
} from "@/components/studio/use-widget-data";
import { useConfirmation } from "@/components/confirm-dialog";
import { apiErrorMessage, hideReview } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  scopedSlide,
  type ReviewWidget,
  type StudioConnection,
} from "@/lib/studio-widgets";
import { resourceOptionLabel } from "@/lib/tile-resource";

import { ImageField } from "../image-field";
import { useResources } from "./use-metric-choices";
import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * A latest review's fields (ADR 0019 section 12; spec "Per type"; web UI
 * redesign, stage 5, Task 17). Data: the connection (one with reviews),
 * the app (or all apps), the lowest rating, only reviews with text, and
 * "Hide this review" for the review the canvas shows now, which asks
 * first ("Hide this review on every screen?") and then calls the API.
 * Style: Show author and the app icon (an image of the library, or none).
 */

/** "All apps": the Combobox's value for no app (a value is text). */
const ALL = "__all__";

/** Connections that keep review text, by name. */
export function reviewConnectionIds(
  connections: Readonly<Record<string, StudioConnection>> | undefined,
): string[] {
  return Object.entries(connections ?? {})
    .filter(([, connection]) =>
      connectorHasReviews(connection.connectorId ?? ""),
    )
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([id]) => id);
}

const RATINGS = Array.from(
  { length: REVIEW_MIN_RATING.max - REVIEW_MIN_RATING.min + 1 },
  (_, index) => REVIEW_MIN_RATING.min + index,
);

/** The review's source: the connection and the app (the group "review"). */
export function ReviewSourceFields({
  widget,
  workspaceId,
  metrics,
  connections,
  dispatch,
}: WidgetPanelProps & { widget: ReviewWidget }) {
  const t = useT("studio.fields.review");
  const states = useT("workspace.routeStates");
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const ids = reviewConnectionIds(connections);
  if (!ids.includes(widget.connectionId)) ids.unshift(widget.connectionId);
  // The apps: those of a metric of the connection broken down by app.
  const appMetric = metrics.find(
    (metric) =>
      metric.connectionId === widget.connectionId &&
      metric.dimensions.includes(RESOURCE_DIMENSION),
  );
  const [revision, setRevision] = useState(0);
  const { resources, error } = useResources(workspaceId, appMetric, revision);
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;
  const appOptions: ComboboxOption[] = [
    { value: ALL, label: t("allApps") },
    ...(resourceId && !resources?.some((entry) => entry.id === resourceId)
      ? [{ value: resourceId, label: widget.resourceName ?? resourceId }]
      : []),
    ...(resources ?? []).map((resource) => ({
      value: resource.id,
      label: resourceOptionLabel(resource),
    })),
  ];

  return (
    <>
      <Field label={t("connection")}>
        <Select
          options={ids.map((id) => ({
            value: id,
            label: connections?.[id]?.name ?? t("removedConnection"),
          }))}
          value={widget.connectionId}
          onValueChange={(connectionId) => {
            if (connectionId && connectionId !== widget.connectionId)
              update({
                connectionId,
                dimensions: {},
                resourceName: null,
              } as WidgetPatch);
          }}
        />
      </Field>
      <Field
        label={t("app")}
        {...(error
          ? {
              error,
              actions: (
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => setRevision((value) => value + 1)}
                >
                  {states("retry")}
                </Button>
              ),
            }
          : {
              description:
                appMetric && resources === null
                  ? t("appsLoading")
                  : t("appHelp"),
            })}
      >
        <Combobox
          options={appOptions}
          value={resourceId ?? ALL}
          onValueChange={(id) => {
            if (id === (resourceId ?? ALL)) return;
            const chosen = resources?.find((entry) => entry.id === id);
            if (id !== ALL && !chosen) return;
            update({
              dimensions: chosen ? { [RESOURCE_DIMENSION]: chosen.id } : {},
              resourceName: chosen ? (chosen.name ?? chosen.id) : null,
            } as WidgetPatch);
          }}
          searchLabel={t("appSearch")}
          emptyLabel={t("appEmpty")}
        />
      </Field>
    </>
  );
}

/** Which reviews count: the lowest rating, only those with text. */
export function ReviewFilterFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: ReviewWidget }) {
  const t = useT("studio.fields.review");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  return (
    <>
      <SegmentedControl
        label={t("minRating")}
        description={t("minRatingHelp")}
        options={RATINGS.map((count) => ({
          value: String(count),
          label: String(count),
          name: t("ratingName", { count }),
        }))}
        value={String(widget.options.minRating)}
        onValueChange={(value) => options({ minRating: Number(value) })}
      />
      <Switch
        label={t("requireText")}
        checked={widget.options.requireText}
        onCheckedChange={(requireText) => options({ requireText })}
      />
    </>
  );
}

/**
 * "Hide this review": the review the canvas shows now (on a scoped slide,
 * the slide's app's, #705), hidden on every screen after the question;
 * the next one takes its place. Disabled with its reason while none is
 * shown.
 */
export function HideReview({
  widget,
  workspaceId,
  slideScope,
  productApps,
}: Pick<WidgetPanelProps, "workspaceId" | "slideScope" | "productApps"> & {
  widget: ReviewWidget;
}) {
  const t = useT("studio.fields.review");
  const common = useT("common");
  const locale = useLocale();
  const confirmation = useConfirmation();
  // As the canvas reads it: on a scoped slide, the slide's app (#705).
  const shown = slideScope
    ? (scopedSlide({ scope: slideScope, widgets: [widget] }, productApps)
        .widgets[0] as ReviewWidget)
    : widget;
  const { data, loading } = useLatestReviewData(workspaceId, shown);
  const [hiding, setHiding] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // The review's source as the canvas reads it: an outcome belongs to it.
  const source = `${shown.connectionId} ${shown.dimensions[RESOURCE_DIMENSION] ?? ""}`;
  // The outcome of the last Hide: hidden, or the request's error; it
  // stays until the next Hide, a change of the source (another connection
  // or app shows another review, Task 22) or another widget remounts the
  // group. A change of the source drops it for good, so going back to
  // the first source does not bring it back; an answer that arrives
  // after the source changed is not shown.
  const [last, setOutcome] = useState<
    | ({ source: string } & (
        { kind: "hidden" } | { kind: "error"; text: string }
      ))
    | null
  >(null);
  const [outcomeSource, setOutcomeSource] = useState(source);
  if (outcomeSource !== source) {
    setOutcomeSource(source);
    setOutcome(null);
  }
  const current = useRef(source);
  useEffect(() => {
    current.current = source;
  }, [source]);
  const outcome = last?.source === source ? last : null;
  const reviewId = data?.review?.id ?? null;
  const waiting = data === null && loading;
  // The reload that brings the next review does not withdraw it.
  const hidden = outcome?.kind === "hidden";
  const reason =
    reviewId !== null ? null : waiting ? t("loadingReview") : t("noneShown");

  async function hide() {
    if (reviewId === null) return;
    const confirmed = await confirmation.ask({
      title: t("hideQuestion"),
      text: t("hideHelp"),
      confirm: t("hideConfirm"),
      cancel: common("cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    setHiding(true);
    setOutcome(null);
    try {
      await hideReview(workspaceId, widget.connectionId, reviewId);
      if (current.current === source) setOutcome({ kind: "hidden", source });
      reloadReviews();
    } catch (cause) {
      if (current.current === source)
        setOutcome({
          kind: "error",
          text: apiErrorMessage(cause, locale),
          source,
        });
    } finally {
      setHiding(false);
      // The question gives the focus back to the button, which is busy
      // (natively disabled) while the request runs: if it fell to the
      // page meanwhile, the button takes it back.
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (!active || active === document.body) button.current?.focus();
      });
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <Button
        ref={button}
        variant="ghost"
        tone="danger"
        size="small"
        icon="hide"
        loading={hiding}
        disabled={reason !== null}
        {...(reason !== null
          ? { disabledReason: reason }
          : { description: t("hideHelp") })}
        onClick={() => void hide()}
      >
        {t("hide")}
      </Button>
      {/* Only the outcome is live: "Review hidden.", or the request's error
          below. The status stays in the accessibility tree while empty
          (out of the layout, not hidden), so its text is announced when it
          arrives (the package's live-line pattern). */}
      <p role="status" className="text-[13px] text-ink-muted empty:absolute">
        {hidden ? t("hidden") : null}
      </p>
      {outcome?.kind === "error" ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-xs leading-4 font-[540] text-bad"
        >
          <Icon name="error" size={14} className="mt-px shrink-0" />
          <span className="min-w-0">{outcome.text}</span>
        </p>
      ) : null}
      {confirmation.dialog}
    </div>
  );
}

/** A review's Style: Show author and the app icon. */
export function ReviewStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: ReviewWidget }) {
  const t = useT("studio.fields.review");
  return (
    <>
      <Switch
        label={t("showAuthor")}
        description={t("showAuthorHelp")}
        checked={widget.options.showAuthor}
        onCheckedChange={(showAuthor) =>
          dispatch({
            type: "updateWidgetOptions",
            widgetId: widget.id,
            patch: { showAuthor },
          })
        }
      />
      <ImageField
        label={t("appIcon")}
        value={widget.imageId}
        allowNone
        onChange={(imageId) =>
          dispatch({
            type: "updateWidget",
            widgetId: widget.id,
            patch: { imageId } as WidgetPatch,
          })
        }
      />
    </>
  );
}
