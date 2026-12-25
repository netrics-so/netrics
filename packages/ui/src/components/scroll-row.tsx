"use client";

import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { SCROLL_EDGES, useScrollEdges } from "#lib/scroll-edges";

/*
 * A row of controls that stays one line: what does not fit scrolls
 * sideways, with the Tabs' fade on each edge that hides more, and a
 * control that gets the keyboard focus is scrolled whole into view, clear
 * of the fade (lib/scroll-edges.ts, which Tabs uses too). For a
 * Toolbar's filters that must not wrap (the dashboard filter bar, stage
 * 5, Task 18). The focus ring stays inside: the row keeps 4 px around its
 * items and pulls itself back by as much.
 *
 * Its children are the items (Buttons, Popover triggers); native
 * attributes reach the row.
 */
export type ScrollRowProps = {
  children: ReactNode;
  /** Layout only (margins, width), never the look. */
  className?: string;
} & NativeAttributes;

export function ScrollRow({ children, className, ...native }: ScrollRowProps) {
  const ref = useScrollEdges<HTMLDivElement>();
  return (
    <div
      {...native}
      ref={ref}
      data-slot="scroll-row"
      className={cn(
        "-m-1 flex min-w-0 items-center gap-2 p-1",
        ...SCROLL_EDGES,
        className,
      )}
    >
      {children}
    </div>
  );
}
