import type { ReactNode, Ref } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Truncate } from "./truncate";

export type BarTitleProps = NativeAttributes & {
  /** The title: one line, cut with an ellipsis (whole in its title while cut). */
  children: ReactNode;
  /** A muted line under it (a count, a total), wrapping. */
  description?: ReactNode;
  /**
   * Its heading level: 1 (default) for an editor's bar, whose title is
   * the page's heading; 2 for a panel's head; lower inside a page's
   * sections.
   */
  headingLevel?: 1 | 2 | 3 | 4;
  /**
   * The heading itself, for a focus target (with `tabIndex={-1}`: where
   * the focus goes back after a layer that took the bar's place closes).
   */
  ref?: Ref<HTMLHeadingElement>;
  /** -1 makes the heading a focus target; it draws no ring. */
  tabIndex?: -1;
  /** Layout only (its share of the bar: `min-w-0 flex-1`), never the look. */
  className?: string;
};

const LEVEL = { 1: "h1", 2: "h2", 3: "h3", 4: "h4" } as const;

/**
 * The title of a bar or a panel's head: the Studio's bar, its review
 * mode's bar, InspectorPanel. One look in one place (`text-title`,
 * semibold, ink), one line cut at the end. Native attributes reach the
 * heading; with a `description`, both sit in a column (the className goes
 * on that column).
 */
export function BarTitle({
  children,
  description,
  headingLevel = 1,
  ref,
  tabIndex,
  className,
  ...native
}: BarTitleProps) {
  const Heading = LEVEL[headingLevel];
  const described = description !== undefined && description !== null;
  const heading = (
    <Heading
      {...native}
      ref={ref}
      tabIndex={tabIndex}
      data-slot="bar-title"
      className={cn(
        "m-0 flex min-w-0 text-title font-semibold text-ink outline-none",
        described ? undefined : className,
      )}
    >
      <Truncate>{children}</Truncate>
    </Heading>
  );
  if (!described) return heading;
  return (
    <div
      data-slot="bar-title-group"
      className={cn("flex min-w-0 flex-col", className)}
    >
      {heading}
      <p
        data-slot="bar-title-description"
        className="m-0 text-xs leading-4 break-words text-ink-muted tabular-nums"
      >
        {description}
      </p>
    </div>
  );
}
