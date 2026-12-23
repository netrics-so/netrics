"use client";

import { useMemo, useState } from "react";

import type {
  Dashboard,
  WorkspaceImage,
  WorkspaceMetric,
  WorkspaceTheme,
} from "@netrics/contracts";
import type { DashboardFilterValue } from "@netrics/domain";

import { DashboardDataProvider } from "@/components/studio/dashboard-data-provider";
import { useUnreadableLabels } from "@/components/studio-editor/stage/use-unreadable-labels";
import { useCanvasEnvironment } from "@/components/studio-editor/context/use-canvas-environment";
import { EditorCanvas } from "@/components/studio-editor/editor-canvas";
import {
  PreviewScreen,
  availableFor,
} from "@/components/studio-editor/format-preview";
import { useDraftProductApps } from "@/components/studio-editor/use-draft-product-apps";
import { useLocale } from "@/lib/i18n/client";
import {
  documentProblems,
  initialStudioState,
  primaryOf,
  selectedSlide,
} from "@/lib/studio-document";
import { PREVIEW_DEVICES, frameLayout } from "@/lib/studio-formats";
import { resolveDashboardTheme } from "@/lib/studio-theme";
import { toStudioImage, type StudioConnection } from "@/lib/studio-widgets";

import {
  HARNESS_BOXES,
  HARNESS_DEVICES,
  isDeviceBox,
  type HarnessBoxId,
} from "./boxes";

/** Nothing is selected, dragged or changed: every action is dropped. */
const ignore = () => {};
const NO_FILTER_VALUES: Record<string, DashboardFilterValue> = {};
/** The format warnings are not drawn here: no models or tables needed. */
const NO_MODELS = { models: [] };
const NO_TABLES = { tables: [] };

/**
 * Today's Studio canvas (`EditorCanvas`, no selection, no drag) or a
 * device preview's screen (`PreviewScreen` in today's `.device-screen`,
 * without the bezel: only its fill and ring behind the screen's corners),
 * with the environment the Studio gives them (`useCanvasEnvironment`),
 * placed at `box` on its ground and in its layer (`boxes.ts`). No shell,
 * no `.studio-page`: the surface root is the outermost one.
 */
export function StudioCanvasHarness({
  box,
  workspaceId,
  dashboard,
  timeZone,
  metrics,
  connections,
  customThemes,
  images,
}: {
  box: HarnessBoxId;
  workspaceId: string;
  dashboard: Dashboard;
  timeZone: string;
  metrics: WorkspaceMetric[];
  connections: Record<string, StudioConnection>;
  customThemes: WorkspaceTheme[];
  images: WorkspaceImage[];
}) {
  const locale = useLocale();
  // The draft as the Studio opens it, never changed.
  const [state] = useState(() => initialStudioState(dashboard, locale));
  const { draft } = state;
  const slide = selectedSlide(state);
  const primaryFormat = primaryOf(draft);
  const customTheme = draft.settings.themeId
    ? (customThemes.find((theme) => theme.id === draft.settings.themeId) ??
      null)
    : null;
  const theme = resolveDashboardTheme(draft.settings, customTheme);
  const products = useDraftProductApps(
    workspaceId,
    draft.settings.dataFilters,
    state.version,
    dashboard.productApps,
  );
  const studioImages = useMemo(
    () =>
      new Map(
        images.map((image) => [image.id, toStudioImage(workspaceId, image)]),
      ),
    [images, workspaceId],
  );
  const metricsById = useMemo(
    () =>
      new Map(
        metrics.map((metric) => [
          `${metric.connectionId}|${metric.key}`,
          metric,
        ]),
      ),
    [metrics],
  );
  const { env, previewContext } = useCanvasEnvironment({
    workspaceId,
    draft,
    primaryFormat,
    theme,
    timeZone,
    locale,
    filterValues: NO_FILTER_VALUES,
    catalogs: {
      metricsById,
      connections,
      studioImages,
      products,
      catalog: NO_MODELS,
      tableCatalog: NO_TABLES,
    },
  });
  const widgetsWithProblems = useMemo(
    () =>
      new Set(
        documentProblems(draft, locale, products.known).flatMap((problem) =>
          problem.widgetId ? [problem.widgetId] : [],
        ),
      ),
    [draft, locale, products.known],
  );
  const unreadable = useUnreadableLabels(
    draft,
    metricsById,
    theme.tokens.fontScale,
  );

  const frame = HARNESS_BOXES[box];
  let surface = null;
  if (slide && isDeviceBox(box)) {
    // As DeviceFrame (format-preview.tsx) draws the screen in today's
    // preview, in the window the box was measured in.
    const { target, device: id } = HARNESS_DEVICES[box];
    const device = PREVIEW_DEVICES[id];
    const layout = frameLayout(
      device,
      availableFor(frame.window, frame.window),
    );
    surface = (
      <div
        className="device-screen"
        style={{
          width: layout.screen.width,
          height: layout.screen.height,
          borderRadius:
            device.kind === "phone" || device.kind === "tablet"
              ? layout.radius * 0.6
              : 0,
        }}
      >
        <div
          className={
            target === "scroll"
              ? "device-viewport device-viewport--scroll"
              : "device-viewport"
          }
          style={{
            width: device.screen.width,
            height: device.screen.height,
            transform: `scale(${layout.scale})`,
          }}
        >
          <PreviewScreen
            context={previewContext}
            target={target}
            device={device}
            slideId={slide.id}
            page={0}
          />
        </div>
      </div>
    );
  } else if (slide) {
    surface = (
      <EditorCanvas
        slide={slide}
        dashboardName={draft.name}
        settings={draft.settings}
        tokens={theme.tokens}
        env={env}
        selectedWidgetId={null}
        widgetsWithProblems={widgetsWithProblems}
        dispatch={ignore}
        unreadable={unreadable.byWidget}
        primaryFormat={primaryFormat}
        format={primaryFormat}
      />
    );
  }

  return (
    <DashboardDataProvider
      workspaceId={workspaceId}
      slides={draft.slides}
      filters={draft.settings.dataFilters ?? []}
      values={NO_FILTER_VALUES}
    >
      <div className="relative h-dvh overflow-hidden">
        {/* The scroller the Studio paints the box in (boxes.ts): opaque and
            a pixel too short for its content, so Chromium composites it as
            it does the Studio's content container, with the same origin
            (gradients dither alike) and subpixel text. */}
        <div
          className="absolute overflow-auto"
          style={{ ...frame.layer, background: frame.ground }}
        >
          <div style={{ height: frame.layer.height + 1 }} />
          {frame.frame ? (
            <div
              className="absolute"
              style={{
                left: frame.frame.left - frame.layer.left,
                top: frame.frame.top - frame.layer.top,
                width: frame.frame.width,
                height: frame.frame.height,
                borderRadius: frame.frame.radius,
                background: frame.frame.fill,
                boxShadow: `inset 0 0 0 2px ${frame.frame.ring}`,
              }}
            />
          ) : null}
          <div
            className="absolute"
            style={{
              left: frame.left - frame.layer.left,
              top: frame.top - frame.layer.top,
              width: frame.width,
            }}
          >
            {surface}
          </div>
        </div>
      </div>
    </DashboardDataProvider>
  );
}
