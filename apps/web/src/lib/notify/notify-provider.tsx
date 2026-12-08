"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  dismiss as dismissEntry,
  EMPTY_QUEUE,
  NOTICE_MS,
  push,
  update as updateEntry,
  type Notice,
  type QueueEntry,
  type QueueState,
} from "./notice-queue";

/*
 * The app's one notification API (spec "Search and notifications"): client
 * components call `useNotify()(notice)` and get a handle to update or
 * dismiss it. The provider keeps the queue (notice-queue.ts) and its
 * timing; the views (the search pill, the bottom bar, the announcer in
 * components/shell) read `useNoticeView()`.
 *
 * Timing: a success or error shows for NOTICE_MS, a progress notice until
 * it is updated or dismissed; an update restarts the time. While the
 * pointer is on the notice or the focus is in it, the time stands still;
 * once both left it, at least RESUME_MS remain. Between two queued
 * notices the pill rests (shows search) for --dur-slow, the time its
 * transformation back takes, so each message arrives as its own move; with
 * reduced motion that token is 0 and the next one follows at once.
 */

/**
 * A shown notice, to change or take back. A progress notice never times
 * out: whoever shows one settles it (an update to success or error, or
 * dismiss) in a `finally`, so a failure or an exception on the way can
 * never leave it spinning:
 *
 *   const notice = notify({ kind: "progress", title: syncing });
 *   let outcome: Notice = { kind: "error", title: failed };
 *   try {
 *     await work();
 *     outcome = { kind: "success", title: done };
 *   } finally {
 *     notice.update(outcome);
 *   }
 */
export interface NoticeHandle {
  update(notice: Notice): void;
  dismiss(): void;
}

/** What the views read and do. */
export interface NoticeView {
  /** The notice showing; null at rest (also during the pause between two). */
  current: QueueEntry | null;
  dismiss(id: number): void;
  /** Holds the timer while `on` for one reason (hover, focus) per view. */
  hold(reason: string, on: boolean): void;
}

/** Time left after a hover or focus let go, at least. */
export const RESUME_MS = 2000;

const NOOP_HANDLE: NoticeHandle = { update() {}, dismiss() {} };

/**
 * Outside a provider (auth pages, kiosk, TV mode: no shell, nowhere to
 * show it) notify does nothing and its handle does nothing: a shared
 * component may notify without knowing where it is rendered.
 */
const noopNotify = (): NoticeHandle => NOOP_HANDLE;

const NotifyContext =
  createContext<(notice: Notice) => NoticeHandle>(noopNotify);
const NoticeViewContext = createContext<NoticeView>({
  current: null,
  dismiss() {},
  hold() {},
});

/** Shows a notice in the search pill; see NotifyProvider. */
export function useNotify(): (notice: Notice) => NoticeHandle {
  return useContext(NotifyContext);
}

/** For the notification views of the shell only. */
export function useNoticeView(): NoticeView {
  return useContext(NoticeViewContext);
}

/** --dur-slow in ms as the page has it now (0 with reduced motion). */
function restMs(): number {
  if (typeof document === "undefined") return 0;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--dur-slow")
    .trim();
  const amount = parseFloat(value);
  if (!Number.isFinite(amount)) return 0;
  return value.endsWith("ms") ? amount : amount * 1000;
}

export function NotifyProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueueState>(EMPTY_QUEUE);
  // The queue as of the last change, for handles called between renders.
  const latest = useRef(queue);
  // True from the first render (children's effects run before ours and
  // may notify), false once unmounted.
  const mounted = useRef(true);
  // The pill rests between two notices.
  const [resting, setResting] = useState(false);
  const restTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(restTimer.current);
    };
  }, []);

  const apply = useCallback((next: QueueState) => {
    // A handle kept past the provider (its caller outlived the shell).
    if (!mounted.current || next === latest.current) return;
    const before = latest.current;
    latest.current = next;
    // The showing notice went and another follows: rest in between.
    if (
      before.current &&
      next.current &&
      before.current.id !== next.current.id
    ) {
      const pause = restMs();
      if (pause > 0) {
        setResting(true);
        window.clearTimeout(restTimer.current);
        restTimer.current = window.setTimeout(() => setResting(false), pause);
      }
    }
    setQueue(next);
  }, []);

  const notify = useCallback(
    (notice: Notice): NoticeHandle => {
      if (!mounted.current) return NOOP_HANDLE;
      const pushed = push(latest.current, notice);
      apply(pushed.state);
      const id = pushed.id;
      return {
        update: (next) => apply(updateEntry(latest.current, id, next)),
        dismiss: () => apply(dismissEntry(latest.current, id)),
      };
    },
    [apply],
  );

  const dismiss = useCallback(
    (id: number) => apply(dismissEntry(latest.current, id)),
    [apply],
  );

  // Hover and focus, per reason; any one of them holds the timer.
  const [holds, setHolds] = useState<ReadonlySet<string>>(new Set());
  const hold = useCallback((reason: string, on: boolean) => {
    setHolds((before) => {
      if (before.has(reason) === on) return before;
      const next = new Set(before);
      if (on) next.add(reason);
      else next.delete(reason);
      return next;
    });
  }, []);
  const held = holds.size > 0;

  const current = resting ? null : queue.current;

  // The time left for the showing notice; reset when another shows or it
  // is updated (a new entry object either way).
  const left = useRef<{ entry: QueueEntry | null; ms: number }>({
    entry: null,
    ms: NOTICE_MS,
  });
  useEffect(() => {
    if (!current || current.notice.kind === "progress") return;
    if (left.current.entry !== current) {
      left.current = { entry: current, ms: NOTICE_MS };
    }
    if (held) return;
    const started = Date.now();
    const ms = left.current.ms;
    const timer = window.setTimeout(() => dismiss(current.id), ms);
    return () => {
      window.clearTimeout(timer);
      // Held (or re-run): what is left, and never less than RESUME_MS.
      left.current.ms = Math.max(ms - (Date.now() - started), RESUME_MS);
    };
  }, [current, held, dismiss]);

  const view = useMemo<NoticeView>(
    () => ({ current, dismiss, hold }),
    [current, dismiss, hold],
  );

  return (
    <NotifyContext.Provider value={notify}>
      <NoticeViewContext.Provider value={view}>
        {children}
      </NoticeViewContext.Provider>
    </NotifyContext.Provider>
  );
}
