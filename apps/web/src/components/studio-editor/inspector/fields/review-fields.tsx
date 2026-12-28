"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useEffect, useRef, useState } from "react";

import type { WorkspaceMetric } from "@netrics/contracts";
import {
  RESOURCE_DIMENSION,
  REVIEW_MIN_RATING,
  type ProductApps,
  type SlideFilterScope,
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

import { reviewConnectionIds } from "../../shared/review-connections";
import { useListLoadError } from "../../shared/use-option-list";
import { ImageField } from "../image-field";
import type { FamilyContext } from "../families/types";
import { ALL_APPS, AppPicker } from "./table/app-picker";
import { useResources } from "./use-metric-choices";

/*
 * A latest review's fields (ADR 0019 section 12; spec "Per type").
 * Data: the connection (one with reviews), the app (or all apps), the
 * lowest rating, only reviews with text, and
 * "Hide this review" for the review the canvas shows now, which asks
 * first ("Hide this review on every screen?") and then calls the API.
 * Style: Show author and the app icon (an image of the library, or none).
 */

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
}: Pick<FamilyContext<"review">, "widget" | "dispatch"> & {
  workspaceId: string;
  metrics: readonly WorkspaceMetric[];
  /** The workspace's connections; those with reviews can be bound. */
  connections?: Readonly<Record<string, StudioConnection>> | undefined;
}) {
  const t = useT("studio.fields.review");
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
  const { resources, list } = useResources(workspaceId, appMetric);
  const loadError = useListLoadError(
    { resources: list },
    { plural: t("apps") },
  );
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;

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
        {...(loadError
          ? {}
          : {
              description:
                appMetric && resources === null
                  ? t("appsLoading")
                  : t("appHelp"),
            })}
      >
        <AppPicker
          value={resourceId ?? ALL_APPS}
          apps={resources}
          plural={t("apps")}
          storedName={widget.resourceName ?? null}
          loadError={loadError}
          onValueChange={(id) => {
            if (id === (resourceId ?? ALL_APPS)) return;
            const chosen = resources?.find((entry) => entry.id === id);
            if (id !== ALL_APPS && !chosen) return;
            update({
              dimensions: chosen ? { [RESOURCE_DIMENSION]: chosen.id } : {},
              resourceName: chosen ? (chosen.name ?? chosen.id) : null,
            } as WidgetPatch);
          }}
        />
      </Field>
    </>
  );
}

/** Which reviews count: the lowest rating, only those with text. */
export function ReviewFilterFields({
  widget,
  updateOptions: options,
}: Pick<FamilyContext<"review">, "widget" | "updateOptions">) {
  const t = useT("studio.fields.review");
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
}: Pick<FamilyContext<"review">, "widget"> & {
  workspaceId: string;
  /**
   * The scope of the widget's slide (#707): "Hide this review" acts on
   * the review the canvas shows, that of the slide's app.
   */
  slideScope?: SlideFilterScope | undefined;
  /** The dashboard's linked products with their member apps (#777). */
  productApps?: ProductApps | undefined;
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
  const button = useRef<HTMLButtonElement>(null);
  // The review's source as the canvas reads it: a Hide and its outcome
  // belong to it.
  const source = `${shown.connectionId} ${shown.dimensions[RESOURCE_DIMENSION] ?? ""}`;
  // Each change of the source starts a new visit; a Hide belongs to the
  // visit it was asked in. Its outcome (hidden, or the request's error)
  // stays until the next Hide or the next change of the source, also
  // when the widget comes back to the first source later; an answer that
  // arrives after the visit ended is not shown, and the button is busy
  // only during its own visit.
  const [visit, setVisit] = useState({ source, number: 0 });
  if (visit.source !== source) setVisit({ source, number: visit.number + 1 });
  const currentVisit = useRef(visit.number);
  useEffect(() => {
    currentVisit.current = visit.number;
  }, [visit.number]);
  const [hidingIn, setHidingIn] = useState<number | null>(null);
  const hiding = hidingIn === visit.number;
  const [last, setOutcome] = useState<
    | ({ visit: number } & (
        { kind: "hidden" } | { kind: "error"; text: string }
      ))
    | null
  >(null);
  const outcome = last?.visit === visit.number ? last : null;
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
    const asked = visit.number;
    setHidingIn(asked);
    setOutcome(null);
    try {
      await hideReview(workspaceId, widget.connectionId, reviewId);
      if (currentVisit.current === asked)
        setOutcome({ kind: "hidden", visit: asked });
      reloadReviews();
    } catch (cause) {
      if (currentVisit.current === asked)
        setOutcome({
          kind: "error",
          text: apiErrorMessage(cause, locale),
          visit: asked,
        });
    } finally {
      setHidingIn((running) => (running === asked ? null : running));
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
      <InlineMessage tone="muted" live="status">
        {hidden ? t("hidden") : null}
      </InlineMessage>
      {outcome?.kind === "error" ? (
        <InlineMessage tone="bad" live="alert">
          {outcome.text}
        </InlineMessage>
      ) : null}
      {confirmation.dialog}
    </div>
  );
}

/** A review's Style: Show author and the app icon. */
export function ReviewStyleFields({
  widget,
  dispatch,
  updateOptions,
  removed,
}: Pick<
  FamilyContext<"review">,
  "widget" | "dispatch" | "updateOptions" | "removed"
>) {
  const t = useT("studio.fields.review");
  return (
    <>
      <Switch
        label={t("showAuthor")}
        description={t("showAuthorHelp")}
        checked={widget.options.showAuthor}
        onCheckedChange={(showAuthor) => updateOptions({ showAuthor })}
      />
      <ImageField
        label={t("appIcon")}
        value={widget.imageId}
        allowNone
        removed={removed}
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
