"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  dismiss as dismissEntry,
  EMPTY_QUEUE,
  NOTICE_MS,
  push,
  timesOut,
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
 * It is mounted once, in the root layout, so every route can say a result
 * (spec "Notices outside the shell"), and it draws nothing itself. Who
 * draws: inside the workspace shell the shell's views (it calls
 * `useShellNotices()` while mounted); on the entry and site pages
 * `OutsideShellNotices` (components/shell), the shell's bottom bar at
 * every width, only while a notice exists. The two never both draw, and
 * nothing draws on a wall screen (TV mode, the kiosk).
 *
 * Timing: a success, error or info notice shows for NOTICE_MS; a progress
 * or sticky notice until it is updated or dismissed (`timesOut`); an
 * update restarts the time. While the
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
 * Outside a provider (a component test without one) notify does nothing
 * and its handle does nothing: a shared component may notify without
 * knowing where it is rendered.
 */
const noopNotify = (): NoticeHandle => NOOP_HANDLE;

const NotifyContext =
  createContext<(notice: Notice) => NoticeHandle>(noopNotify);
const NoticeViewContext = createContext<NoticeView>({
  current: null,
  dismiss() {},
  hold() {},
});

/**
 * Who draws the notices (useShellNotices, OutsideShellNotices): a small
 * store, not a context value. A context value that changed when the shell
 * mounts would reach every Suspense boundary of the page still waiting
 * to hydrate (the shell registers during hydration), and React would
 * render those again on the client instead of hydrating them. Only
 * OutsideShellNotices subscribes.
 */
interface HostState {
  /** A shell is mounted: its views draw the notices. */
  shell: boolean;
  /** The queue holds a notice (showing, or about to after a rest). */
  active: boolean;
}

interface NoticeHost {
  get(): HostState;
  subscribe(listener: () => void): () => void;
  /** Says a shell is mounted; returns its removal. */
  registerShell(): () => void;
  setActive(active: boolean): void;
}

const SERVER_HOST: HostState = { shell: false, active: false };

function createNoticeHost(): NoticeHost {
  let shells = 0;
  let state: HostState = SERVER_HOST;
  const listeners = new Set<() => void>();
  const set = (next: HostState) => {
    if (next.shell === state.shell && next.active === state.active) return;
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    registerShell() {
      shells += 1;
      set({ ...state, shell: true });
      let removed = false;
      return () => {
        if (removed) return;
        removed = true;
        shells -= 1;
        set({ ...state, shell: shells > 0 });
      };
    },
    setActive(active) {
      set({ ...state, active });
    },
  };
}

const NoticeHostContext = createContext<NoticeHost>(createNoticeHost());

/** The mounted providers' "the session ended" listeners (endNoticeSession). */
const sessionEnds = new Set<() => void>();

/**
 * The signed-in session ended (signing out, an expired session sent to
 * sign in, signing out to switch account): every notice goes, showing or
 * waiting, without being shown or read out again. Handles of those
 * notices do nothing from now on (their ids are never reused), so a
 * request that settles after sign-out shows nothing on the signed-out
 * page. Notices pushed afterwards show as usual.
 */
export function endNoticeSession(): void {
  for (const end of sessionEnds) end();
}

/** Shows a notice in the search pill; see NotifyProvider. */
export function useNotify(): (notice: Notice) => NoticeHandle {
  return useContext(NotifyContext);
}

/** For the notification views of the shell only. */
export function useNoticeView(): NoticeView {
  return useContext(NoticeViewContext);
}

/**
 * The shell says it is mounted, so its views (the search pill, the bottom
 * bar below 900 px, the announcer) draw the notices and
 * OutsideShellNotices draws nothing. Before the browser paints, so the
 * two never draw in the same frame; unmounting the shell hands the
 * notices back.
 */
export function useShellNotices(): void {
  const { registerShell } = useContext(NoticeHostContext);
  useLayoutEffect(() => registerShell(), [registerShell]);
}

/** For OutsideShellNotices only. */
export function useNoticeHost(): HostState {
  const host = useContext(NoticeHostContext);
  return useSyncExternalStore(host.subscribe, host.get, () => SERVER_HOST);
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

  // The session's generation: a notify kept from before endNoticeSession
  // (a request of the signed-out session that settles later) does nothing.
  const [generation, setGeneration] = useState(0);
  const currentGeneration = useRef(generation);
  currentGeneration.current = generation;

  const notify = useCallback(
    (notice: Notice): NoticeHandle => {
      if (!mounted.current || currentGeneration.current !== generation)
        return NOOP_HANDLE;
      const pushed = push(latest.current, notice);
      apply(pushed.state);
      const id = pushed.id;
      return {
        update: (next) => apply(updateEntry(latest.current, id, next)),
        dismiss: () => apply(dismissEntry(latest.current, id)),
      };
    },
    [apply, generation],
  );

  const dismiss = useCallback(
    (id: number) => apply(dismissEntry(latest.current, id)),
    [apply],
  );

  // The session ended: an empty queue (ids go on, so no old handle can
  // reach a new notice), and no rest before the next one.
  useEffect(() => {
    const end = () => {
      // Callers kept from now on are a new generation's only once they
      // render again; the old notify goes quiet at once.
      currentGeneration.current += 1;
      setGeneration(currentGeneration.current);
      if (!latest.current.current && latest.current.waiting.length === 0)
        return;
      window.clearTimeout(restTimer.current);
      setResting(false);
      latest.current = { ...EMPTY_QUEUE, nextId: latest.current.nextId };
      setQueue(latest.current);
    };
    sessionEnds.add(end);
    return () => {
      sessionEnds.delete(end);
    };
  }, []);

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
    if (!current || !timesOut(current.notice)) return;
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

  // Who draws: a store of its own, so it never changes a context value
  // above the page (see NoticeHost). Before paint, as the shell's views.
  const [host] = useState(createNoticeHost);
  const active = queue.current !== null;
  useLayoutEffect(() => host.setActive(active), [host, active]);

  return (
    <NotifyContext.Provider value={notify}>
      <NoticeViewContext.Provider value={view}>
        <NoticeHostContext.Provider value={host}>
          {children}
        </NoticeHostContext.Provider>
      </NoticeViewContext.Provider>
    </NotifyContext.Provider>
  );
}
