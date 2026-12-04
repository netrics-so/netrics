import type { KioskClock, KioskStorage } from "./kiosk-client";

/**
 * One kiosk tab per browser (#988, owner decision 2026-12-04): a second
 * tab of the same browser does not run. It shows that the screen is open
 * in another tab, with a button that takes over; the tab it took over from
 * then shows the same and stops. A tab that does not own the kiosk runs no
 * loops, no token rotations and no dashboard requests, so two tabs never
 * rotate the device's tokens against each other.
 *
 * Ownership is a record in localStorage, `{ tab, at }`, which the owner
 * renews every OWNER_HEARTBEAT_MS. Other tabs learn of a takeover from the
 * `storage` event and a BroadcastChannel, and on their own heartbeat. A
 * record not renewed for OWNER_STALE_MS (a closed or frozen tab) may be
 * claimed. A claim is confirmed after OWNER_CONFIRM_MS, so two tabs opened
 * at once do not both run. This works on every origin, plain HTTP on a
 * local network included, where Web Locks are not available.
 */

export const OWNER_KEY = "netrics.kiosk.owner";
export const OWNER_CHANNEL = "netrics.kiosk.tabs";
export const OWNER_HEARTBEAT_MS = 2_000;
export const OWNER_STALE_MS = 10_000;
export const OWNER_CONFIRM_MS = 300;

const systemClock: KioskClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) =>
    clearTimeout(handle as ReturnType<typeof setTimeout>),
};

interface OwnerRecord {
  tab: string;
  at: number;
}

/** The part of a BroadcastChannel the ownership uses. */
export interface KioskTabChannel {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

export interface KioskTabOptions {
  storage: KioskStorage;
  /** This page load's id (`newTabId`). */
  id: string;
  /** Default: the system clock. */
  clock?: KioskClock;
  /** Default: none (the `storage` event and the heartbeat still work). */
  channel?: KioskTabChannel | null;
  /** Subscribes to changes of OWNER_KEY by other tabs; returns the end. */
  watch?: (changed: () => void) => () => void;
}

export interface KioskTab {
  /** Starts; `onChange` is told whether this tab runs the kiosk. */
  start(onChange: (owner: boolean) => void): void;
  /** "Use this tab": this tab runs the kiosk, the other one stops. */
  takeOver(): void;
  /** Stops, giving up ownership (a closed or reloaded tab). */
  stop(): void;
}

export function createKioskTab(options: KioskTabOptions): KioskTab {
  const { storage, id } = options;
  const clock = options.clock ?? systemClock;
  let owner = false;
  let running = false;
  let notify: (owner: boolean) => void = () => undefined;
  let timer: unknown = null;
  let confirmTimer: unknown = null;
  let unwatch: (() => void) | null = null;

  function read(): OwnerRecord | null {
    try {
      const raw = storage.getItem(OWNER_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw) as Partial<OwnerRecord>;
      return typeof value.tab === "string" && typeof value.at === "number"
        ? { tab: value.tab, at: value.at }
        : null;
    } catch {
      return null;
    }
  }

  function write() {
    try {
      storage.setItem(
        OWNER_KEY,
        JSON.stringify({ tab: id, at: clock.now() } satisfies OwnerRecord),
      );
    } catch {
      // Unwritable storage: this tab runs alone, as before tabs were known.
    }
  }

  function set(next: boolean) {
    if (next === owner) return;
    owner = next;
    notify(owner);
  }

  /** Whether the record lets this tab claim the kiosk. */
  function claimable(record: OwnerRecord | null): boolean {
    return (
      record === null ||
      record.tab === id ||
      clock.now() - record.at > OWNER_STALE_MS
    );
  }

  function claim() {
    write();
    clock.clearTimeout(confirmTimer);
    confirmTimer = clock.setTimeout(() => {
      confirmTimer = null;
      if (!running) return;
      const record = read();
      // Another tab claimed at the same moment and won: stay idle.
      set(record === null || record.tab === id);
    }, OWNER_CONFIRM_MS);
  }

  /** The heartbeat, and the check after another tab changed the record. */
  function check() {
    if (!running) return;
    const record = read();
    if (owner) {
      if (record && record.tab !== id) {
        // Taken over by another tab.
        set(false);
        return;
      }
      write();
      return;
    }
    if (claimable(record) && confirmTimer === null) {
      claim();
    }
  }

  function beat() {
    clock.clearTimeout(timer);
    timer = clock.setTimeout(() => {
      check();
      if (running) beat();
    }, OWNER_HEARTBEAT_MS);
  }

  return {
    start(onChange) {
      if (running) return;
      running = true;
      notify = onChange;
      const record = read();
      if (claimable(record)) {
        claim();
      } else {
        notify(false);
      }
      if (options.channel) {
        options.channel.onmessage = () => check();
      }
      unwatch = options.watch?.(() => check()) ?? null;
      beat();
    },
    takeOver() {
      if (!running) return;
      write();
      clock.clearTimeout(confirmTimer);
      confirmTimer = null;
      set(true);
      options.channel?.postMessage({ takenBy: id });
    },
    stop() {
      if (!running) return;
      running = false;
      clock.clearTimeout(timer);
      clock.clearTimeout(confirmTimer);
      unwatch?.();
      if (options.channel) options.channel.onmessage = null;
      // Given up: another tab may claim the kiosk at once.
      if (owner && read()?.tab === id) {
        try {
          storage.removeItem(OWNER_KEY);
        } catch {
          // See write().
        }
      }
      owner = false;
    },
  };
}

/**
 * Runs `run` while `tab` owns the kiosk (#988): started when it becomes
 * the owner, ended (its returned function) when another tab takes over.
 * `onChange` hears every change. Returns the end of it all: the run, and
 * the tab's ownership.
 */
export function runWhenOwner(
  tab: KioskTab,
  run: () => () => void,
  onChange: (owner: boolean) => void = () => undefined,
): () => void {
  let end: (() => void) | null = null;
  let stopped = false;
  tab.start((owner) => {
    if (stopped) return;
    if (owner && !end) end = run();
    if (!owner && end) {
      end();
      end = null;
    }
    onChange(owner);
  });
  return () => {
    if (stopped) return;
    stopped = true;
    end?.();
    end = null;
    tab.stop();
  };
}

/**
 * A new id for this page load. Not kept across reloads: a duplicated tab
 * would copy it. A reload frees the record first (`stop()` on pagehide).
 * `crypto.randomUUID` needs a secure context, which a plain HTTP kiosk on a
 * local network is not.
 */
export function newTabId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** The browser's channel between tabs, where there is one. */
export function browserTabChannel(): KioskTabChannel | null {
  return typeof BroadcastChannel === "undefined"
    ? null
    : (new BroadcastChannel(OWNER_CHANNEL) as unknown as KioskTabChannel);
}

/** Other tabs' changes of the ownership record (the `storage` event). */
export function watchBrowserStorage(changed: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === OWNER_KEY || event.key === null) changed();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
