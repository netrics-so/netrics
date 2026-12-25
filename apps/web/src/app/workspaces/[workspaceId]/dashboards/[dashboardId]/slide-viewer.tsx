"use client";

import { Button } from "@netrics/ui/components/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";
import { cn } from "@netrics/ui/lib/cn";
import { useMemo, useRef, useState, type ReactNode } from "react";

import type { Dashboard } from "@netrics/contracts";
import type { ThemeTokens } from "@netrics/domain";

import {
  LiveWidget,
  SlideCanvas,
  useOffline,
} from "@/components/studio/slide-canvas";
import { playerEntries } from "@/components/studio/slide-player";
import { useLocale, useT } from "@/lib/i18n/client";
import { pageLabel, screenFormatOf, type ScreenSize } from "@/lib/screen-view";
import { keptSlideId } from "@/lib/slide-rotation";
import { logoImageId, slideTitle, type StudioEnv } from "@/lib/studio-widgets";
import { useFullscreen, useViewportSize, useWakeLock } from "@/lib/use-screen";

/**
 * The dashboard read-only in screen view (ADR 0015, ADR 0017 sections 5
 * and 11): tabs for its slides and the selected slide on a canvas of the
 * viewport's shape and format, in the dashboard's theme, with live
 * numbers. A slide on several pages in that format has a tab per page
 * ("Sales 1/2"); a hidden slide says so on a quieter second line. "Full
 * screen" shows the canvas on the whole screen and keeps it awake while
 * it does (where the browser allows; failures are ignored). Editing is
 * the Studio's (#223).
 *
 * The chrome is the package's (spec "The slide tabs"; web UI redesign,
 * stage 5, Task 18): `Tabs`, a ghost `Button` for full screen, the frame
 * a `div` with the card's corner and hairline and the screen's aspect
 * ratio (full screen: neither). The slide fades in on a wrapper inside
 * the frame; `SlideCanvas` and what it draws are the surface, unchanged.
 */
export function SlideViewer({
  dashboard,
  tokens,
  env,
  viewport: assumedViewport = null,
}: {
  dashboard: Dashboard;
  tokens: ThemeTokens;
  env: StudioEnv;
  /** The viewport assumed until measured (server render, tests). */
  viewport?: ScreenSize | null;
}) {
  const locale = useLocale();
  const t = useT("slideTabs");
  const { slides } = dashboard;
  const viewport = useViewportSize() ?? assumedViewport;
  const format = screenFormatOf(viewport);
  const entries = useMemo(
    () =>
      playerEntries(
        slides.map((slide) => ({ ...slide, durationSec: 0 })),
        dashboard.primaryFormat,
        format,
      ),
    [slides, dashboard.primaryFormat, format],
  );
  // Keep the selected slide (or page) across refreshes and resizes, by id;
  // a page that is gone falls back to its slide, else the first.
  const [selectedId, setSelectedId] = useState(entries[0]?.id ?? null);
  const shownId = keptSlideId(entries, selectedId, true);
  const index = Math.max(
    0,
    entries.findIndex((entry) => entry.id === shownId),
  );
  const entry = entries[index];
  const frame = useRef<HTMLDivElement>(null);
  const offline = useOffline();
  const fullscreen = useFullscreen(frame);
  useWakeLock(fullscreen.active);

  if (!entry) {
    return null;
  }
  const { slide } = entry;
  const tabbed = entries.length > 1;
  const aspect = viewport
    ? `${Math.round(viewport.width)} / ${Math.round(viewport.height)}`
    : "16 / 9";

  // The frame: the screen's shape with the card's corner and hairline;
  // on the whole screen, neither.
  const frameClass = cn(
    "relative min-w-0 overflow-hidden",
    fullscreen.active
      ? "h-full w-full rounded-none border-0"
      : "rounded-card border border-line",
  );
  const frameStyle = fullscreen.active ? undefined : { aspectRatio: aspect };
  const canvas = (
    // The slide's fade, on a wrapper: the canvas's own markup stays.
    <div
      key={entry.id}
      className="h-full w-full animate-fade-in motion-reduce:animate-none"
    >
      <SlideCanvas
        slide={slide}
        tokens={tokens}
        showHeader={dashboard.settings.showHeader}
        header={{
          name: dashboard.name,
          slideName: slide.name,
          pageLabel: pageLabel(entry.page, entry.pages),
          logoImageId: logoImageId(dashboard.settings),
          offline,
        }}
        images={env.images}
        renderWidget={(widget) => <LiveWidget widget={widget} env={env} />}
        primaryFormat={dashboard.primaryFormat}
        format={format}
        placements={entry.placements}
        screen={viewport}
        fill
      />
    </div>
  );
  const fullscreenButton = fullscreen.supported ? (
    <Button
      variant="ghost"
      size="small"
      icon={fullscreen.active ? "fullscreen-exit" : "fullscreen"}
      aria-pressed={fullscreen.active}
      onClick={fullscreen.toggle}
      className="ms-auto shrink-0"
    >
      {fullscreen.active ? t("exitFullScreen") : t("fullScreen")}
    </Button>
  ) : null;
  const empty =
    slide.widgets.length === 0 ? (
      <p className="m-0 text-sm text-ink-muted">{t("empty")}</p>
    ) : null;
  const shell = (bar: ReactNode, body: ReactNode) => (
    <section aria-label={t("label")} className="flex min-w-0 flex-col gap-3">
      {bar}
      {body}
      {empty}
    </section>
  );

  if (!tabbed)
    return shell(
      fullscreenButton ? (
        <div className="flex min-w-0 items-end gap-3">{fullscreenButton}</div>
      ) : null,
      <div ref={frame} className={frameClass} style={frameStyle}>
        {canvas}
      </div>,
    );

  return (
    <Tabs
      value={entry.id}
      onValueChange={(value) => setSelectedId(value as string)}
      className="gap-0"
    >
      {shell(
        <div className="flex min-w-0 items-end gap-3">
          <TabsList
            aria-label={t("label")}
            activateOnFocus
            className="min-w-0 flex-1"
          >
            {entries.map((candidate) => {
              const label = pageLabel(candidate.page, candidate.pages);
              const title = slideTitle(
                candidate.slide,
                slides.indexOf(candidate.slide),
                locale,
              );
              return (
                <TabsTrigger key={candidate.id} value={candidate.id}>
                  {candidate.slide.enabled ? (
                    label ? (
                      `${title} ${label}`
                    ) : (
                      title
                    )
                  ) : (
                    <span className="flex flex-col items-start leading-tight">
                      <span>{label ? `${title} ${label}` : title}</span>
                      <span className="text-xs font-normal text-ink-muted">
                        {t("hidden")}
                      </span>
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
          {fullscreenButton}
        </div>,
        <TabsContent
          ref={frame}
          value={entry.id}
          className={frameClass}
          style={frameStyle}
        >
          {canvas}
        </TabsContent>,
      )}
    </Tabs>
  );
}
