"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import type { NativeAttributes } from "#lib/native";

import { Truncate } from "./truncate";

export type DeviceKind = "tv" | "monitor" | "tablet" | "phone";
export type DeviceOrientation = "landscape" | "portrait";

export type DeviceFrameProps = NativeAttributes & {
  kind: DeviceKind;
  orientation: DeviceOrientation;
  /** "none": the screen alone, without bezel, stand or label (a phone's own preview). */
  frame?: "bezel" | "none";
  /** A short line under the device, which also names it ("TV · 1,920 × 1,080"). */
  label?: string;
  /** The screen, passed through as it is (the app's `.device-screen`). */
  children: ReactNode;
};

type Sides = readonly [
  top: number,
  right: number,
  bottom: number,
  left: number,
];

/**
 * The bezel on each side as a share of the screen's short side (top,
 * right, bottom, left): the Studio's previews before stage 5
 * (`frameLayout` in the app), so a preview fitted with those shares fits
 * this frame. A TV and a monitor keep their chin at the bottom whichever
 * way they stand; a phone turned carries its longer bezel beside the
 * screen.
 */
export const DEVICE_BEZELS: Readonly<
  Record<DeviceKind, Readonly<Record<DeviceOrientation, Sides>>>
> = {
  tv: {
    landscape: [0.022, 0.022, 0.03, 0.022],
    portrait: [0.022, 0.022, 0.03, 0.022],
  },
  monitor: {
    landscape: [0.025, 0.025, 0.06, 0.025],
    portrait: [0.025, 0.025, 0.06, 0.025],
  },
  tablet: {
    landscape: [0.06, 0.06, 0.06, 0.06],
    portrait: [0.06, 0.06, 0.06, 0.06],
  },
  phone: {
    landscape: [0.04, 0.05, 0.04, 0.05],
    portrait: [0.05, 0.04, 0.05, 0.04],
  },
};

/** The frame's outer corner as a share of the screen's short side. */
const RADII: Readonly<Record<DeviceKind, number>> = {
  tv: 0.008,
  monitor: 0.012,
  tablet: 0.07,
  phone: 0.14,
};

/**
 * The stand under a TV (a low pedestal) and a monitor (a neck on a
 * foot): each part's width and height as shares of the screen's short
 * side. `DEVICE_STAND_HEIGHT` is what it adds under the bezel.
 */
const STANDS: Partial<
  Record<
    DeviceKind,
    {
      neck: [width: number, height: number];
      foot: [width: number, height: number];
    }
  >
> = {
  tv: { neck: [0.1, 0.04], foot: [0.46, 0.022] },
  monitor: { neck: [0.12, 0.13], foot: [0.42, 0.03] },
};

/** The height a stand adds under the bezel, as a share of the screen's short side (0: none). */
export const DEVICE_STAND_HEIGHT: Readonly<Record<DeviceKind, number>> = {
  tv: standHeight("tv"),
  monitor: standHeight("monitor"),
  tablet: standHeight("tablet"),
  phone: standHeight("phone"),
};

function standHeight(kind: DeviceKind): number {
  const stand = STANDS[kind];
  return stand ? stand.neck[1] + stand.foot[1] : 0;
}

/**
 * The height the label takes under the device: its 12 px gap (`mt-3`) and
 * its one 16 px line (`leading-4`). A caller that fits a frame into a room
 * leaves this much for it.
 */
export const DEVICE_LABEL_HEIGHT = 28;

/** A length of `share` × the screen's short side (measured, see below). */
const short = (share: number) => `calc(var(--device-short, 0px) * ${share})`;

/**
 * The frame of a device around its screen, for the Studio's previews:
 * the bezel, a stand under a TV or a monitor, and an optional label, in
 * the admin's tokens, so it follows the light and dark theme (the screen
 * inside keeps the dashboard's colours). Only the frame: `children` is
 * the screen, rendered as it is, directly inside the bezel; no class,
 * style, attribute or wrapper is added to it. The screen sets its own
 * size (and its corner); the frame grows around it.
 *
 * Its proportions follow the screen: the bezel, the corner and the stand
 * are shares of the screen's short side (`DEVICE_BEZELS`,
 * `DEVICE_STAND_HEIGHT`), measured from the screen's layout box before
 * the first paint and whenever it resizes, so a TV on a 280 px card and
 * on a 1,200 px stage look the same device. Before hydration (server
 * HTML) the bezel is not drawn yet. `frame="none"` renders the screen
 * alone (a phone's own preview); native attributes then have nowhere to
 * go. A `<figure>`, named by its label (`<figcaption>`, cut to the
 * device's width with the whole text as a title).
 */
export function DeviceFrame({
  kind,
  orientation,
  frame = "bezel",
  label,
  children,
  ...native
}: DeviceFrameProps) {
  const root = useRef<HTMLElement>(null);
  const bezel = useRef<HTMLDivElement>(null);

  // The screen's short side, as a variable on the frame's root, read by
  // the bezel and the stand (never set on the screen). Its layout box:
  // offset sizes, untouched by transforms.
  useLayoutEffect(() => {
    const frame = root.current;
    const screen = bezel.current?.firstElementChild;
    if (!frame || !(screen instanceof HTMLElement)) return;
    const measure = () =>
      frame.style.setProperty(
        "--device-short",
        `${Math.min(screen.offsetWidth, screen.offsetHeight)}px`,
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(screen);
    return () => observer.disconnect();
  });

  if (frame === "none") return <>{children}</>;

  const [top, right, bottom, left] = DEVICE_BEZELS[kind][orientation];
  const stand = STANDS[kind];
  return (
    <figure
      ref={root}
      {...native}
      data-slot="device-frame"
      data-kind={kind}
      data-orientation={orientation}
      className="m-0 inline-flex max-w-full min-w-0 flex-col items-center"
    >
      <div
        ref={bezel}
        data-slot="device-bezel"
        // The screen's corner stays the screen's: the bezel clips nothing.
        className="relative flex flex-none bg-fill shadow-raised ring-1 ring-line-strong"
        style={{
          paddingTop: short(top),
          paddingRight: short(right),
          paddingBottom: short(bottom),
          paddingLeft: short(left),
          borderRadius: short(RADII[kind]),
        }}
      >
        {children}
      </div>
      {stand ? (
        <div
          data-slot="device-stand"
          aria-hidden="true"
          className="flex flex-col items-center"
        >
          <span
            className="block bg-line-strong"
            style={{
              width: short(stand.neck[0]),
              height: short(stand.neck[1]),
            }}
          />
          <span
            className="block rounded-t-small bg-line-strong"
            style={{
              width: short(stand.foot[0]),
              height: `max(2px, ${short(stand.foot[1])})`,
            }}
          />
        </div>
      ) : null}
      {label ? (
        // w-0 min-w-full: as wide as the device, never wider.
        <figcaption className="mt-3 w-0 min-w-full text-center text-xs leading-4 text-ink-muted">
          <Truncate>{label}</Truncate>
        </figcaption>
      ) : null}
    </figure>
  );
}
