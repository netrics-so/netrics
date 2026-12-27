"use client";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { RatioGlyph } from "@netrics/ui/components/ratio-glyph";
import { Tabs, TabsList, TabsTrigger } from "@netrics/ui/components/tabs";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { SCREEN_FORMATS } from "@netrics/domain";

import { useCallback } from "react";

import { useT } from "@/lib/i18n/client";
import {
  formatRatio,
  type PreviewTarget,
  type TargetStatus,
} from "@/lib/studio-formats";

/**
 * "TV" and "16:9", or "Phone" and "Scroll view". The names come from the
 * one catalog New dashboard's format cards read too (`formatNames`,
 * #1220), so a format has one name everywhere.
 */
export function useTargetName(): (target: PreviewTarget) => {
  name: string;
  ratio: string;
} {
  const name = useT("formatNames");
  const t = useT("studio.formats");
  return useCallback(
    (target) => ({
      name: name(target),
      ratio: target === "scroll" ? t("scrollRatio") : formatRatio(target),
    }),
    [name, t],
  );
}

/** A target's shape: its ratio, or the scroll view's page. */
function Glyph({ target }: { target: PreviewTarget }) {
  if (target === "scroll") return <RatioGlyph scroll />;
  const { width, height } = SCREEN_FORMATS[target].reference;
  return <RatioGlyph aspectRatio={width / height} />;
}

/**
 * The stage head's format switcher (web UI redesign, stage 5, Task 11;
 * spec "Stage head"; ADR 0017 section 10, #283): the package's `Tabs`,
 * one tab per target in `previewTargets()` order (the primary first, the
 * others, Phone last), each with its shape, its name and a quieter second
 * line ("Primary", "Auto", "Custom", "Scroll view"); widgets to review as
 * a figure, readability warnings as the tab's problem mark, the paired
 * screens that use it as a small screen mark, each also in words in the
 * tab's name, which is its text (no aria-label: what a tab shows is how
 * its name begins). The keys are the tabs' (arrows, Home, End: the arrows select).
 * Then the "All formats" toggle. The tabs control the picture below
 * (`panelId`); while all formats show, no tab is selected.
 */
export function FormatTabs({
  statuses,
  selected,
  overview,
  panelId,
  onSelect,
  onOverview,
}: {
  statuses: readonly TargetStatus[];
  selected: PreviewTarget;
  overview: boolean;
  /** The id of the picture the tabs control. */
  panelId: string;
  onSelect: (target: PreviewTarget) => void;
  onOverview: (on: boolean) => void;
}) {
  const t = useT("studio.stage");
  const nameOf = useTargetName();
  return (
    <>
      <Tabs
        value={overview ? null : selected}
        onValueChange={(value) => onSelect(value as PreviewTarget)}
        className="min-w-0 flex-1 basis-0 gap-0"
      >
        {/* The arrows select a format (the tabs' keys), except while all
            formats show: then a tab the focus lands on (Tab, Shift+Tab,
            an arrow) selects nothing, and Enter, Space or a click opens
            it. Otherwise a keyboard could not pass the tabs on its way to
            the overview's cards without leaving the overview. */}
        <TabsList activateOnFocus={!overview} aria-label={t("formats")}>
          {statuses.map((status) => {
            const { name, ratio } = nameOf(status.target);
            const layout =
              status.target === "scroll"
                ? t("layout.scroll")
                : t(`layout.${status.layout}`);
            return (
              <TabsTrigger
                key={status.target}
                value={status.target}
                id={`${panelId}-tab-${status.target}`}
                aria-controls={panelId}
                data-target={status.target}
                count={
                  status.toReview > 0 ? String(status.toReview) : undefined
                }
                problem={
                  status.attention > 0 ? `, ${t("needsAttention")}` : undefined
                }
              >
                {/* The name is the tab's text: what shows, then the words
                    that only a screen reader needs ("TV 16:9, Primary, 2
                    screens use this format, to review: 2"). */}
                <span className="inline-flex items-center gap-2">
                  <Glyph target={status.target} />
                  <span className="flex flex-col items-start">
                    {/* What shows is hidden from the name, which a hidden
                        span says whole: a visually hidden span counts as
                        a block, so "Phone" beside a hidden ", " would be
                        named "Phone , Scroll view" (#1459). Phone's ratio
                        is its second line: once is enough. */}
                    <span>
                      <span aria-hidden="true">{name}</span>
                      <span className="sr-only">
                        {status.target === "scroll"
                          ? `${name}, `
                          : `${name} ${ratio}, `}
                      </span>
                    </span>
                    {/* Below 1,020 px one line: the canvas above the
                        sheet keeps the height (Task 20); the words stay
                        in the tab's name. */}
                    <span className="text-xs leading-4 font-normal text-ink-muted max-narrow:sr-only">
                      {layout}
                    </span>
                  </span>
                </span>
                {status.screens > 0 ? (
                  <Tooltip content={t("screens", { count: status.screens })}>
                    <span
                      data-slot="format-screens"
                      className="inline-flex items-center gap-0.5 text-xs text-ink-muted tabular-nums"
                    >
                      <span className="sr-only">, </span>
                      <Icon name="screen" size={14} />
                      {status.screens}
                      <span className="sr-only">
                        {" "}
                        {t("screensWords", { count: status.screens })}
                      </span>
                    </span>
                  </Tooltip>
                ) : null}
                {status.toReview > 0 ? (
                  <span className="sr-only">, {t("toReviewLead")} </span>
                ) : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      {/* Below 1,020 px the toggle is its icon, so the head stays one row
          and the stage keeps its height for the canvas above the sheet. */}
      <span className="shrink-0 max-narrow:hidden">
        <Button
          variant={overview ? "secondary" : "ghost"}
          size="small"
          icon="grid"
          aria-pressed={overview}
          onClick={() => onOverview(!overview)}
        >
          {t("allFormats")}
        </Button>
      </span>
      <span className="shrink-0 narrow:hidden">
        <IconButton
          icon="grid"
          variant={overview ? "surface" : "ghost"}
          label={t("allFormats")}
          aria-pressed={overview}
          onClick={() => onOverview(!overview)}
        />
      </span>
    </>
  );
}
