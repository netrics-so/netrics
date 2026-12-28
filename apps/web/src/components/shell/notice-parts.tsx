"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type PointerEvent,
  type RefObject,
} from "react";

import { Icon } from "@netrics/ui/components/icon";
import { SpinnerMark } from "@netrics/ui/components/spinner";
import { cn } from "@netrics/ui/lib/cn";
import { ANNOUNCER } from "@netrics/ui/lib/inert-outside";

import { useT } from "@/lib/i18n/client";
import type { Notice, NoticeKind, QueueEntry } from "@/lib/notify/notice-queue";
import { useNoticeView } from "@/lib/notify/notify-provider";

/*
 * What the search pill and the bottom bar share: the status mark, the
 * action button, what to show while a notice leaves, and the announcer
 * that reads notices out (one, whichever view shows them).
 */

/**
 * The status at the start of a notice: a spinner, a disc with a glyph
 * (success, error), or the info glyph (info).
 */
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
  if (kind === "info") {
    // A fact, not a result: the info glyph on the ink, no coloured disc.
    return (
      <span
        aria-hidden="true"
        data-testid="notice-mark-info"
        className="grid size-5.5 shrink-0 place-items-center text-on-ink motion-safe:animate-pop-in"
      >
        <Icon name="info" size={20} strokeWidth={2.2} />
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
 * Runs a notice's action once: only while the notice is showing (not the
 * one that is leaving and still visible for its transition) and only once
 * per notice, however often it is pressed. The notice closes afterwards
 * even when the action throws; the error is not caught here, so React
 * reports it.
 */
export function useNoticeAction(): (
  entry: QueueEntry,
  showing: boolean,
  close: () => void,
) => void {
  const ran = useRef<number | null>(null);
  return (entry, showing, close) => {
    const action = entry.notice.action;
    if (!showing || !action || ran.current === entry.id) return;
    ran.current = entry.id;
    try {
      action.onAction();
    } finally {
      close();
    }
  };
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
 * The notices read out already, by any announcer of the page (the
 * shell's, or the one outside it): each notice object once.
 */
const announced = new WeakSet<Notice>();

/**
 * Reads notices out (spec: a polite live region; errors assertive), once
 * for both views: the pill and the bottom bar show the same notice at
 * different widths. Two regions that are always in the page, so the
 * screen reader hears each change.
 */
export function NoticeAnnouncer({
  silent = false,
}: {
  /**
   * The regions are in the page but say nothing yet: where they are
   * inserted with the first notice (OutsideShellNotices), a region that
   * arrives holding its text is not read out by many screen readers.
   */
  silent?: boolean;
} = {}) {
  const view = useNoticeView();
  const current = silent ? null : view.current;
  const notice = current?.notice;
  const error = notice?.kind === "error";
  // Said once: a notice already read out (a sticky one coming back after
  // a result, or handed from the shell's announcer to the one outside it)
  // stays in the bar but is not read again. An update in place is a new
  // notice and is heard.
  const [decided, setDecided] = useState<{
    notice: Notice | undefined;
    say: boolean;
  }>({ notice: undefined, say: false });
  if (decided.notice !== notice)
    setDecided({ notice, say: notice !== undefined && !announced.has(notice) });
  const say = decided.notice === notice && decided.say;
  useEffect(() => {
    if (notice && say) announced.add(notice);
  }, [notice, say]);
  // Each notice is new content (keyed by its entry), so the same text
  // twice in a row is still heard; an update in place changes the text.
  const said =
    current && say ? (
      <span key={current.id}>
        {[current.notice.title, current.notice.detail]
          .filter(Boolean)
          .join(" ")}
      </span>
    ) : null;
  return (
    <>
      <div
        data-testid="notice-announcer-polite"
        role="status"
        // Explicit, so an open layer leaves it heard: Base UI's
        // aria-hidden keeps [aria-live] regions, the package's inert its
        // announcers.
        aria-live="polite"
        {...{ [ANNOUNCER]: "" }}
        className="sr-only"
      >
        {error ? null : said}
      </div>
      <div
        data-testid="notice-announcer-assertive"
        role="alert"
        aria-live="assertive"
        {...{ [ANNOUNCER]: "" }}
        className="sr-only"
      >
        {error ? said : null}
      </div>
    </>
  );
}

/** Moves the focus to the search pill's magnifier (the notice it was on left). */
export function focusSearch(opener: RefObject<HTMLElement | null>) {
  opener.current?.focus({ preventScroll: true });
}

/** A notice's own controls (dismiss, action): focus on them holds it. */
const CONTROL = '[data-slot="notice-control"]';

/**
 * Hover and focus hold a view's timer (spec: hover pauses it), only while
 * the view shows a notice. Hover counts from a pointer that moves over
 * the notice: a pointermove that did not move (the browser's for a
 * pointer that was already resting there when the notice arrived, a
 * script's) does not hold it, so a notice never waits for a pointer that
 * nobody is moving. Focus counts on the notice's own controls (dismiss,
 * action), not on the magnifier, which stays when the notice goes. When
 * another notice takes the place of the one shown, hover lets go and
 * focus holds again if it is still on a control of this view.
 */
export function useNoticeHolds(
  name: string,
  active: () => boolean,
  /** The id of the notice the view shows, null at rest. */
  shown: number | null,
) {
  const { hold } = useNoticeView();
  const showing = shown !== null;
  // The view's element, as its own focus events give it.
  const view = useRef<HTMLElement | null>(null);
  // Another notice (or none): the holds start over, the focus where it is.
  useEffect(() => {
    hold(`${name}-hover`, false);
    const focused = document.activeElement;
    hold(
      `${name}-focus`,
      showing &&
        focused !== null &&
        view.current?.contains(focused) === true &&
        focused.closest(CONTROL) !== null &&
        active(),
    );
  }, [shown, showing, hold, name, active]);
  return {
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.movementX === 0 && event.movementY === 0) return;
      if (showing && active()) hold(`${name}-hover`, true);
    },
    onPointerLeave() {
      hold(`${name}-hover`, false);
    },
    onFocus(event: FocusEvent<HTMLElement>) {
      view.current = event.currentTarget;
      const control = (event.target as Element).closest(CONTROL);
      hold(`${name}-focus`, showing && control !== null && active());
    },
    onBlur(event: FocusEvent<HTMLElement>) {
      const next = event.relatedTarget as Element | null;
      if (!next?.closest(CONTROL)) {
        hold(`${name}-focus`, false);
      }
    },
  };
}
