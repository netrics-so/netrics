import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon, type IconName } from "./icon";

export type PageStateKind = "error" | "no-access" | "not-found" | "success";

export type PageStateProps = {
  /**
   * error: the page failed to load (an alert); no-access: the user may
   * not see it; not-found: there is nothing at this address; success: a
   * flow on its own page is done (a polite status), with what comes next.
   */
  kind: PageStateKind;
  /**
   * What happened, in one line: the page's heading. Text; phrasing
   * content only where the heading says it in two languages, each part
   * with its `lang` (the global error page).
   */
  title: ReactNode;
  /**
   * Why, and what can be done (for no-access: who can grant it). Text;
   * a value in it that must read exactly (an address) is a `Verbatim`.
   */
  description?: ReactNode;
  /** error: "Try again"; no-access and not-found: the way back. */
  action?: ReactNode;
  /** A second, quieter way on, after `action`. */
  secondaryAction?: ReactNode;
  /**
   * A reference for support (an error digest), the bare value: small,
   * monospace, selected whole with one click, broken anywhere.
   */
  detail?: string;
  /**
   * The detail's label ("Reference"), shown before it as plain text, so
   * it is never copied with the value or broken mid-word. Phrasing
   * content, as `title`, for a label in two languages.
   */
  detailLabel?: ReactNode;
  /**
   * The title's heading level: 1 (default), as the state stands for the
   * page. Lower only where the page around it already has its <h1>.
   */
  headingLevel?: 1 | 2 | 3 | 4;
} & NativeAttributes;

const LOOK: Record<PageStateKind, { icon: IconName; tile: string }> = {
  error: { icon: "error", tile: "bg-bad-tint text-bad" },
  "no-access": { icon: "lock", tile: "bg-subtle text-ink-muted" },
  "not-found": { icon: "search", tile: "bg-subtle text-ink-muted" },
  success: { icon: "check", tile: "bg-ok-tint text-ok" },
};

/*
 * A whole page that cannot show its content (spec "Whole-page states"):
 * an error (what failed, "Try again"), no access (who can grant it, a
 * way back) or not found; or a flow on a page of its own that is done
 * (success: what was done, what happens next, the ways on). It goes in place of the page's content, fills
 * its container (a flex item, or a box of definite height) and centres
 * an icon tile, the page's one <h1>, a description, the actions and an
 * optional detail such as an error digest.
 *
 * An error's title and description are an alert (role="alert" on their
 * wrapper, not on the actions or the detail): when error.tsx swaps it in
 * after a client navigation, screen readers read what failed once. A
 * success's are a polite status (it replaces the form that did it); the
 * other kinds are quiet, as a page that loaded is. Nothing moves the
 * focus here: the caller's action (a button or link) is the next Tab
 * stop, and error.tsx moves the focus after a retry (README): the
 * title takes it (tabIndex -1, no ring: a reading position, as in
 * WizardFrame).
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
  detailLabel,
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
      <div
        data-slot="page-state-message"
        role={
          kind === "error" ? "alert" : kind === "success" ? "status" : undefined
        }
        className="flex w-full min-w-0 flex-col items-center"
      >
        <Heading
          data-slot="page-state-title"
          tabIndex={-1}
          className="m-0 w-full max-w-xl text-2xl leading-[1.25] font-semibold tracking-[-0.02em] text-balance break-words hyphens-auto text-ink outline-none"
        >
          {title}
        </Heading>
        {description ? (
          <p className="m-0 mt-2 w-full max-w-prose text-sm leading-5 break-words hyphens-auto text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
      {action || secondaryAction ? (
        <div
          data-slot="page-state-actions"
          className={cn(
            "mt-6 flex max-w-full min-w-0 flex-wrap items-center justify-center gap-2",
          )}
        >
          {action}
          {secondaryAction}
        </div>
      ) : null}
      {detail ? (
        <p
          data-slot="page-state-detail"
          className="m-0 mt-6 w-full max-w-xl text-xs leading-4 break-words text-ink-muted"
        >
          {detailLabel ? <span>{detailLabel}</span> : null}
          {detailLabel ? " " : null}
          <code
            data-slot="page-state-detail-value"
            className="font-mono break-all select-all"
          >
            {detail}
          </code>
        </p>
      ) : null}
    </div>
  );
}
