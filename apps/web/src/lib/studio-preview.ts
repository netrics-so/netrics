import type { ScreenFormat, ThemeTokens } from "@netrics/domain";
import type { DeviceOrientation } from "@netrics/ui/components/device-frame";

import { slidePages, type SlideLayouts } from "./screen-view";
import type { StudioDocument } from "./studio-document";
import type { PreviewDevice } from "./studio-formats";
import type { StudioEnv } from "./studio-widgets";

// What the Studio's device previews compute from the draft (the stage's
// previews and review mode's): pure, no React.

/** A device turned as its screen stands. */
export function orientationOf(device: PreviewDevice): DeviceOrientation {
  return device.screen.width >= device.screen.height ? "landscape" : "portrait";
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
