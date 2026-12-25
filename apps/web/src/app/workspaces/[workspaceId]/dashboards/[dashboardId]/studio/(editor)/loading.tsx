"use client";

import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { StageFrame } from "@netrics/ui/components/stage-frame";

import { useId } from "react";

import { useT } from "@/lib/i18n/client";

/** Nothing to change while the Studio loads: the frame's state is fixed. */
const KEEP = () => {};

/** The shape of a button that is not there yet (disabled, as it will be). */
function ButtonShape({ className }: { className: string }) {
  return <Skeleton className={`h-8 rounded-control ${className}`} />;
}

/** An icon button's place (40 px) with its glyph's shape. */
function IconShape({ className = "" }: { className?: string }) {
  return (
    <span className={`grid size-10 shrink-0 place-items-center ${className}`}>
      <Skeleton className="size-5 rounded-small" />
    </span>
  );
}

/** A field: its label's line and the control's box. */
function FieldShape() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="w-24" />
      <Skeleton className="h-10 rounded-control" />
    </div>
  );
}

/**
 * The Studio while its lists load (spec "States", Loading): the frame's
 * own skeleton, so nothing jumps when the editor arrives: the bar with a
 * name and the buttons' shapes, the rail's head and three slide rows, a 16:9
 * picture in the stage, the inspector's title and four fields. Below
 * 720 px the review mode's shape (Task 20): the bar, the note, the format,
 * the preview and three slide rows. One busy region named "Loading the
 * Studio" by its one heading (visually hidden); nothing in it takes the
 * focus. It streams after
 * `layout.tsx` has answered (a 404 never shows it).
 */
export default function StudioLoading() {
  const t = useT("studio.states");
  const editor = useT("studio.editor");
  const rail = useT("studio.rail");
  const heading = useId();
  return (
    <Page width="full" fill>
      <div
        aria-busy="true"
        aria-labelledby={heading}
        role="region"
        className="flex min-h-0 flex-1 flex-col"
      >
        {/* The page's one heading while it loads, for screen readers (the
            dashboard's name, the editor's heading, is not known yet). */}
        <h1 id={heading} className="sr-only">
          {t("loading")}
        </h1>
        <div inert className="flex min-h-0 flex-1 flex-col max-phone:hidden">
          <StageFrame
            bar={
              // The real bar's shapes in its order and widths (bar/studio-bar.tsx),
              // so nothing moves when it arrives.
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <IconShape className="max-narrow:hidden" />
                <span className="flex h-8 w-[6.5rem] shrink-0 items-center px-3 max-narrow:hidden">
                  <Skeleton className="w-full" />
                </span>
                <IconShape className="narrow:hidden" />
                <Skeleton className="h-5 w-40 shrink" />
                <Skeleton className="h-6 w-16 shrink-0" />
                <span className="min-w-2 flex-1" />
                <IconShape />
                <IconShape />
                <ButtonShape className="w-20 shrink-0 max-narrow:hidden @max-[85rem]/stage-bar:hidden" />
                <IconShape className="max-narrow:hidden @min-[85rem]/stage-bar:hidden" />
                <ButtonShape className="w-40 shrink-0 max-narrow:hidden @max-[85rem]/stage-bar:hidden" />
                <IconShape className="max-narrow:hidden @min-[85rem]/stage-bar:hidden" />
                <ButtonShape className="w-16 shrink-0" />
                <IconShape />
                <IconShape className="max-narrow:hidden" />
              </div>
            }
            rail={
              // The rail's head and rows (rail/slide-rail.tsx), wide or
              // compact by the rail's width as they are.
              <div className="flex flex-col gap-1 px-2 pt-3">
                <div className="flex items-center gap-2 px-1 pb-2 @max-[159px]/stage-rail:justify-center">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 @max-[159px]/stage-rail:hidden">
                    <Skeleton className="w-16" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                  <IconShape />
                </div>
                {[0, 1, 2].map((slide) => (
                  <div
                    key={slide}
                    className="flex items-start gap-2 py-1.5 ps-5 pe-1.5 @max-[159px]/stage-rail:p-1.5"
                  >
                    <Skeleton className="aspect-video h-auto w-16 shrink-0 rounded-small @max-[159px]/stage-rail:w-full" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5 @max-[159px]/stage-rail:hidden">
                      <Skeleton className="w-3/4" />
                      <Skeleton className="h-3 w-8" />
                    </div>
                  </div>
                ))}
              </div>
            }
            stage={
              <div className="flex min-h-0 flex-1 items-start justify-center p-4 xwide:p-6">
                <Skeleton className="aspect-video h-auto rounded-card" />
              </div>
            }
            inspector={
              <div className="flex flex-col gap-5 p-4">
                <Skeleton className="h-5 w-32" />
                <FieldShape />
                <FieldShape />
                <FieldShape />
                <FieldShape />
              </div>
            }
            railLabel={rail("title")}
            stageLabel={editor("stage")}
            inspectorLabel={editor("inspector")}
            railCollapsed={false}
            onRailCollapsedChange={KEEP}
            inspectorCollapsed={false}
            onInspectorCollapsedChange={KEEP}
            inspectorWidth={352}
            onInspectorWidthChange={KEEP}
            inspectorWidthLimits={[304, 480]}
            sheet="peek"
            onSheetChange={KEEP}
            sheetTitle={<Skeleton className="w-32" />}
            labels={{
              divider: editor("inspector"),
              sheetHandle: editor("inspector"),
              sheetExpand: editor("inspector"),
              sheetCollapse: editor("inspector"),
            }}
          />
        </div>
        <div className="flex flex-col gap-4 phone:hidden">
          <div className="flex h-14 items-center gap-3 border-b border-line px-4">
            <ButtonShape className="w-8" />
            <Skeleton className="h-5 w-40" />
            <span className="flex-1" />
            <ButtonShape className="w-8" />
          </div>
          <div className="flex flex-col gap-4 px-4 pb-4">
            <Skeleton className="w-3/4" />
            <Skeleton className="h-10 rounded-control" />
            <Skeleton className="aspect-video h-auto rounded-card" />
            {[0, 1, 2].map((slide) => (
              <div key={slide} className="flex items-center gap-3">
                <Skeleton className="aspect-video h-auto w-20 rounded-small" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="w-1/2" />
                  <Skeleton className="w-1/4" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}
