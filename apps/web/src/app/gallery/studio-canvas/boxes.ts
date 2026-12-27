/**
 * Where the Studio drew its canvas and its device previews before stage 5
 * rebuilt its chrome (web UI
 * redesign, stage 5, Task 2): the boxes of the fixed-size harness
 * (`/gallery/studio-canvas`), so the dashboard surfaces' checks
 * (`e2e/visual/tv-safety.visual.spec.ts`) can leave the Studio's page while
 * its chrome was rebuilt; the rebuilt Studio computes as this harness
 * (`studio-canvas-inherit`). Pure.
 *
 * Measured with `getBoundingClientRect()` and the DevTools layer tree in
 * the pinned Chromium on the Studio of commit 75de0667 (the base of stage
 * 5, Task 2), after the checks' paused clock had settled the page: the
 * canvas's overlay group for `empty`, `values` and `widgets`, the
 * `.device-screen` of the 9:16 auto preview on "Portrait TV" and of the
 * Phone scroll view on `values`. Layout works in 1/64 px, so every number
 * is exact.
 *
 * Three things besides the box decide the picture's pixels:
 * - the ground: a screenshot of the box is cut on whole pixels, so it takes
 *   in what lies behind the box's fractional and rounded edges: `.studio`'s
 *   background behind the canvas (and the canvas's own shadow on it), the
 *   phone's frame behind the scroll view's rounded screen;
 * - the layer: the Studio of that commit painted them in the shell's content container
 *   (`main`), a scroller Chromium composites; the origin of that layer
 *   decides how gradients are dithered, and its opaque background keeps
 *   subpixel text;
 * - the frame (device boxes): the bezel's fill and inner ring, which show
 *   at the scroll view's rounded corners; drawn from these numbers, not by
 *   the Studio's frame, which stage 5 rebuilt.
 *
 * The old Signal colours are not tokens, so this file is a dashboard
 * surface (`DASHBOARD_SURFACES_WEB`).
 */
import type { PreviewDeviceId, PreviewTarget } from "@/lib/studio-formats";

export type HarnessBoxId =
  "empty" | "values" | "widgets" | "device-portrait" | "device-scroll";

/** A rectangle in px from the window's corner. */
type Rect = { left: number; top: number; width: number; height: number };

export type HarnessBox = Rect & {
  /** The window the box was measured in. */
  window: { width: number; height: number };
  /** What the measured Studio's stage showed around the box: an opaque colour. */
  ground: string;
  /** The composited scroller the measured Studio painted the box in. */
  layer: Rect;
  /**
   * The device frame behind a device screen: its box, corner radius, fill
   * and the colour of its 2 px inner ring.
   */
  frame?: Rect & { radius: number; fill: string; ring: string };
};

const WALL = { width: 1920, height: 1080 };
/** The `widgets` board's screen (the 21:9 format, values-dashboard.ts). */
const WIDE_WALL = { width: 2520, height: 1080 };

/** The shell's content container right of the 68 px menu, below the bar. */
const CONTENT: Rect = { left: 68, top: 74, width: 1852, height: 1006 };
const WIDE_CONTENT: Rect = { ...CONTENT, width: 2452 };

/** `.studio`'s background (styles/studio.css: the old Signal paper). */
const STUDIO_PAPER = "#f6f4f0";

export const HARNESS_BOXES: Record<HarnessBoxId, HarnessBox> = {
  // Below the store template's pending-connections banner.
  empty: {
    left: 254,
    top: 296.734375,
    width: 1364,
    height: 767.25,
    window: WALL,
    ground: STUDIO_PAPER,
    layer: CONTENT,
  },
  values: {
    left: 254,
    top: 232.984375,
    width: 1364,
    height: 767.25,
    window: WALL,
    ground: STUDIO_PAPER,
    layer: CONTENT,
  },
  widgets: {
    left: 354,
    top: 232.984375,
    width: 1764,
    height: 756,
    window: WIDE_WALL,
    ground: STUDIO_PAPER,
    layer: WIDE_CONTENT,
  },
  // Square corners on whole pixels: nothing around the screen shows.
  "device-portrait": {
    left: 735.3125,
    top: 267.265625,
    width: 401.359375,
    height: 713.515625,
    window: WALL,
    ground: STUDIO_PAPER,
    layer: CONTENT,
  },
  "device-scroll": {
    left: 773.8125,
    top: 274.65625,
    width: 324.359375,
    height: 701.953125,
    window: WALL,
    ground: STUDIO_PAPER,
    layer: CONTENT,
    // `.device-frame--phone` (the old admin CSS) as the measured preview
    // sized it.
    frame: {
      left: 760.84375,
      top: 258.4375,
      width: 350.3125,
      height: 734.390625,
      radius: 45.41,
      fill: "#0c0d10",
      ring: "#1f242b",
    },
  },
};

/** The device boxes: the format and device the measured preview showed them in. */
export const HARNESS_DEVICES: Record<
  Extract<HarnessBoxId, `device-${string}`>,
  { target: PreviewTarget; device: PreviewDeviceId }
> = {
  "device-portrait": { target: "9x16", device: "tv-portrait" },
  "device-scroll": { target: "scroll", device: "phone" },
};

export function isDeviceBox(
  box: HarnessBoxId,
): box is keyof typeof HARNESS_DEVICES {
  return Object.hasOwn(HARNESS_DEVICES, box);
}

function isBoxId(value: string): value is HarnessBoxId {
  return Object.hasOwn(HARNESS_BOXES, value);
}

/**
 * `?workspace=…&dashboard=…&box=…`, or null when one is missing, given
 * twice or (the box) unknown.
 */
export function parseHarnessQuery(
  query: Record<string, string | string[] | undefined>,
): { workspaceId: string; dashboardId: string; box: HarnessBoxId } | null {
  const { workspace, dashboard, box } = query;
  if (typeof workspace !== "string" || workspace === "") return null;
  if (typeof dashboard !== "string" || dashboard === "") return null;
  if (typeof box !== "string" || !isBoxId(box)) return null;
  return { workspaceId: workspace, dashboardId: dashboard, box };
}
