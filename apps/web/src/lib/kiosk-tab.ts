import {
  setAsideCachedDashboard,
  type KioskClock,
  type KioskStorage,
} from "./kiosk-client";
import { randomUuid } from "./uuid";

/**
 * One kiosk tab per browser (#988, owner decision 2026-12-04): a second
 * tab of the same browser does not run. It shows that the screen is open
 * in another tab, with a button that takes over; the tab it took over from
 * then shows the same and stops. A tab that does not own the kiosk runs no
 * loops, no token rotations and no dashboard requests.
 *
 * Ownership is a record in localStorage, `{ tab, at }`, which the tab that
 * holds it renews every OWNER_HEARTBEAT_MS. Other tabs learn of a change
 * from the `storage` event and a BroadcastChannel, and on their own
 * heartbeat. A record not renewed for OWNER_STALE_MS may be claimed. A
 * claim is confirmed after OWNER_CONFIRM_MS, so two tabs opened at once do
 * not both run. This works on every origin, plain HTTP on a local network
 * included, where Web Locks are not available.
 *
 * A takeover runs the new tab at once (#992). The old tab may still be
 * rotating the device's tokens, and the new one may present the same
 * refresh token: the server answers such a repeat within its retry window
 * with a sibling pair and keeps the earlier one valid (ADR 0011), so
 * whichever pair the shared storage keeps works. The handoff of #990, in
 * which the new tab waited for the old one's rotation, is gone.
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
  /** Subscribes to other tabs' changes of the record; returns the end. */
  watch?: (changed: () => void) => () => void;
}

export interface KioskTab {
  /**
   * Starts; `onChange` hears whether this tab runs the kiosk. Its first
   * decision always comes, false included.
   */
  start(onChange: (owner: boolean) => void): void;
  /** "Use this tab": this tab runs the kiosk, and the other one stops. */
  takeOver(): void;
  /** Stops, giving up a record this tab holds (also one not confirmed). */
  stop(): void;
}

export function createKioskTab(options: KioskTabOptions): KioskTab {
  const { storage, id } = options;
  const clock = options.clock ?? systemClock;
  /** Whether the kiosk runs in this tab (as last told). */
  let owner = false;
  let decided = false;
  /** Whether this tab holds the record (confirmed). */
  let holding = false;
  let running = false;
  let notify: (owner: boolean) => void = () => undefined;
  let timer: unknown = null;
  let confirmTimer: unknown = null;
  let unwatch: (() => void) | null = null;

  function readOwner(): OwnerRecord | null {
    try {
      const raw = storage.getItem(OWNER_KEY);
      const value = raw ? (JSON.parse(raw) as Partial<OwnerRecord>) : null;
      return value &&
        typeof value.tab === "string" &&
        typeof value.at === "number"
        ? { tab: value.tab, at: value.at }
        : null;
    } catch {
      return null;
    }
  }

  /** Writes this tab's record; false when storage refused it. */
  function writeOwner(): boolean {
    const record = JSON.stringify({
      tab: id,
      at: clock.now(),
    } satisfies OwnerRecord);
    try {
      storage.setItem(OWNER_KEY, record);
      return true;
    } catch {
      // A full storage (#992): the cached payload makes room for the
      // record, or every tab would run. It is set aside for the client
      // that starts in this tab, so an offline screen still shows it.
    }
    try {
      setAsideCachedDashboard(storage);
      storage.setItem(OWNER_KEY, record);
      return true;
    } catch {
      // Unwritable storage: where no other tab's record can be read
      // either, this tab runs alone, as before tabs were known.
      return false;
    }
  }

  function set(next: boolean) {
    if (decided && next === owner) return;
    decided = true;
    owner = next;
    notify(owner);
  }

  function stale(record: OwnerRecord): boolean {
    return clock.now() - record.at > OWNER_STALE_MS;
  }

  function claim() {
    writeOwner();
    clock.clearTimeout(confirmTimer);
    confirmTimer = clock.setTimeout(() => {
      confirmTimer = null;
      if (!running) return;
      const record = readOwner();
      if (record === null || record.tab === id) {
        holding = true;
        set(true);
      } else {
        // Another tab claimed at the same moment and won: wait. The
        // first decision is told even when it is "no" (#990).
        set(false);
      }
    }, OWNER_CONFIRM_MS);
  }

  /** The heartbeat, and the check after another tab changed the record. */
  function check() {
    if (!running) return;
    const record = readOwner();
    if (holding) {
      if (record && record.tab !== id) {
        // Taken over: the kiosk stops here.
        holding = false;
        set(false);
        return;
      }
      writeOwner();
      return;
    }
    if ((record === null || stale(record)) && confirmTimer === null) {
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
      const record = readOwner();
      if (record === null || record.tab === id || stale(record)) {
        claim();
      } else {
        set(false);
      }
      if (options.channel) {
        options.channel.onmessage = () => check();
      }
      unwatch = options.watch?.(() => check()) ?? null;
      beat();
    },
    takeOver() {
      if (!running || holding) return;
      // A record of another tab that this one cannot replace: that tab
      // keeps running, so this one does not start beside it (#992).
      if (!writeOwner()) {
        const record = readOwner();
        if (record && record.tab !== id) return;
      }
      clock.clearTimeout(confirmTimer);
      confirmTimer = null;
      options.channel?.postMessage({ takenBy: id });
      holding = true;
      set(true);
    },
    stop() {
      if (!running) return;
      running = false;
      clock.clearTimeout(timer);
      clock.clearTimeout(confirmTimer);
      confirmTimer = null;
      unwatch?.();
      if (options.channel) options.channel.onmessage = null;
      // A record of this tab goes with it, also one not yet confirmed
      // (a quick reload, React's Strict Mode remount, #990).
      if (readOwner()?.tab === id) {
        try {
          storage.removeItem(OWNER_KEY);
        } catch {
          // See writeOwner().
        }
      }
      holding = false;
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
      const ending = end;
      end = null;
      ending();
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
 * would copy it. randomUuid also works on a plain HTTP kiosk on a local
 * network, which is not a secure context.
 */
export function newTabId(): string {
  return randomUuid();
}

/** The browser's channel between tabs, where there is one. */
export function browserTabChannel(): KioskTabChannel | null {
  return typeof BroadcastChannel === "undefined"
    ? null
    : (new BroadcastChannel(OWNER_CHANNEL) as unknown as KioskTabChannel);
}

/** Other tabs' changes of the record (the `storage` event). */
export function watchBrowserStorage(changed: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === OWNER_KEY || event.key === null) changed();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
