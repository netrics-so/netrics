"use client";

import { BUILTIN_THEMES } from "@netrics/domain";
import { AddTile } from "@netrics/ui/components/add-tile";
import { BarTitle } from "@netrics/ui/components/bar-title";
import { IconButton } from "@netrics/ui/components/icon-button";
import { ListRow } from "@netrics/ui/components/list-row";
import {
  SlideThumbnail,
  type SlideColors,
  type SlideStub,
} from "@netrics/ui/components/slide-thumbnail";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Truncate } from "@netrics/ui/components/truncate";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryState } from "../section";

/*
 * The Studio's chrome built from the package (#1469): the bar title in
 * an editor's bar and in the rail's head, the add tiles of the widget
 * palette and the compact rail, and review mode's list rows. Each looks
 * as the Studio draws it today. Client components: a row takes a press
 * and becomes the current one; a tile adds nothing here.
 */

/** Its bar: Back as an icon link, the title cut to its room, the state. */
export function BarTitleExamples() {
  const t = useT("gallery.editorParts");
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <GalleryState caption={t("bar")}>
        {/* As the Studio's bar: the title as wide as its words, cut
            when the bar is not; a grid track, so its whole line never
            sizes the page. */}
        <div className="grid min-h-14 w-full min-w-0 grid-cols-[auto_minmax(4rem,max-content)_max-content] items-center justify-start gap-2">
          <IconButton
            asChild
            variant="ghost"
            icon="chevron-left"
            label={t("back")}
          >
            <a href="#gallery-editor-parts-heading" />
          </IconButton>
          <BarTitle headingLevel={4}>{t("dashboardName")}</BarTitle>
          <StatusChip tone="neutral" className="shrink-0">
            {t("saved")}
          </StatusChip>
        </div>
      </GalleryState>
      <GalleryState caption={t("described")}>
        <div className="flex w-52 max-w-full min-w-0 items-center gap-2">
          <BarTitle
            headingLevel={4}
            description={t("slidesSummary")}
            className="flex-1"
          >
            {t("slides")}
          </BarTitle>
          <IconButton
            variant="ghost"
            icon="plus"
            label={t("addSlide")}
            description={t("addSlideDescription")}
          />
        </div>
      </GalleryState>
    </div>
  );
}

const PALETTE = ["metric", "line", "bar", "gauge", "review", "text"] as const;

/**
 * The palette in a wide rail's width (two columns, one type blocked with
 * its reason) and the compact rail's Add widget tile, as high as its
 * German words need. A long German word is hyphenated where the engine
 * knows German ("Liniendia-gramm" in Chromium and Firefox); the pinned
 * Linux WebKit has no German hyphenation, so its images cut the word
 * at the line's end ("Liniendiagra/mm"), as the Studio's tiles do there.
 */
export function AddTileExamples() {
  const t = useT("gallery.editorParts");
  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-6">
      <GalleryState caption={t("palette")}>
        <div
          role="group"
          aria-label={t("paletteLabel")}
          className="grid w-46 grid-cols-2 gap-1.5"
        >
          {PALETTE.map((type) => (
            <AddTile
              key={type}
              icon={`widget-${type}`}
              label={t(`types.${type}`)}
              aria-label={t("addType", { type: t(`types.${type}`) })}
              disabledReason={type === "gauge" ? t("noGoals") : undefined}
              onSelect={() => {}}
              draggable
            />
          ))}
        </div>
      </GalleryState>
      <GalleryState caption={t("compact")}>
        <div className="w-18">
          <AddTile
            size="small"
            icon="plus"
            label={t("addWidget")}
            onSelect={() => {}}
          />
        </div>
      </GalleryState>
    </div>
  );
}

/** A dashboard theme's colours, as review mode passes the Studio's. */
const COLORS: SlideColors = (() => {
  const { background, surface, border, accent } =
    BUILTIN_THEMES.netrics_dark.tokens;
  return { background, surface, border, accent };
})();

const SLIDES: {
  key: "welcome" | "revenue" | "reviews";
  seconds: number;
  hidden?: boolean;
  stubs: readonly SlideStub[];
}[] = [
  {
    key: "welcome",
    seconds: 10,
    stubs: [
      { left: 0, top: 0, width: 100, height: 30, kind: "text", quiet: true },
      { left: 0, top: 30, width: 50, height: 70 },
      { left: 50, top: 30, width: 50, height: 70 },
    ],
  },
  {
    key: "revenue",
    seconds: 20,
    stubs: [
      { left: 0, top: 0, width: 100, height: 22, kind: "text", quiet: true },
      { left: 0, top: 22, width: 100, height: 78, kind: "chart" },
    ],
  },
  {
    key: "reviews",
    seconds: 30,
    hidden: true,
    stubs: [
      { left: 0, top: 0, width: 60, height: 100, kind: "bars" },
      { left: 60, top: 0, width: 40, height: 100, kind: "text", quiet: true },
    ],
  },
];

/**
 * Review mode's slides: a press chooses the slide (the current row on
 * the subtle ground, with the bar), the pencil after each row is its own
 * control.
 */
export function ListRowExamples() {
  const t = useT("gallery.editorParts");
  const [current, setCurrent] = useState<string>("welcome");
  return (
    <ol
      aria-label={t("listLabel")}
      className="m-0 flex w-full max-w-md min-w-0 list-none flex-col gap-1 p-0"
    >
      {SLIDES.map((slide, index) => {
        const title = t(`slideTitles.${slide.key}`);
        return (
          <li key={slide.key} className="min-w-0">
            <ListRow
              current={slide.key === current}
              onSelect={() => setCurrent(slide.key)}
              leading={
                <span className="w-20">
                  <SlideThumbnail
                    aspectRatio={16 / 9}
                    colors={COLORS}
                    stubs={slide.stubs}
                  />
                </span>
              }
              description={
                <>
                  <span className="me-0.5 tabular-nums">
                    {t("seconds", { seconds: slide.seconds })}
                  </span>
                  {slide.hidden ? (
                    <StatusChip tone="neutral">{t("hidden")}</StatusChip>
                  ) : null}
                </>
              }
              trailing={
                <IconButton
                  variant="ghost"
                  icon="pencil"
                  label={t("editSlide", { number: index + 1 })}
                />
              }
            >
              <span className="shrink-0 text-ink-muted tabular-nums">
                {index + 1}
              </span>
              <Truncate>{title}</Truncate>
            </ListRow>
          </li>
        );
      })}
    </ol>
  );
}
