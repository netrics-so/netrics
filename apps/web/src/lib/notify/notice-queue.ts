/*
 * The notification queue (spec "Search and notifications", "Notification
 * state"): one message at a time, in order. Pure: every function returns
 * a new state, or the same state object when nothing changes, so a React
 * reducer can skip the render. Timing (NOTICE_MS, hover) and the views are
 * the provider's and the shell's business, not the queue's.
 */

/**
 * success, error and progress say a result or work under way; info says
 * a fact that is no one's result (a new version of netrics is ready).
 */
export type NoticeKind = "success" | "error" | "progress" | "info";

export interface Notice {
  kind: NoticeKind;
  /** One line; long text is cut by the view. */
  title: string;
  /** A short detail after the title, quieter. */
  detail?: string;
  /** One action (Undo, Retry, Open); running it dismisses the notice. */
  action?: { label: string; onAction: () => void };
  /**
   * No timeout: it stays until update() replaces it or the person
   * dismisses it (the waiting deployment notice). Progress is never
   * timed out either, sticky or not.
   */
  sticky?: boolean;
}

export interface QueueEntry {
  id: number;
  notice: Notice;
}

export interface QueueState {
  /** The notice showing, if any. */
  current: QueueEntry | null;
  /** The notices after it, oldest first. */
  waiting: QueueEntry[];
  /** The id the next push gets; ids are never reused. */
  nextId: number;
}

export const EMPTY_QUEUE: QueueState = {
  current: null,
  waiting: [],
  nextId: 1,
};

/** How long a notice shows; progress and sticky notices do not time out. */
export const NOTICE_MS = 5000;

/** Whether a notice goes by itself after NOTICE_MS. */
export function timesOut(notice: Notice): boolean {
  return notice.kind !== "progress" && notice.sticky !== true;
}

/** Adds a notice: it shows at once when nothing does, else it waits its turn. */
export function push(
  state: QueueState,
  notice: Notice,
): { state: QueueState; id: number } {
  const id = state.nextId;
  const entry = { id, notice };
  return {
    id,
    state: state.current
      ? { ...state, waiting: [...state.waiting, entry], nextId: id + 1 }
      : { ...state, current: entry, nextId: id + 1 },
  };
}

/** Replaces a notice in place, showing or waiting; an unknown id changes nothing. */
export function update(
  state: QueueState,
  id: number,
  notice: Notice,
): QueueState {
  if (state.current?.id === id) {
    return { ...state, current: { id, notice } };
  }
  const index = state.waiting.findIndex((entry) => entry.id === id);
  if (index < 0) return state;
  const waiting = state.waiting.slice();
  waiting[index] = { id, notice };
  return { ...state, waiting };
}

/**
 * Removes a notice. The showing one gives way to the oldest waiting one; a
 * waiting one just leaves the line. An unknown id changes nothing.
 */
export function dismiss(state: QueueState, id: number): QueueState {
  if (state.current?.id === id) {
    const [next = null, ...rest] = state.waiting;
    return { ...state, current: next, waiting: rest };
  }
  if (!state.waiting.some((entry) => entry.id === id)) return state;
  return {
    ...state,
    waiting: state.waiting.filter((entry) => entry.id !== id),
  };
}
