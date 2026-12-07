"use client";

import { useState, type ComponentProps, type FocusEvent } from "react";

import { Icon } from "@netrics/ui/components/icon";
import { SpinnerMark } from "@netrics/ui/components/spinner";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";
import type { NoticeKind, QueueEntry } from "@/lib/notify/notice-queue";
import { useNoticeView } from "@/lib/notify/notify-provider";

/*
 * What the search pill and the bottom bar share: the status mark, the
 * action button, what to show while a notice leaves, and the announcer
 * that reads notices out (one, whichever view shows them).
 */

/** The status at the start of a notice: a spinner, or a disc with a glyph. */
export function NoticeMark({ kind }: { kind: NoticeKind }) {
  const t = useT("shell.notice");
  if (kind === "progress") {
    return (
      <span className="grid size-5.5 shrink-0 place-items-center">
        <SpinnerMark className="size-4.5" />
        <span className="sr-only">{t("progress")}</span>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-5.5 shrink-0 place-items-center rounded-full text-on-ink motion-safe:animate-pop-in",
        kind === "error" ? "bg-bad-on-ink" : "bg-ok-on-ink",
      )}
    >
      <Icon
        name={kind === "error" ? "close" : "check"}
        size={14}
        strokeWidth={2.6}
      />
    </span>
  );
}

/** The notice's one action (Undo, Retry, Open): a soft pill on the ink. */
export const NOTICE_ACTION =
  "relative h-7.5 shrink-0 cursor-pointer rounded-full bg-on-ink/16 px-3 text-[13px] font-semibold text-on-ink " +
  "transition-colors duration-fast ease-standard hover:bg-on-ink/28 outline-none focus-visible:focus-ring";

export function NoticeAction({
  className,
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-testid="notice-action"
      data-slot="notice-control"
      className={cn(NOTICE_ACTION, className)}
      {...props}
    />
  );
}

/**
 * The notice a view draws: the showing one, or the one that just left
 * (its content stays while the view transforms back). `swapped` is true
 * when the showing notice was updated in place (progress to success), so
 * its content can arrive as a small move of its own.
 */
export function useNoticeDisplay(): {
  entry: QueueEntry | null;
  showing: boolean;
  swapped: boolean;
} {
  const { current } = useNoticeView();
  const [last, setLast] = useState<QueueEntry | null>(current);
  const [seen, setSeen] = useState<QueueEntry | null>(current);
  const [swapped, setSwapped] = useState(false);
  if (current !== seen) {
    setSeen(current);
    setSwapped(Boolean(current && seen && current.id === seen.id));
    if (current) setLast(current);
  }
  return { entry: current ?? last, showing: current !== null, swapped };
}

/**
 * Reads notices out (spec: a polite live region; errors assertive), once
 * for both views: the pill and the bottom bar show the same notice at
 * different widths. Two regions that are always in the page, so the
 * screen reader hears each change.
 */
export function NoticeAnnouncer() {
  const { current } = useNoticeView();
  const notice = current?.notice;
  const text = notice
    ? [notice.title, notice.detail].filter(Boolean).join(" ")
    : "";
  const error = notice?.kind === "error";
  return (
    <>
      <div
        data-testid="notice-announcer-polite"
        role="status"
        className="sr-only"
      >
        {error ? "" : text}
      </div>
      <div
        data-testid="notice-announcer-assertive"
        role="alert"
        className="sr-only"
      >
        {error ? text : ""}
      </div>
    </>
  );
}

/** Moves the focus to the search pill's magnifier (the notice it was on left). */
export function focusSearch() {
  document
    .querySelector<HTMLElement>('[data-testid="search-open"]')
    ?.focus({ preventScroll: true });
}

/**
 * Hover and focus hold a view's timer (spec: hover pauses it). Focus
 * counts on the notice's own controls (dismiss, action), not on the
 * magnifier, which stays when the notice goes. When the notice leaves
 * with the focus on one of its controls, the focus moves to search.
 */
export function useNoticeHolds(name: string, active: () => boolean) {
  const { hold } = useNoticeView();
  return {
    onPointerEnter() {
      if (active()) hold(`${name}-hover`, true);
    },
    onPointerLeave() {
      hold(`${name}-hover`, false);
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      const control = (event.target as Element).closest(
        '[data-slot="notice-control"]',
      );
      hold(`${name}-focus`, control !== null && active());
    },
    onBlur(event: FocusEvent<HTMLElement>) {
      const next = event.relatedTarget as Element | null;
      if (!next?.closest('[data-slot="notice-control"]')) {
        hold(`${name}-focus`, false);
      }
    },
  };
}
