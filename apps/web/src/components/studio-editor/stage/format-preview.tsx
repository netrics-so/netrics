"use client";

import { useRef, type ReactNode } from "react";

import type {
  FormatWarningItem,
  ScreenFormat,
  ThemeTokens,
} from "@netrics/domain";
import {
  DEVICE_STAND_HEIGHT,
  DeviceFrame,
  type DeviceOrientation,
} from "@netrics/ui/components/device-frame";
import {
  IssueList,
  type IssueListItem,
} from "@netrics/ui/components/issue-list";

import { ScrollView } from "@/components/scroll/scroll-view";
import { LiveScrollWidget } from "@/components/scroll/scroll-widgets";
import { LiveWidget, SlideCanvas } from "@/components/studio/slide-canvas";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  pageLabel,
  slidePages,
  type ScreenSize,
  type SlideLayouts,
} from "@/lib/screen-view";
import {
  deviceOf,
  formatRatio,
  frameLayout,
  type FormatViewState,
  type PreviewDevice,
  type PreviewTarget,
  type TargetStatus,
} from "@/lib/studio-formats";
import { widgetName, type StudioDocument } from "@/lib/studio-document";
import {
  logoImageId,
  scopedSlide,
  slideTitle,
  type StudioEnv,
} from "@/lib/studio-widgets";
import { useElementSize, useViewportSize } from "@/lib/use-screen";

import { slideTargetId, widgetTargetId } from "../studio-targets";

// Device previews of the Studio (ADR 0017 section 10, #283; web UI
// redesign, stage 5, Task 12): the draft in a format, through the real
// renderers (SlideCanvas in screen view, ScrollView for the scroll view)
// with live data, on the device's real screen size scaled into its
// screen. The screen (`.device-screen` > `.device-viewport`, call 28) is
// the dashboard surface and keeps its markup, classes and inline sizes;
// the frame around it (bezel, stand, label) is the package's
// `DeviceFrame`.

/** Stage pixels a preview may use until the stage is measured. */
const FALLBACK_AVAILABLE: ScreenSize = { width: 760, height: 520 };

/** The label under a frame: its 12 px gap and its 16 px line. */
export const FRAME_LABEL_ROOM = 28;

/**
 * Whole pixels the stand and the label may take beyond their shares
 * (the package rounds the stand's foot up to 2 px, the screen's size is
 * rounded to 1/100 px).
 */
const FRAME_SLACK = 2;

/** A device turned as its screen stands. */
export function orientationOf(device: PreviewDevice): DeviceOrientation {
  return device.screen.width >= device.screen.height ? "landscape" : "portrait";
}

/**
 * The room `frameLayout` may fit a device's bezel into so that the whole
 * frame fits `room`: the package's stand under a TV or a monitor (a share
 * of the screen's short side, scaled as the bezel is) and, with `label`,
 * the line under it. `frameLayout` itself is unchanged; only its input
 * leaves room for what it does not know of.
 */
export function frameRoom(
  device: PreviewDevice,
  room: ScreenSize,
  label: boolean,
): ScreenSize {
  // At scale 1: the bezel's outer height in screen pixels.
  const outer = frameLayout(device, {
    width: Number.POSITIVE_INFINITY,
    height: Number.POSITIVE_INFINITY,
  });
  const short = Math.min(device.screen.width, device.screen.height);
  const stand = DEVICE_STAND_HEIGHT[device.kind] * short;
  const height = Math.max(
    0,
    room.height -
      (label ? FRAME_LABEL_ROOM : 0) -
      (stand > 0 ? FRAME_SLACK : 0),
  );
  return {
    width: room.width,
    height: (height * outer.height) / (outer.height + stand),
  };
}

/**
 * A device's screen without its frame: `.device-screen` at the size the
 * frame gives it in `available`, and `children` rendered at the device's
 * real screen size in `.device-viewport`, scaled to fit. The Studio's
 * preview and the canvas harness (`/gallery/studio-canvas`) both draw it,
 * so the harness's device pictures show this markup.
 */
export function DeviceScreen({
  device,
  available,
  scroll = false,
  children,
}: {
  device: PreviewDevice;
  available: ScreenSize;
  /** The screen scrolls (scroll view) instead of fitting (screen view). */
  scroll?: boolean;
  children: ReactNode;
}) {
  const layout = frameLayout(device, available);
  return (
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
          scroll ? "device-viewport device-viewport--scroll" : "device-viewport"
        }
        style={{
          width: device.screen.width,
          height: device.screen.height,
          transform: `scale(${layout.scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The package's `DeviceFrame` (bezel, stand, label) around a device's
 * screen fitted to `available` (`frameRoom` keeps room for the stand and
 * the label).
 */
export function PreviewFrame({
  device,
  available,
  scroll = false,
  label,
  children,
}: {
  device: PreviewDevice;
  available: ScreenSize;
  scroll?: boolean;
  /** The line under the device, which names it; none on a card. */
  label?: string;
  children: ReactNode;
}) {
  return (
    <DeviceFrame
      kind={device.kind}
      orientation={orientationOf(device)}
      {...(label ? { label } : {})}
      data-device={device.id}
    >
      <DeviceScreen
        device={device}
        available={frameRoom(device, available, !!label)}
        scroll={scroll}
      >
        {children}
      </DeviceScreen>
    </DeviceFrame>
  );
}

/** "Portrait TV · 1,080 × 1,920": a device and its screen in CSS px. */
export function useDeviceLabel(): (device: PreviewDevice) => string {
  const t = useT("studio.formats");
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  return (device) =>
    t("frameLabel", {
      device: t(`device.${device.id}`),
      width: number.format(device.screen.width),
      height: number.format(device.screen.height),
    });
}

/** What every preview needs of the Studio. */
export interface PreviewContext {
  document: StudioDocument;
  primaryFormat: ScreenFormat;
  /** The stored custom layouts by slide id. */
  layouts: ReadonlyMap<string, SlideLayouts>;
  tokens: ThemeTokens;
  env: StudioEnv;
}

/** The pages of a draft slide in a format. */
export function draftSlidePages(
  context: PreviewContext,
  slideId: string,
  format: ScreenFormat,
) {
  const slide = context.document.slides.find((entry) => entry.id === slideId);
  return slidePages(slide?.widgets ?? [], {
    primaryFormat: context.primaryFormat,
    format,
    layouts: context.layouts.get(slideId) ?? null,
  });
}

/** The draft's slide (or, for scroll view, the dashboard) on a device. */
export function PreviewScreen({
  context,
  target,
  device,
  slideId,
  page,
}: {
  context: PreviewContext;
  target: PreviewTarget;
  device: PreviewDevice;
  slideId: string;
  page: number;
}) {
  const { document, tokens, env } = context;
  const untitled = useT("studio.editor")("untitled");
  const name = document.name.trim() || untitled;
  if (target === "scroll") {
    return (
      <ScrollView
        name={name}
        logoImageId={logoImageId(document.settings)}
        slides={document.slides.map((slide) =>
          scopedSlide(slide, env.productApps),
        )}
        tokens={tokens}
        images={env.images}
        initialWidth={device.screen.width}
        renderWidget={(widget, size) => (
          <LiveScrollWidget widget={widget} env={env} size={size} />
        )}
      />
    );
  }
  const slide = document.slides.find((entry) => entry.id === slideId);
  if (!slide) return null;
  const pages = draftSlidePages(context, slideId, target);
  const shown = Math.min(page, pages.length - 1);
  return (
    <SlideCanvas
      slide={{
        ...scopedSlide(slide, context.env.productApps),
        layouts: context.layouts.get(slide.id) ?? null,
      }}
      tokens={tokens}
      showHeader={document.settings.showHeader}
      header={{
        name,
        slideName: slide.name,
        pageLabel: pageLabel(shown, pages.length),
        logoImageId: logoImageId(document.settings),
      }}
      images={env.images}
      renderWidget={(widget) => <LiveWidget widget={widget} env={env} />}
      primaryFormat={context.primaryFormat}
      format={target}
      page={shown}
      placements={pages[shown]}
      screen={device.screen}
      fill
    />
  );
}

/** Warnings of one format, grouped by slide, in slide order. */
export function warningsBySlide(
  document: StudioDocument,
  warnings: ReadonlyMap<string, readonly FormatWarningItem[]>,
  format: ScreenFormat,
) {
  return document.slides.flatMap((slide, index) => {
    const own = (warnings.get(slide.id) ?? []).filter(
      (warning) => warning.format === format,
    );
    return own.length > 0 ? [{ slide, index, warnings: own }] : [];
  });
}

/** One warning as the list shows it, and what choosing it reveals. */
type WarningEntry = IssueListItem & {
  slideId: string;
  widgetId: string | null;
};

/**
 * The readability warnings of a format (section 6) as the package's
 * `IssueList`, slide by slide, attention first. A widget's warning leads
 * to the widget (`onShow` selects it, then the focus moves to its button
 * on the canvas), the header's to the slide; "continues on n pages" leads
 * nowhere. While a format reads well, one quiet line says so.
 */
export function FormatWarnings({
  document,
  format,
  warnings,
  onShow,
}: {
  document: StudioDocument;
  format: ScreenFormat;
  warnings: ReadonlyMap<string, readonly FormatWarningItem[]>;
  onShow: (slideId: string, widgetId: string | null) => void;
}) {
  const t = useT("studio.formats");
  const locale = useLocale();
  const title = t("warningsTitle", { ratio: formatRatio(format) });
  const entries: WarningEntry[] = warningsBySlide(
    document,
    warnings,
    format,
  ).flatMap(({ slide, index, warnings: own }) =>
    [
      ...own.filter((warning) => warning.severity === "attention"),
      ...own.filter((warning) => warning.severity === "info"),
    ].map((warning, position) => {
      const widget = warning.widgetId
        ? slide.widgets.find((entry) => entry.id === warning.widgetId)
        : undefined;
      const text = t(`warning.${warning.code}`, {
        widget: widget ? widgetName(widget, locale) : "",
        pages: warning.pages ?? 0,
        shown: warning.rows?.shown ?? 0,
        limit: warning.rows?.limit ?? 0,
      });
      const target =
        warning.code === "continues"
          ? undefined
          : widget
            ? widgetTargetId(widget.id)
            : warning.widgetId === null
              ? slideTargetId(slide.id)
              : undefined;
      return {
        id: `${slide.id}:${warning.code}:${warning.widgetId ?? "slide"}:${position}`,
        label: t("warningItem", {
          slide: slideTitle(slide, index, locale),
          text,
        }),
        slideId: slide.id,
        widgetId: widget ? widget.id : null,
        ...(target ? { target } : {}),
      };
    }),
  );
  if (entries.length === 0)
    return <p className="m-0 text-sm text-ink-muted">{t("noWarnings")}</p>;
  return (
    <IssueList
      title={title}
      items={entries.map(({ id, label, target }) =>
        target ? { id, label, target } : { id, label },
      )}
      onReveal={(target) => {
        const entry = entries.find((item) => item.target === target);
        if (entry) onShow(entry.slideId, entry.widgetId);
      }}
    />
  );
}

/** The stage's room for a frame: its width, and a height a screen fits in. */
export function availableFor(
  measured: ScreenSize | null,
  viewport: ScreenSize | null,
): ScreenSize {
  return {
    width: measured?.width ?? FALLBACK_AVAILABLE.width,
    height: viewport
      ? Math.max(320, Math.min(viewport.height * 0.68, 820))
      : FALLBACK_AVAILABLE.height,
  };
}

/**
 * A format's read-only preview (spec "The picture", view 3): the device's
 * frame fitted to the stage, the note under it and the format's
 * readability warnings. The device choice, Customize, Make primary and the
 * page stepper are the stage head's.
 */
export function FormatPreview({
  context,
  view,
  status,
  slideId,
  warnings,
  panelId,
  onShowWarning,
  blockers = null,
}: {
  context: PreviewContext;
  view: FormatViewState;
  status: TargetStatus;
  slideId: string;
  warnings: ReadonlyMap<string, readonly FormatWarningItem[]>;
  panelId: string;
  onShowWarning: (slideId: string, widgetId: string | null) => void;
  /**
   * What keeps the format from becoming primary (`MakePrimaryBlockers`):
   * under the frame, in the panel's scroll, so the device keeps its room.
   */
  blockers?: ReactNode;
}) {
  const t = useT("studio.formats");
  const target = view.target;
  const device = deviceOf(view, target);
  const room = useRef<HTMLDivElement>(null);
  const measured = useElementSize(room);
  const viewport = useViewportSize();
  // Until the stage is measured (the server's paint): today's room.
  const available = measured ?? availableFor(null, viewport);
  const pages =
    target === "scroll" ? [[]] : draftSlidePages(context, slideId, target);
  const page = Math.min(view.page, pages.length - 1);
  const primary = formatRatio(context.primaryFormat);
  const label = useDeviceLabel();

  return (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={`${panelId}-tab-${target}`}
      data-format={target}
      // The stage's room below its head; the note and the warnings
      // follow the frame, further down (the panel scrolls, so a keyboard
      // can reach it to scroll it).
      tabIndex={0}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain outline-none focus-visible:focus-ring-inset"
    >
      <div
        ref={room}
        // The frame's room: the panel's whole height, never so small the
        // screen is lost.
        className="flex h-full min-h-64 min-w-0 shrink-0 items-center justify-center overflow-hidden"
      >
        <PreviewFrame
          device={device}
          available={available}
          scroll={target === "scroll"}
          label={label(device)}
        >
          <PreviewScreen
            context={context}
            target={target}
            device={device}
            slideId={slideId}
            page={page}
          />
        </PreviewFrame>
      </div>
      {blockers ? <div className="shrink-0">{blockers}</div> : null}
      <p className="m-0 max-w-prose shrink-0 text-sm text-ink-muted">
        {target === "scroll"
          ? t("scrollNote")
          : status.layout === "custom"
            ? t("customNote", { count: status.customSlides, primary })
            : t("autoNote", { primary })}
      </p>
      {target === "scroll" ? null : (
        <div className="shrink-0">
          <FormatWarnings
            document={context.document}
            format={target}
            warnings={warnings}
            onShow={onShowWarning}
          />
        </div>
      )}
    </div>
  );
}
