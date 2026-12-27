"use client";

import { IconButton } from "@netrics/ui/components/icon-button";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";
import type { PreviewTarget } from "@/lib/studio-formats";
import { draftSlidePages, type PreviewContext } from "@/lib/studio-preview";

/**
 * How many pages slide `slideId` fills in `target`: one in the scroll
 * view, which scrolls instead.
 */
export function previewPageCount(
  context: PreviewContext,
  slideId: string,
  target: PreviewTarget,
): number {
  return target === "scroll"
    ? 1
    : draftSlidePages(context, slideId, target).length;
}

/**
 * The page stepper of a preview whose slide fills several pages: back,
 * "Page 2 of 3", forward. The stage's head and review mode draw it.
 */
export function PageStepper({
  page,
  pages,
  onStep,
  className,
}: {
  /** The page shown, from 0. */
  page: number;
  pages: number;
  onStep: (page: number) => void;
  /** Where it sits in its row. */
  className?: string;
}) {
  const t = useT("studio.stage");
  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-1 text-sm text-ink-muted",
        className,
      )}
    >
      <IconButton
        icon="chevron-left"
        variant="ghost"
        label={t("previousPage")}
        disabled={page === 0}
        disabledReason={t("firstPage")}
        onClick={() => onStep(page - 1)}
      />
      <span className="tabular-nums whitespace-nowrap">
        {t("page", { page: page + 1, pages })}
      </span>
      <IconButton
        icon="chevron-right"
        variant="ghost"
        label={t("nextPage")}
        disabled={page === pages - 1}
        disabledReason={t("lastPage")}
        onClick={() => onStep(page + 1)}
      />
    </div>
  );
}
