import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon, type IconName } from "./icon";

export type PageStateKind = "error" | "no-access" | "not-found";

export type PageStateProps = {
  /**
   * error: the page failed to load (an alert); no-access: the user may
   * not see it; not-found: there is nothing at this address.
   */
  kind: PageStateKind;
  /** What happened, in one line: the page's heading. */
  title: string;
  /** Why, and what can be done (for no-access: who can grant it). */
  description?: string;
  /** error: "Try again"; no-access and not-found: the way back. */
  action?: ReactNode;
  /** A second, quieter way on, after `action`. */
  secondaryAction?: ReactNode;
  /** A reference for support (an error digest): small, monospace, selectable. */
  detail?: string;
  /**
   * The title's heading level: 1 (default), as the state stands for the
   * page. Lower only where the page around it already has its <h1>.
   */
  headingLevel?: 1 | 2 | 3 | 4;
} & NativeAttributes;

const LOOK: Record<PageStateKind, { icon: IconName; tile: string }> = {
  error: { icon: "error", tile: "bg-bad-tint text-bad" },
  "no-access": { icon: "shield", tile: "bg-subtle text-ink-muted" },
  "not-found": { icon: "search", tile: "bg-subtle text-ink-muted" },
};

/** Buttons (and button-styled links) 44 px high for a finger on phones. */
const TOUCH = "max-phone:[&_[data-slot=button]]:min-h-11";

/*
 * A whole page that cannot show its content (spec "Whole-page states"):
 * an error (what failed, "Try again"), no access (who can grant it, a
 * way back) or not found. It goes in place of the page's content, fills
 * its container (a flex item, or a box of definite height) and centres
 * an icon tile, the page's one <h1>, a description, the actions and an
 * optional detail such as an error digest.
 *
 * An error is an alert (role="alert"): when error.tsx swaps it in after
 * a client navigation, screen readers read it out once; the other kinds
 * are quiet, as a page that loaded is. Nothing moves the focus: the
 * caller's action (a button or link) is the next Tab stop.
 *
 * Loading is not a kind: a loading page shows its own skeleton.
 */
export function PageState({
  kind,
  title,
  description,
  action,
  secondaryAction,
  detail,
  headingLevel = 1,
  ...native
}: PageStateProps) {
  const Heading = `h${headingLevel}` as const;
  const look = LOOK[kind];
  return (
    <div
      {...native}
      data-slot="page-state"
      data-kind={kind}
      role={kind === "error" ? "alert" : undefined}
      className="flex min-h-full w-full min-w-0 flex-1 flex-col items-center justify-center px-4 py-12 text-center"
    >
      <span
        data-slot="page-state-icon"
        className={cn(
          "mb-5 grid size-12 shrink-0 place-items-center rounded-control ring-1 ring-line-soft ring-inset",
          look.tile,
        )}
      >
        <Icon name={look.icon} size={20} />
      </span>
      <Heading className="m-0 w-full max-w-xl text-2xl leading-[1.25] font-semibold tracking-[-0.02em] text-balance break-words hyphens-auto text-ink">
        {title}
      </Heading>
      {description ? (
        <p className="m-0 mt-2 w-full max-w-prose text-sm leading-5 break-words hyphens-auto text-ink-muted">
          {description}
        </p>
      ) : null}
      {action || secondaryAction ? (
        <div
          data-slot="page-state-actions"
          className={cn(
            "mt-6 flex max-w-full min-w-0 flex-wrap items-center justify-center gap-2",
            TOUCH,
          )}
        >
          {action}
          {secondaryAction}
        </div>
      ) : null}
      {detail ? (
        <p
          data-slot="page-state-detail"
          className="m-0 mt-6 max-w-full font-mono text-xs leading-4 break-all text-ink-muted select-all"
        >
          {detail}
        </p>
      ) : null}
    </div>
  );
}
