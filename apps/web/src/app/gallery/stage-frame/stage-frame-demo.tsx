"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import {
  StageFrame,
  useStageFrameLayout,
  type StageSheet,
} from "@netrics/ui/components/stage-frame";
import {
  SlideThumbnail,
  type SlideStub,
} from "@netrics/ui/components/slide-thumbnail";
import { Textarea } from "@netrics/ui/components/textarea";
import { Truncate } from "@netrics/ui/components/truncate";
import { cn } from "@netrics/ui/lib/cn";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

export type DemoSheet = StageSheet;

/** Twelve slides; the third is the one on the stage. */
const SLIDES = [
  "Overview",
  "Revenue by channel",
  "Revenue by sales channel and country",
  "Subscriptions",
  "Trials started",
  "Churn",
  "App ratings",
  "Support replies",
  "Ad spend",
  "Search Console clicks",
  "Goals for the quarter",
  "Thank you",
];
const CURRENT = 2;

/** The thumbnails in the admin theme's own colours. */
const THUMBNAIL_COLORS = {
  background: "var(--background)",
  surface: "var(--surface)",
  border: "var(--line)",
};
const STUBS: readonly (readonly SlideStub[])[] = [
  [{ left: 0, top: 0, width: 100, height: 100, kind: "text" }],
  [
    { left: 0, top: 0, width: 48, height: 100, kind: "chart" },
    { left: 52, top: 0, width: 48, height: 100, kind: "bars" },
  ],
  [
    { left: 0, top: 0, width: 100, height: 30 },
    { left: 0, top: 36, width: 100, height: 64, kind: "bars" },
  ],
];

/** The inspector's fields: label key, value. */
const FIELDS = [
  ["fieldTitle", "Revenue by sales channel and country"],
  ["fieldSubtitle", "Last 7 days, in euros"],
  ["fieldMetric", "Revenue"],
  ["fieldCompare", "The 7 days before"],
  ["fieldGoal", "120,000 € a week"],
  ["fieldUnit", "€"],
  ["fieldDecimals", "0"],
  ["fieldEmpty", "No sales yet"],
] as const;

/**
 * The gallery's picture editor in a StageFrame: its own state for the
 * collapsed panels, the inspector's width and the sheet, as an editor
 * keeps them.
 */
export function StageFrameDemo({ firstSheet }: { firstSheet: DemoSheet }) {
  const t = useT("gallery.stageFrame");
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(352);
  const [sheet, setSheet] = useState<StageSheet>(firstSheet);
  return (
    <StageFrame
      data-testid="stage-frame"
      bar={
        <DemoBar
          railCollapsed={railCollapsed}
          onRailCollapsedChange={setRailCollapsed}
          inspectorCollapsed={inspectorCollapsed}
          onInspectorCollapsedChange={setInspectorCollapsed}
        />
      }
      banner={
        <Banner tone="info" title={t("bannerTitle")}>
          {t("bannerText")}
        </Banner>
      }
      rail={<DemoRail />}
      stage={<DemoStage />}
      inspector={<DemoInspector />}
      railLabel={t("rail")}
      stageLabel={t("stage")}
      inspectorLabel={t("inspector")}
      railCollapsed={railCollapsed}
      onRailCollapsedChange={setRailCollapsed}
      inspectorCollapsed={inspectorCollapsed}
      onInspectorCollapsedChange={setInspectorCollapsed}
      inspectorWidth={inspectorWidth}
      onInspectorWidthChange={setInspectorWidth}
      inspectorWidthLimits={[304, 480]}
      sheet={sheet}
      onSheetChange={setSheet}
      sheetTitle={t("selection")}
      labels={{
        divider: t("divider"),
        sheetHandle: t("sheetHandle"),
        sheetExpand: t("sheetExpand"),
        sheetCollapse: t("sheetCollapse"),
      }}
    />
  );
}

function DemoBar(props: {
  railCollapsed: boolean;
  onRailCollapsedChange: (collapsed: boolean) => void;
  inspectorCollapsed: boolean;
  onInspectorCollapsedChange: (collapsed: boolean) => void;
}) {
  const t = useT("gallery.stageFrame");
  const { layout } = useStageFrameLayout();
  // The panels collapse from 1,020 px only.
  const toggles = layout === "wide" || layout === "narrow";
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 py-2">
      {toggles ? (
        <IconButton
          variant="ghost"
          icon={props.railCollapsed ? "menu-expand" : "menu-minimize"}
          label={props.railCollapsed ? t("showRail") : t("hideRail")}
          aria-pressed={!props.railCollapsed}
          onClick={() => props.onRailCollapsedChange(!props.railCollapsed)}
        />
      ) : null}
      <h1 className="m-0 flex w-0 min-w-40 flex-1 text-base leading-6 font-semibold text-ink">
        <Truncate>{t("title")}</Truncate>
      </h1>
      <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
        <Button variant="secondary" size="small">
          {t("preview")}
        </Button>
        <Button size="small">{t("save")}</Button>
        {toggles ? (
          <IconButton
            variant="ghost"
            icon={props.inspectorCollapsed ? "chevron-left" : "chevron-right"}
            label={
              props.inspectorCollapsed ? t("showInspector") : t("hideInspector")
            }
            aria-pressed={!props.inspectorCollapsed}
            onClick={() =>
              props.onInspectorCollapsedChange(!props.inspectorCollapsed)
            }
          />
        ) : null}
      </div>
    </div>
  );
}

function DemoRail() {
  const t = useT("gallery.stageFrame");
  const { compactRail } = useStageFrameLayout();
  return (
    <ol className="m-0 flex list-none flex-col gap-1 p-2">
      {SLIDES.map((name, index) => {
        const label = t("slide", { number: index + 1, name });
        return (
          <li key={name}>
            <button
              type="button"
              aria-current={index === CURRENT ? "true" : undefined}
              aria-label={compactRail ? label : undefined}
              className={cn(
                "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-small p-1.5 text-start text-[13px] text-ink outline-none",
                "hover:bg-fill focus-visible:focus-ring aria-[current]:bg-subtle aria-[current]:font-semibold",
                compactRail && "flex-col gap-1",
              )}
            >
              <span
                aria-hidden="true"
                className="w-5 shrink-0 text-center text-xs text-ink-muted tabular-nums"
              >
                {index + 1}
              </span>
              <span
                aria-hidden="true"
                className={cn("shrink-0", compactRail ? "w-14" : "w-12")}
              >
                <SlideThumbnail
                  aspectRatio={16 / 9}
                  colors={THUMBNAIL_COLORS}
                  stubs={STUBS[index % STUBS.length]!}
                />
              </span>
              {compactRail ? null : <Truncate>{name}</Truncate>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function DemoStage() {
  const t = useT("gallery.stageFrame");
  return (
    <>
      <div className="flex h-10 shrink-0 items-center justify-between gap-3 text-[13px] text-ink-muted">
        <span className="min-w-0 truncate">
          {t("stageHead", { number: CURRENT + 1, count: SLIDES.length })}
        </span>
        <span className="shrink-0">{t("format")}</span>
      </div>
      {/* The picture: 16:9, as large as fits the stage both ways. */}
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size] max-phone:[container-type:inline-size]">
        <div
          data-testid="stage-frame-picture"
          className="grid aspect-video w-[min(100cqw,calc(100cqh*16/9))] place-items-center rounded-card bg-surface text-ink-muted ring-1 ring-line"
        >
          16:9
        </div>
      </div>
    </>
  );
}

function DemoInspector() {
  const t = useT("gallery.stageFrame");
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-col gap-4 p-4">
        <h2 className="m-0 text-[15px] font-semibold text-ink">
          {t("fieldsTitle")}
        </h2>
        {FIELDS.map(([key, value]) => (
          <Field key={key} label={t(key)}>
            <Input defaultValue={value} />
          </Field>
        ))}
        <Field label={t("fieldNote")}>
          <Textarea rows={4} />
        </Field>
      </div>
      {/* Pinned to the inspector's bottom edge while the form scrolls. */}
      <div className="sticky bottom-0 mt-auto flex justify-end gap-2 border-t border-line-soft bg-surface px-4 py-3">
        <Button variant="secondary" size="small">
          {t("reset")}
        </Button>
        <Button size="small">{t("apply")}</Button>
      </div>
    </div>
  );
}
