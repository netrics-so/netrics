"use client";

import { useCallback, useEffect, useId, useMemo, useReducer } from "react";

import type { ScreenFormat } from "@netrics/domain";

import { customLayoutOf, rebaseBlockers } from "@/lib/studio-layouts";
import {
  deviceOf,
  formatRatio,
  formatViewReducer,
  initialFormatView,
  isEditableTarget,
  screensByTarget,
  targetStatuses,
  type PreviewTarget,
} from "@/lib/studio-formats";
import { useT } from "@/lib/i18n/client";
import { draftSlidePages } from "@/lib/studio-preview";

import type { StudioModel } from "./use-studio-model";
import { useTargetName } from "../shared/use-target-name";
import type { FormatPlacement } from "../shared/studio-types";

/**
 * The stage's format view (ADR 0017 section 10, #283; web UI redesign,
 * stage 5, Task 8: moved unchanged out of `StudioEditor`): which format the
 * stage shows, its page and device, whether it edits (the primary format
 * or one arranged by hand, #284) or previews, the formats' statuses and
 * what is announced on a change.
 */
export function useFormatView(model: StudioModel) {
  const {
    draft,
    slide,
    widget,
    dispatch,
    primaryFormat,
    draftLayouts,
    draftWarnings,
    activeDevices,
    previewContext,
  } = model;
  const formatsT = useT("studio.formats");
  const targetName = useTargetName();
  const [formatView, formatDispatch] = useReducer(
    formatViewReducer,
    primaryFormat,
    initialFormatView,
  );
  const stagePanelId = useId();
  const slideId = slide?.id;
  // Another slide starts on its first page.
  useEffect(() => {
    formatDispatch({ type: "slideChanged" });
  }, [slideId]);

  const editing =
    !formatView.overview &&
    isEditableTarget(formatView.target, primaryFormat, slide);
  /** A format other than the primary, arranged by hand for this slide. */
  const customFormat: ScreenFormat | null =
    editing &&
    formatView.target !== primaryFormat &&
    formatView.target !== "scroll"
      ? formatView.target
      : null;
  // The inspector's position line follows the format being edited (#298).
  const formatPlacement = useMemo((): FormatPlacement | undefined => {
    if (!customFormat || !slide || !widget) return undefined;
    const custom = customLayoutOf(slide, primaryFormat, customFormat);
    const placement = custom?.placements.find(
      (entry) => entry.id === widget.id,
    );
    if (!custom || !placement) return undefined;
    return {
      x: placement.x,
      y: placement.y,
      w: placement.w,
      h: placement.h,
      page: placement.page,
      pages: custom.pages,
      hidden: placement.hidden,
      ratio: formatRatio(customFormat),
    };
  }, [customFormat, slide, widget, primaryFormat]);
  const blockers = useMemo(
    () =>
      formatView.target === "scroll" || formatView.overview
        ? []
        : rebaseBlockers(draft.slides, primaryFormat, formatView.target),
    [draft.slides, primaryFormat, formatView.target, formatView.overview],
  );
  const statuses = useMemo(
    () =>
      targetStatuses({
        primaryFormat,
        slides: draft.slides.map((entry) => ({
          layouts: draftLayouts.get(entry.id) ?? null,
        })),
        warnings: [...draftWarnings.values()].flat(),
        screens: screensByTarget(activeDevices),
      }),
    [primaryFormat, draft.slides, draftLayouts, draftWarnings, activeDevices],
  );
  const currentStatus =
    statuses.find((status) => status.target === formatView.target) ??
    statuses[0]!;

  const announceTarget = useCallback(
    (target: PreviewTarget, page = 0) => {
      const { name, ratio } = targetName(target);
      if (target === "scroll") {
        const device = deviceOf(formatView, target);
        dispatch({
          type: "announce",
          text: formatsT("announceScroll", {
            device: formatsT(`device.${device.id}`),
          }),
        });
        return;
      }
      const pages = slide
        ? draftSlidePages(previewContext, slide.id, target).length
        : 1;
      dispatch({
        type: "announce",
        text: formatsT("announce", { name, ratio, page: page + 1, pages }),
      });
    },
    [targetName, formatView, dispatch, formatsT, slide, previewContext],
  );

  const selectTarget = useCallback(
    (target: PreviewTarget) => {
      formatDispatch({ type: "select", target });
      announceTarget(target);
    },
    [announceTarget],
  );

  const showWarning = useCallback(
    (slideId: string, widgetId: string | null) => {
      formatDispatch({ type: "select", target: primaryFormat });
      dispatch({ type: "selectSlide", slideId });
      dispatch({ type: "selectWidget", widgetId });
    },
    [primaryFormat, dispatch],
  );

  // One object while nothing in it changes (the Studio's context holds it).
  return useMemo(
    () => ({
      formatView,
      formatDispatch,
      stagePanelId,
      editing,
      customFormat,
      formatPlacement,
      blockers,
      statuses,
      currentStatus,
      announceTarget,
      selectTarget,
      showWarning,
    }),
    [
      formatView,
      stagePanelId,
      editing,
      customFormat,
      formatPlacement,
      blockers,
      statuses,
      currentStatus,
      announceTarget,
      selectTarget,
      showWarning,
    ],
  );
}

export type FormatView = ReturnType<typeof useFormatView>;
