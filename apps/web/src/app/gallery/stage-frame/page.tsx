import { cn } from "@netrics/ui/lib/cn";
import type { Metadata } from "next";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { StageFrameDemo, type DemoSheet } from "./stage-frame-demo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery.stageFrame");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const SHEETS: readonly DemoSheet[] = ["peek", "half", "full"];

/**
 * StageFrame (the Studio's frame) around a picture editor's stand-in:
 * long German labels in the bar, a banner, twelve slides in the rail, a
 * 16:9 box that fits the stage, a long inspector form with a pinned
 * footer. It sits in a stand-in for the shell as the Studio does: a strip
 * where the top bar is, the minimized menu's room (68 px) and a content
 * container without padding. The bar's buttons collapse the rail and the
 * inspector (from 1,020 px); below 1,020 px the inspector is a sheet,
 * `?sheet=peek|half|full` its first detent (half by default).
 * `?container=900` puts the frame in a 900 px wide box (the stage keeps
 * 360 px at any window). Checked by e2e/shell-stage-frame.spec.ts and the
 * visual checks (gallery.visual.spec.ts, "stage frame").
 */
export default async function StageFrameGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { container, sheet } = await searchParams;
  const t = await getT("gallery.stageFrame");
  const boxed = container === "900";
  const firstSheet = SHEETS.find((name) => name === sheet) ?? "half";
  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
      <div className="flex min-w-0 items-center gap-3 px-5 pt-4 pb-3 max-phone:px-4">
        <Link
          href="/gallery"
          className="shrink-0 rounded-small font-semibold text-ink no-underline outline-none focus-visible:focus-ring"
        >
          {t("back")}
        </Link>
        <span aria-hidden="true" className="text-ink-faint">
          /
        </span>
        <span className="min-w-0 truncate text-ink-muted">{t("strip")}</span>
      </div>
      <div className="grid min-h-0 grid-cols-[68px_minmax(0,1fr)] max-phone:grid-cols-[minmax(0,1fr)]">
        <div className="max-phone:hidden" />
        <main
          data-testid="stage-frame-demo"
          className={cn(
            "min-h-0 min-w-0 overflow-hidden rounded-tl-frame bg-surface max-phone:rounded-t-frame",
            boxed && "border-e border-line",
          )}
          style={boxed ? { width: 900, maxWidth: "100%" } : undefined}
        >
          <StageFrameDemo firstSheet={firstSheet} />
        </main>
      </div>
    </div>
  );
}
