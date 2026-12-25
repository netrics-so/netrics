"use client";
import { useState } from "react";

import {
  RESOURCE_DIMENSION,
  REVIEW_MIN_RATING,
  connectorHasReviews,
} from "@netrics/domain";

import {
  reloadReviews,
  useLatestReviewData,
} from "@/components/studio/use-widget-data";
import { apiErrorMessage, hideReview } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import {
  scopedSlide,
  type ReviewWidget,
  type StudioConnection,
} from "@/lib/studio-widgets";
import { resourceOptionLabel } from "@/lib/tile-resource";

import { ImagePicker } from "../../image-picker";
import { Check } from "./field-parts";
import { useResources } from "./use-metric-choices";
import type { WidgetPanelProps } from "./widget-fields-props";

// A latest review's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

// ---------------------------------------------------------------------------
// Latest review (ADR 0019 section 12)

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

/**
 * A latest review's binding and options: the connection (one with
 * reviews), the app (or all apps) and its icon, "Minimum stars", "Hide
 * reviews without text", "Show author", and "Hide this review" for the
 * review shown now (the Studio is for `dashboards:update`).
 */
export function ReviewDataFields({
  widget,
  workspaceId,
  metrics,
  images,
  connections,
  slideScope,
  productApps,
  dispatch,
  onUploadImage,
}: WidgetPanelProps & { widget: ReviewWidget }) {
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  const update = (patch: WidgetPatch) =>
    dispatch({ type: "updateWidget", widgetId: widget.id, patch });
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  const ids = reviewConnectionIds(connections);
  if (!ids.includes(widget.connectionId)) ids.unshift(widget.connectionId);
  // The apps: those of a metric of the connection broken down by app.
  const appMetric = metrics.find(
    (metric) =>
      metric.connectionId === widget.connectionId &&
      metric.dimensions.includes(RESOURCE_DIMENSION),
  );
  const { resources } = useResources(workspaceId, appMetric);
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? "";
  // As the canvas reads it: on a scoped slide, the slide's app (#705).
  const shown = slideScope
    ? (scopedSlide({ scope: slideScope, widgets: [widget] }, productApps)
        .widgets[0] as ReviewWidget)
    : widget;
  const { data } = useLatestReviewData(workspaceId, shown);
  const [hiding, setHiding] = useState(false);
  const [hideState, setHideState] = useState<string | null>(null);
  const reviewId = data?.review?.id ?? null;

  return (
    <>
      <fieldset>
        <legend>{t("review")}</legend>
        <div className="field">
          <label htmlFor="widget-review-connection">
            {t("reviewConnection")}
          </label>
          <select
            id="widget-review-connection"
            value={widget.connectionId}
            onChange={(event) =>
              update({
                connectionId: event.target.value,
                dimensions: {},
                resourceName: null,
              } as WidgetPatch)
            }
          >
            {ids.map((id) => (
              <option key={id} value={id}>
                {connections?.[id]?.name ?? t("removedConnection")}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="widget-review-app">{t("reviewApp")}</label>
          <select
            id="widget-review-app"
            value={resourceId}
            aria-describedby="widget-review-app-help"
            onChange={(event) => {
              const id = event.target.value;
              const chosen = resources?.find((entry) => entry.id === id);
              update({
                dimensions: id ? { [RESOURCE_DIMENSION]: id } : {},
                resourceName: chosen ? (chosen.name ?? chosen.id) : null,
              } as WidgetPatch);
            }}
          >
            <option value="">{t("reviewAllApps")}</option>
            {resourceId && !resources?.some((r) => r.id === resourceId) ? (
              <option value={resourceId}>
                {widget.resourceName ?? resourceId}
              </option>
            ) : null}
            {(resources ?? []).map((resource) => (
              <option key={resource.id} value={resource.id}>
                {resourceOptionLabel(resource)}
              </option>
            ))}
          </select>
          <p id="widget-review-app-help" className="help">
            {t("reviewAppHelp")}
          </p>
        </div>
        <ImagePicker
          id="widget-review-icon"
          target={widget.id}
          label={t("appIcon")}
          noneLabel={t("noIcon")}
          images={images}
          value={widget.imageId}
          onChange={(imageId) => update({ imageId } as WidgetPatch)}
          {...(onUploadImage ? { onUpload: onUploadImage } : {})}
        />
      </fieldset>
      <fieldset>
        <legend>{t("style")}</legend>
        <div className="field">
          <label htmlFor="widget-review-stars">{t("minRating")}</label>
          <select
            id="widget-review-stars"
            value={widget.options.minRating}
            onChange={(event) =>
              options({ minRating: Number(event.target.value) })
            }
          >
            {Array.from(
              { length: REVIEW_MIN_RATING.max - REVIEW_MIN_RATING.min + 1 },
              (_, index) => REVIEW_MIN_RATING.min + index,
            ).map((count) => (
              <option key={count} value={count}>
                {t("minRatingOption", { count })}
              </option>
            ))}
          </select>
        </div>
        <Check
          checked={widget.options.requireText}
          onChange={(requireText) => options({ requireText })}
        >
          {t("requireText")}
        </Check>
        <Check
          checked={widget.options.showAuthor}
          onChange={(showAuthor) => options({ showAuthor })}
        >
          {t("showAuthor")}
        </Check>
        <p className="help">{t("showAuthorHelp")}</p>
      </fieldset>
      <div className="field">
        <button
          type="button"
          className="danger"
          disabled={reviewId === null || hiding}
          aria-describedby="widget-review-hide-help"
          onClick={() => {
            if (reviewId === null) return;
            setHiding(true);
            setHideState(null);
            hideReview(workspaceId, widget.connectionId, reviewId)
              .then(() => {
                setHideState(t("reviewHidden"));
                reloadReviews();
              })
              .catch((cause: unknown) =>
                setHideState(apiErrorMessage(cause, locale)),
              )
              .finally(() => setHiding(false));
          }}
        >
          {hiding ? t("hidingReview") : t("hideReview")}
        </button>
        <p id="widget-review-hide-help" className="help" role="status">
          {hideState ??
            (reviewId === null ? t("noReviewShown") : t("hideReviewHelp"))}
        </p>
      </div>
    </>
  );
}
