"use client";

import { useId, type MouseEvent } from "react";

import { cn } from "#lib/cn";
import { FOCUSABLE, focusables } from "#lib/focusable";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";
import { Icon } from "./icon";

export type IssueListItem = {
  /** Unique within the list. */
  id: string;
  /** What is open, worded as what to do ("Enter a name."). */
  label: string;
} & (
  | {
      /**
       * The id of the control it is about: the item is then a link that
       * moves the focus to that control (click or Enter).
       */
      target?: string;
      action?: never;
    }
  | {
      /**
       * One thing the person can do about it right here (Task 20: "Discard
       * this text" for a text no field on this screen can reach): a small
       * secondary button under the label. `name` is its accessible name
       * when several items carry the same action; it contains `label`
       * ("Discard this text: Column of “Sales”"). An item has a target or
       * an action, never both (the type says so, Task 22): an action
       * stands where the link would be.
       */
      action: { label: string; name?: string; onClick: () => void };
      target?: never;
    }
);

export type IssueListProps = {
  /** Names the list ("Before you continue"). */
  title: string;
  items: IssueListItem[];
  /**
   * Called with an item's `target` before the focus moves there: open
   * what hides the field (a collapsed part, another tab of the form).
   * When the field shows only later (a render, a transition), the focus
   * follows as soon as it can take it, for up to `REVEAL_FRAMES` frames.
   */
  onReveal?: (target: string) => void;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/**
 * Where the focus goes for a target: the target, or, when it is a group
 * that cannot take the focus itself (a RadioGroup's radiogroup), its first
 * control in the tab order: the chosen radio, else the first one (the
 * group's roving tab stop). What can take the focus is the package's one
 * list (#lib/focusable).
 */
function focusableIn(element: HTMLElement): HTMLElement {
  // A target made to take the focus (`tabIndex={-1}`, a section) or a
  // disclosure's summary takes it itself.
  if (element.matches(`${FOCUSABLE}, summary, [tabindex]`)) return element;
  return (
    focusables(element).find(
      (candidate) => !candidate.closest('[aria-hidden="true"]'),
    ) ?? element
  );
}

/**
 * Focuses the control an item points at, in view; false when it is gone
 * or cannot take the focus (hidden).
 */
function focusTarget(id: string): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  const element = focusableIn(target);
  element.focus({ preventScroll: true });
  // No smooth scroll: it would move under prefers-reduced-motion too.
  element.scrollIntoView?.({ block: "center" });
  return document.activeElement === element;
}

/**
 * How long a revealed field may take to show before the focus gives up:
 * frames (about half a second at 60 Hz). Bounded, so an item whose field
 * never shows leaves no loop behind.
 */
export const REVEAL_FRAMES = 30;

/** Focuses `target` now, or on a later frame once it can take the focus. */
function focusWhenShown(target: string, frames = REVEAL_FRAMES) {
  if (focusTarget(target) || frames <= 0) return;
  requestAnimationFrame(() => focusWhenShown(target, frames - 1));
}

/**
 * What still keeps a form or a wizard step from being complete (plan
 * Task 22): a quiet box under the form, its title, then one line per
 * open item. An item with an `action` says it and offers that button
 * under its words (no link). An item with a `target` is a link to its field: a click or
 * Enter calls `onReveal` and moves the focus there, and never changes
 * the URL or the history (also when the field cannot take the focus).
 * The link's `href` is the field's fragment, so it works without script;
 * a click with a modifier (new tab or window, download) is the
 * browser's. Nothing is rendered while no item is open, so the list
 * disappears as the last item is fixed.
 *
 * Named group (its title), a list inside; the links are at least 44 px
 * high on phones.
 */
export function IssueList({
  title,
  items,
  onReveal,
  className,
  ...native
}: IssueListProps) {
  const titleId = useId();
  if (items.length === 0) return null;
  const follow = (target: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    // Never a fragment navigation: the page's URL and history stay.
    event.preventDefault();
    onReveal?.(target);
    focusWhenShown(target);
  };
  return (
    <div
      {...native}
      role="group"
      aria-labelledby={titleId}
      data-slot="issue-list"
      className={cn(
        "flex min-w-0 gap-3 rounded-card bg-subtle px-3.5 py-3 text-[13px] leading-5 text-ink",
        className,
      )}
    >
      <Icon
        name="warning"
        size={18}
        className="mt-px shrink-0 text-ink-muted"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p id={titleId} className="m-0 font-semibold break-words">
          {title}
        </p>
        <ul className="m-0 flex list-disc flex-col ps-5">
          {items.map((item) => (
            <li
              key={item.id}
              data-slot="issue-list-item"
              className="break-words"
            >
              {item.action ? (
                <span className="flex min-w-0 flex-col items-start gap-1.5">
                  <span>{item.label}</span>
                  <Button
                    size="small"
                    variant="secondary"
                    {...(item.action.name
                      ? { "aria-label": item.action.name }
                      : {})}
                    onClick={item.action.onClick}
                  >
                    {item.action.label}
                  </Button>
                </span>
              ) : item.target ? (
                <a
                  href={`#${item.target}`}
                  onClick={follow(item.target)}
                  className={cn(
                    "rounded-small text-ink underline decoration-line-strong underline-offset-2",
                    "hover:decoration-ink focus-visible:focus-ring outline-none",
                    "max-phone:inline-flex max-phone:min-h-11 max-phone:items-center",
                  )}
                >
                  {item.label}
                </a>
              ) : (
                item.label
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
