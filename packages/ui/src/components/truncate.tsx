"use client";

import { useRef, useState, type Ref } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type TruncateProps = {
  /** The full text: shown cut to one line, and whole in the title. */
  children: string;
  as?: "span" | "div";
  className?: string;
  ref?: Ref<HTMLElement>;
  /**
   * Whether a cut text shows its whole text as the native title (default
   * true). Off where a Tooltip already shows it (a minimized menu, the
   * workspace switcher): one tooltip at a time.
   */
  withTitle?: boolean;
} & NativeAttributes;

/**
 * Text on one line, cut with an ellipsis where its box ends. While it is
 * cut, the whole text is its title, so it can still be read (Review Focus
 * 1: long text); text that fits has no title. Whether it is cut is
 * measured when the pointer enters it or it gets the focus (the title
 * shows only then), not on every resize; nothing is measured on the
 * server. min-w-0, so it shrinks inside a flex row or a grid cell instead
 * of widening it. The text stays whole in the DOM for assistive
 * technology.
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
  withTitle = true,
  ...native
}: TruncateProps) {
  const own = useRef<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const element = own.current;
    if (element) setCut(element.scrollWidth > element.clientWidth);
  };
  return (
    <Element
      {...native}
      ref={(element: HTMLDivElement & HTMLSpanElement) => {
        own.current = element;
        if (typeof ref === "function") return ref(element);
        if (ref) ref.current = element;
      }}
      data-slot="truncate"
      title={withTitle && cut ? children : undefined}
      onPointerEnter={withTitle ? measure : undefined}
      onFocus={withTitle ? measure : undefined}
      className={cn("block min-w-0 truncate", className)}
    >
      {children}
    </Element>
  );
}
