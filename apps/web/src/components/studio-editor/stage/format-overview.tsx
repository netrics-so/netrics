"use client";

import { CardGrid } from "@netrics/ui/components/card-grid";
import { MediaCard } from "@netrics/ui/components/media-card";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useT } from "@/lib/i18n/client";
import type { ScreenSize } from "@/lib/screen-view";
import {
  deviceOf,
  type FormatViewState,
  type PreviewTarget,
  type TargetStatus,
} from "@/lib/studio-formats";
import type { PreviewContext } from "@/lib/studio-preview";

import { PreviewScreen } from "../shared/device-screen";
import { useTargetName } from "../shared/use-target-name";
import { PreviewFrame } from "./format-preview";

/**
 * Room for a device on a card: the card is at least 14 rem wide (the
 * grid's small columns, so a tablet shows two), its picture 16 px less.
 */
const THUMBNAIL: ScreenSize = { width: 208, height: 168 };

/**
 * "All formats" (ADR 0017 section 10; web UI redesign, stage 5, Task 12;
 * spec "The picture", view 4): a `CardGrid` with one card per target, in
 * the tabs' order, each the target's device with the selected slide (the
 * scroll view shows the dashboard) at card size, its name, its state and
 * its marks. A card is one button that opens its target; its name says
 * the state and the marks too ("Portrait 9:16, Auto, 2 screens use this
 * format").
 */
export function FormatOverview({
  context,
  view,
  statuses,
  slideId,
  panelId,
  onOpen,
}: {
  context: PreviewContext;
  view: FormatViewState;
  statuses: readonly TargetStatus[];
  slideId: string;
  panelId: string;
  onOpen: (target: PreviewTarget) => void;
}) {
  const t = useT("studio.formats");
  const stage = useT("studio.stage");
  const nameOf = useTargetName();
  return (
    <div id={panelId} className="flex min-w-0 flex-col gap-3">
      <p className="m-0 text-sm text-ink-muted">{t("overviewHelp")}</p>
      <CardGrid label={stage("allFormats")} minColumnWidth="small">
        {statuses.map((status) => {
          const { name, ratio } = nameOf(status.target);
          const device = deviceOf(view, status.target);
          const title = status.target === "scroll" ? name : `${name} ${ratio}`;
          const layout =
            status.target === "scroll"
              ? stage("layout.scroll")
              : stage(`layout.${status.layout}`);
          const marks = [
            layout,
            ...(status.toReview > 0
              ? [t("toReview", { count: status.toReview })]
              : []),
            ...(status.attention > 0 ? [stage("needsAttention")] : []),
            ...(status.screens > 0
              ? [stage("screens", { count: status.screens })]
              : []),
          ];
          return (
            <MediaCard
              key={status.target}
              data-target={status.target}
              title={title}
              render={
                <button
                  type="button"
                  // What shows first, then the state and the marks.
                  aria-label={[title, ...marks].join(", ")}
                  onClick={() => onOpen(status.target)}
                />
              }
              description={t(`device.${device.id}`)}
              badges={
                <>
                  <StatusChip tone="neutral">{layout}</StatusChip>
                  {status.toReview > 0 ? (
                    <StatusChip tone="warning">
                      {t("toReview", { count: status.toReview })}
                    </StatusChip>
                  ) : null}
                  {status.attention > 0 ? (
                    <StatusChip tone="warning">
                      {stage("needsAttention")}
                    </StatusChip>
                  ) : null}
                  {status.screens > 0 ? (
                    <StatusChip tone="neutral">
                      {stage("screens", { count: status.screens })}
                    </StatusChip>
                  ) : null}
                </>
              }
              media={
                // A picture only, out of the tab order and the reading order:
                // the card's button opens it and names it.
                <div
                  inert
                  aria-hidden="true"
                  className="flex h-42 items-center justify-center overflow-hidden rounded-small"
                >
                  <PreviewFrame
                    device={device}
                    available={THUMBNAIL}
                    scroll={status.target === "scroll"}
                  >
                    <PreviewScreen
                      context={context}
                      target={status.target}
                      device={device}
                      slideId={slideId}
                      page={0}
                    />
                  </PreviewFrame>
                </div>
              }
            />
          );
        })}
      </CardGrid>
    </div>
  );
}
