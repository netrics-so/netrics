import type { ReactNode, Ref } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

const LEVELS = {
  // A form's or a wizard step's own heading under the page's <h1>.
  2: "text-lg leading-7",
  // A part of that form (a step's "Connection values").
  3: "text-[15px] leading-6",
} as const;

export type HeadingProps = {
  /** 2: a step's or form's name under the page title; 3: a part of it. */
  level?: 2 | 3;
  children: ReactNode;
  /**
   * -1 makes it a focus target for script (a wizard moves the focus to
   * the step's name when the step changes): no ring, as it is not a
   * control.
   */
  tabIndex?: -1;
  ref?: Ref<HTMLHeadingElement>;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/**
 * The heading of a form or a wizard step (plan Task 22): semibold ink in
 * the type scale's step size (level 2) or a part's size (level 3),
 * breaking long words. Section's small uppercase heading is for groups
 * of a page; this one names what is filled in below it.
 */
export function Heading({
  level = 2,
  children,
  tabIndex,
  ref,
  className,
  ...native
}: HeadingProps) {
  const Tag = level === 2 ? "h2" : "h3";
  return (
    <Tag
      {...native}
      ref={ref}
      tabIndex={tabIndex}
      data-slot="heading"
      className={cn(
        "m-0 font-semibold break-words hyphens-auto text-ink",
        LEVELS[level],
        // A focus target for script only.
        tabIndex === -1 && "outline-none",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
