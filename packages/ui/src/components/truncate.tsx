"use client";

import { useCallback, useRef, useState, type ReactNode, type Ref } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type TruncateProps = {
  /** The full text: shown cut to one line, and whole in the title. */
  children: ReactNode;
  /**
   * The whole text for the title, when children is not plain text (a
   * table cell's formatted content). Default: children, when a string.
   */
  text?: string;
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
 * A container may let it wrap instead (`--truncate-wrap: normal`): at
 * a word, hyphenated in the page's language (`hyphens: auto`), and
 * inside a word only when that word alone is wider than the line. A
 * stacked DataTable row does, so a name is read whole on a touch
 * screen (#1160). There it also takes no width of its own
 * (`--truncate-contain: inline-size`): it fills the width it is given,
 * so a long word never widens the row.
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
  text = typeof children === "string" ? children : undefined,
  ...native
}: TruncateProps) {
  const own = useRef<HTMLElement | null>(null);
  const [cut, setCut] = useState(false);
  // Stable, and React 19 aware: a caller's ref callback may return its
  // cleanup, which then runs instead of the callback with null.
  const merged = useCallback(
    (element: HTMLDivElement & HTMLSpanElement) => {
      own.current = element;
      const cleanup = typeof ref === "function" ? ref(element) : undefined;
      if (ref && typeof ref !== "function") ref.current = element;
      return () => {
        own.current = null;
        if (typeof ref === "function") {
          if (typeof cleanup === "function") cleanup();
          else ref(null);
        } else if (ref) ref.current = null;
      };
    },
    [ref],
  );
  const measure = () => {
    const element = own.current;
    if (element) setCut(element.scrollWidth > element.clientWidth);
  };
  return (
    <Element
      {...native}
      ref={merged}
      data-slot="truncate"
      title={withTitle && cut ? text : undefined}
      onPointerEnter={withTitle ? measure : undefined}
      onFocus={withTitle ? measure : undefined}
      className={cn(
        "block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]",
        className,
      )}
    >
      {children}
    </Element>
  );
}
