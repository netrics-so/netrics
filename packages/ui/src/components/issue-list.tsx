"use client";

import { useId, type MouseEvent } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

export type IssueListItem = {
  /** Unique within the list. */
  id: string;
  /** What is open, worded as what to do ("Enter a name."). */
  label: string;
  /**
   * The id of the control it is about: the item is then a link that
   * moves the focus to that control (click or Enter).
   */
  target?: string;
};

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

/** What can take the focus by itself (a control, a link, a tab stop). */
const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

/**
 * Where the focus goes for a target: the target, or, when it is a group
 * that cannot take the focus itself (a RadioGroup's radiogroup), its first
 * control in the tab order: the chosen radio, else the first one (the
 * group's roving tab stop).
 */
function focusableIn(element: HTMLElement): HTMLElement {
  if (element.matches(FOCUSABLE)) return element;
  return (
    [...element.querySelectorAll<HTMLElement>(FOCUSABLE)].find(
      (candidate) =>
        candidate.tabIndex >= 0 &&
        !candidate.closest('[aria-hidden="true"]') &&
        !(candidate as HTMLButtonElement).disabled,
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
 * open item. An item with a `target` is a link to its field: a click or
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
              {item.target ? (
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
