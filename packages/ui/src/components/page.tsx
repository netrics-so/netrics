import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

/*
 * The page frame (spec "Page frame", mockup ".page"): Page holds one admin
 * page, PageHeader (page-header.tsx) opens it, Section (section.tsx) groups
 * what follows.
 *
 * Padding lives in one place: the element that scrolls the page (the
 * shell's <main>) puts on PAGE_SCROLL_CONTAINER, which pads it 28 px top
 * and bottom and 32 px at the sides, 20/16 px on phones (mockup ".main"),
 * through the variables --page-pad-x and --page-pad-y. Page adds none: it
 * only caps the width, and the pinned bar of PageHeader reads the
 * variables to reach the container's edges. Pages not yet in a Page look
 * as they did, and a Page in a container without the variables simply has
 * no bleed.
 */

/**
 * The classes of the element that scrolls a Page (the shell's <main>; a
 * stand-in in the gallery): the page padding, and scroll padding under the
 * pinned bar (56 px and a little air), so a focused element or an anchor
 * target is never scrolled in beneath it. Only while a PageHeader is in it.
 */
export const PAGE_SCROLL_CONTAINER = cn(
  "[--page-pad-x:2rem] [--page-pad-y:1.75rem]",
  "max-phone:[--page-pad-x:1rem] max-phone:[--page-pad-y:1.25rem]",
  "px-(--page-pad-x) py-(--page-pad-y)",
  "has-[[data-slot=page-bar]]:scroll-pt-16",
  // A WizardFrame's pinned footer (64 px and a little air) at the bottom.
  "has-[[data-slot=wizard-footer]]:scroll-pb-20",
);

export type PageWidth = "default" | "full";

export type PageProps = {
  children: ReactNode;
  /** default: at most 1180 px wide, left-aligned (mockup); full: no cap. */
  width?: PageWidth;
  /**
   * As tall as its scroll container, the last child taking the height
   * left (an editor's panes, which scroll themselves). The last child
   * sets its own least height: on a short screen the page then scrolls,
   * and PageHeader's bar pins as on any page.
   */
  fill?: boolean;
} & NativeAttributes;

/**
 * One page: a column of its header and sections, 24 px apart, rising into
 * place as it opens (the motion tokens, so not with reduced motion).
 * PageHeader goes first and directly inside, so its pinned bar can stay
 * at the top for the whole page.
 */
export function Page({
  children,
  width = "default",
  fill = false,
  ...native
}: PageProps) {
  return (
    <div
      {...native}
      data-slot="page"
      data-width={width}
      data-fill={fill || undefined}
      className={cn(
        "flex min-w-0 flex-col gap-6 animate-rise-in",
        fill && "h-full [&>:last-child]:flex-1",
        width === "default" ? "[--page-max:1180px]" : "[--page-max:none]",
        // Every child is capped, except the pinned bar's anchor, which
        // spans the container and takes no room (no gap after it), and a
        // child only for assistive technology (`sr-only`, a live region):
        // stretched, its absolute box would reach past the window.
        "[&>:not([data-slot=page-bar-anchor]):not(.sr-only)]:w-full [&>:not([data-slot=page-bar-anchor]):not(.sr-only)]:max-w-(--page-max)",
        "[&>[data-slot=page-bar-anchor]]:-mb-6",
      )}
    >
      {children}
    </div>
  );
}
