"use client";

import type { ReactNode } from "react";

import { ScrollView } from "@/components/scroll/scroll-view";
import { LiveScrollWidget } from "@/components/scroll/scroll-widgets";
import { LiveWidget, SlideCanvas } from "@/components/studio/slide-canvas";
import { useT } from "@/lib/i18n/client";
import { pageLabel, type ScreenSize } from "@/lib/screen-view";
import {
  frameLayout,
  type PreviewDevice,
  type PreviewTarget,
} from "@/lib/studio-formats";
import { draftSlidePages, type PreviewContext } from "@/lib/studio-preview";
import { logoImageId, scopedSlide } from "@/lib/studio-widgets";

// A device's screen and the draft on it, drawn by the stage's previews
// (stage/format-preview.tsx) and by review mode. The screen
// (`.device-screen` > `.device-viewport`, call 28) is the dashboard
// surface and keeps its markup, classes and inline sizes.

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
