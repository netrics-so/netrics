"use client";

import { StatusChip } from "@netrics/ui/components/status-chip";

import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioSlide } from "@/lib/studio-document";
import { slideTitle } from "@/lib/studio-widgets";

// What a slide's row says, in the rail and in review mode's list alike.

/** What a slide's row says of it. */
export type SlideRowFacts = {
  slide: StudioSlide;
  /** Its place in the rotation, from 0. */
  index: number;
  /** How many slides the dashboard has. */
  count: number;
  /** Its own duration, else the dashboard's default. */
  seconds: number;
  /** It has a problem (Check). */
  problems: boolean;
  /** Widgets cut off on TVs (#241). */
  cutOff: number;
};

/**
 * "1 of 5: Sales, 20 seconds, hidden on screens, …": the row's accessible
 * name, and in the compact rail its tooltip.
 */
export function useRowLabel(): (input: SlideRowFacts) => string {
  const locale = useLocale();
  const t = useT("studio.rail");
  return ({ slide, index, count, seconds, problems, cutOff }) =>
    t("itemLabel", {
      number: index + 1,
      count,
      title: slideTitle(slide, index, locale),
      seconds,
      hidden: slide.enabled ? "no" : "yes",
      problems: problems ? "yes" : "no",
      cutOff,
    });
}

/** A row's seconds and its marks: Hidden, Check, cut off. */
export function SlideRowMarks({
  slide,
  seconds,
  problems,
  cutOff,
}: Pick<SlideRowFacts, "slide" | "seconds" | "problems" | "cutOff">) {
  const t = useT("studio.rail");
  return (
    <span className="flex flex-wrap items-center gap-1 text-xs leading-4 text-ink-muted">
      <span className="me-0.5 tabular-nums">{t("seconds", { seconds })}</span>
      {slide.enabled ? null : (
        <StatusChip tone="neutral">{t("hidden")}</StatusChip>
      )}
      {problems ? <StatusChip tone="warning">{t("check")}</StatusChip> : null}
      {cutOff > 0 ? (
        <StatusChip tone="warning">{t("cutOff", { count: cutOff })}</StatusChip>
      ) : null}
    </span>
  );
}
