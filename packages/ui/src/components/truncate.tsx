import type { Ref } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type TruncateProps = {
  /** The full text: shown cut to one line, and whole in the title. */
  children: string;
  as?: "span" | "div";
  className?: string;
  ref?: Ref<HTMLElement>;
} & NativeAttributes;

/**
 * Text on one line, cut with an ellipsis where its box ends, with the
 * whole text in its title, so a cut name or label can still be read
 * (Review Focus 1: long text). min-w-0, so it shrinks inside a flex row
 * or a grid cell instead of widening it. The text stays whole in the DOM
 * for assistive technology.
 *
 * Its min-content width is still the whole line: an ancestor sized to
 * its content (a grid track of `1fr`, a shrink-to-fit box) grows with
 * it. Give the box it fills a width of its own (`w-0 flex-1` in a flex
 * row, `minmax(0,1fr)` in a grid).
 */
export function Truncate({
  children,
  as: Element = "span",
  className,
  ref,
  ...native
}: TruncateProps) {
  return (
    <Element
      {...native}
      ref={ref as Ref<HTMLDivElement & HTMLSpanElement>}
      data-slot="truncate"
      title={children}
      className={cn("block min-w-0 truncate", className)}
    >
      {children}
    </Element>
  );
}
