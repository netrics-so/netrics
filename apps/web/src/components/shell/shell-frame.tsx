import type { ReactElement, ReactNode, Ref } from "react";

import type { NativeAttributes } from "@netrics/ui/lib/native";
import { cn } from "@netrics/ui/lib/cn";

/*
 * The two parts of the shell's frame that the site frame (SiteFrame,
 * components/site/site-frame.tsx) shares with the workspace shell (spec
 * "The site frame"): the top bar's frame and the content container. One
 * copy of their class lists, so the two frames cannot drift apart. No
 * hooks: the server-rendered site frame uses them as well.
 */

export type ShellBarProps = { children: ReactNode } & NativeAttributes;

/**
 * The top bar's frame: a grid over the whole width whose first column is
 * as wide as the menu (`--menu-width`, set by the frame around it), then
 * an auto column, the rest, and an auto column at the end. Phones: three
 * columns (start, the rest, end) with room for a second row.
 */
export function ShellBar({ children, ...native }: ShellBarProps): ReactElement {
  return (
    <header
      {...native}
      className={cn(
        "grid grid-cols-[var(--menu-width)_auto_minmax(0,1fr)_auto] items-center pt-4 pr-5 pb-3",
        "transition-[grid-template-columns] duration-slow ease-standard",
        "max-phone:grid-cols-[auto_minmax(0,1fr)_auto] max-phone:gap-y-2.5 max-phone:p-3",
      )}
    >
      {children}
    </header>
  );
}

export type ShellContentProps = {
  children: ReactNode;
  /**
   * The rounded top corners: `start` beside the shell's menu (the top
   * left; both on phones, where the menu is a drawer), `both` without a
   * menu (the site frame).
   */
  corners?: "start" | "both";
  /** The scrolling element, for the shell's scroll restoration. */
  ref?: Ref<HTMLElement>;
  /** Layout only: the page padding (PAGE_SCROLL_CONTAINER) or none. */
  className?: string | false;
} & NativeAttributes;

/**
 * The content container (data-testid="content", the skip link's #main):
 * the surface under the top bar, the only part of the frame that scrolls.
 */
export function ShellContent({
  children,
  corners = "start",
  ref,
  className,
  ...native
}: ShellContentProps): ReactElement {
  return (
    <main
      id="main"
      {...native}
      ref={ref}
      data-testid="content"
      className={cn(
        corners === "start"
          ? "min-w-0 overflow-auto overscroll-contain rounded-tl-frame bg-surface outline-none max-phone:rounded-t-frame"
          : "min-w-0 overflow-auto overscroll-contain rounded-t-frame bg-surface outline-none",
        className,
      )}
    >
      {children}
    </main>
  );
}
