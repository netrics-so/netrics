"use client";

import type { DashboardSlide } from "@netrics/contracts";
import { formatsNeedingAttention, type ScreenFormat } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Tooltip } from "@netrics/ui/components/tooltip";

import { useId } from "react";

import { useLocale, useT } from "@/lib/i18n/client";
import { formatRatio } from "@/lib/studio-formats";

/**
 * "2 formats to check" in the Studio's bar (ADR 0017 section 6, #280):
 * the formats in which a saved slide has a label or text cut off, a
 * header name that does not fit, or widgets to review. A quiet button
 * that shows the first of them in the stage's format choice; its
 * description (and tooltip) names them all. Nothing when every format
 * reads well.
 */
export function FormatAttention({
  slides,
  onSelect,
}: {
  slides: ReadonlyArray<Pick<DashboardSlide, "formatWarnings">>;
  onSelect: (format: ScreenFormat) => void;
}) {
  const t = useT("studio.readability");
  const bar = useT("studio.bar");
  const locale = useLocale();
  const detailId = useId();
  const formats = formatsNeedingAttention(slides);
  const first = formats[0];
  if (!first) return null;
  const list = new Intl.ListFormat(locale, {
    style: "long",
    type: "conjunction",
  }).format(formats.map(formatRatio));
  const detail = t("formatsAttentionTitle", { formats: list });
  return (
    <>
      <Tooltip content={detail}>
        <Button
          variant="ghost"
          size="small"
          icon="warning"
          aria-describedby={detailId}
          onClick={() => onSelect(first)}
          className="shrink-0"
        >
          {bar("formatsToCheck", { count: formats.length })}
        </Button>
      </Tooltip>
      <span id={detailId} hidden>
        {detail}
      </span>
    </>
  );
}
