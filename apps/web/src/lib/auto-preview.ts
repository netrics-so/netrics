// Automatic preview of a step being edited (#950): each change schedules a
// preview after a pause in typing; a newer change cancels the waiting one and
// aborts the request in flight, and a response that arrives after a newer
// change is dropped, so the sample never jumps back to an older edit.

/** Pause after the last change before the preview request starts. */
export const AUTO_PREVIEW_DELAY_MS = 500;

export interface PreviewScheduler<T> {
  /**
   * Run `task` after `delay` ms (default: the scheduler's), replacing any
   * waiting or running task. `delay` 0 starts it at once.
   */
  schedule(task: (signal: AbortSignal) => Promise<T>, delay?: number): void;
  /** Drop the waiting task and abort the running one; no callback follows. */
  cancel(): void;
}

export function createPreviewScheduler<T>(options: {
  delay?: number;
  /** A request starts (the shown sample is then out of date). */
  onStart?: () => void;
  onResult: (value: T) => void;
  onError: (failure: unknown) => void;
}): PreviewScheduler<T> {
  const delay = options.delay ?? AUTO_PREVIEW_DELAY_MS;
  let generation = 0,
    timer: ReturnType<typeof setTimeout> | null = null,
    controller: AbortController | null = null;
  const cancel = () => {
    generation++;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    controller?.abort();
    controller = null;
  };
  const start = (
    task: (signal: AbortSignal) => Promise<T>,
    current: number,
  ) => {
    timer = null;
    const own = new AbortController();
    controller = own;
    options.onStart?.();
    let running: Promise<T>;
    try {
      running = task(own.signal);
    } catch (failure) {
      running = Promise.reject(failure);
    }
    running.then(
      (value) => {
        if (current !== generation) return;
        controller = null;
        options.onResult(value);
      },
      (failure: unknown) => {
        if (current !== generation || own.signal.aborted) return;
        controller = null;
        options.onError(failure);
      },
    );
  };
  return {
    schedule(task, wait = delay) {
      cancel();
      const current = generation;
      if (wait <= 0) start(task, current);
      else timer = setTimeout(() => start(task, current), wait);
    },
    cancel,
  };
}

/** Local storage key of the editor's auto-preview switch (one per browser). */
export const AUTO_PREVIEW_STORAGE_KEY = "netrics.data.autoPreview";

export type PreferenceStorage = Pick<Storage, "getItem" | "setItem"> | null;

/**
 * Whether steps preview automatically: on unless this browser turned it off.
 * Storage can be missing or throw (a private window, blocked site data).
 */
export function readAutoPreview(storage: PreferenceStorage): boolean {
  try {
    return storage?.getItem(AUTO_PREVIEW_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Remembers the switch; a storage that throws is ignored. */
export function writeAutoPreview(storage: PreferenceStorage, on: boolean) {
  try {
    storage?.setItem(AUTO_PREVIEW_STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Not remembered; the switch still works on this page.
  }
}
