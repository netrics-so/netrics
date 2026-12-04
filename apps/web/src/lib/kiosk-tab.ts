import {
  REQUEST_TIMEOUT_MS,
  type KioskClock,
  type KioskStorage,
} from "./kiosk-client";

/**
 * One kiosk tab per browser (#988, owner decision 2026-12-04): a second
 * tab of the same browser does not run. It shows that the screen is open
 * in another tab, with a button that takes over; the tab it took over from
 * then shows the same and stops. A tab that does not own the kiosk runs no
 * loops, no token rotations and no dashboard requests, so two tabs never
 * rotate the device's tokens against each other.
 *
 * Ownership is a record in localStorage, `{ tab, at }`, which the tab that
 * holds it renews every OWNER_HEARTBEAT_MS. Other tabs learn of a change
 * from the `storage` event and a BroadcastChannel, and on their own
 * heartbeat. A record not renewed for OWNER_STALE_MS may be claimed. A
 * claim is confirmed after OWNER_CONFIRM_MS, so two tabs opened at once do
 * not both run. This works on every origin, plain HTTP on a local network
 * included, where Web Locks are not available.
 *
 * Handoff (#990): a tab that claims from another tab does not run at once.
 * The tab it claimed from stops its loops, lets a token rotation under way
 * finish and store its pair, then writes a release for the new tab
 * (RELEASE_KEY and the channel). The new tab runs when it sees that
 * release, or after HANDOFF_TIMEOUT_MS from the old tab's last heartbeat
 * when that tab is frozen or gone: longer than a token request may take,
 * so no rotation of the old tab can still be under way. A tab that closed
 * removed its record, so the next tab runs at once.
 */

export const OWNER_KEY = "netrics.kiosk.owner";
export const RELEASE_KEY = "netrics.kiosk.released";
export const OWNER_CHANNEL = "netrics.kiosk.tabs";
export const OWNER_HEARTBEAT_MS = 2_000;
export const OWNER_STALE_MS = 10_000;
export const OWNER_CONFIRM_MS = 300;
export const HANDOFF_TIMEOUT_MS = REQUEST_TIMEOUT_MS + 2_000;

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

interface ReleaseRecord {
  /** The tab that stopped. */
  by: string;
  /** The tab it stopped for. */
  for: string;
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
  /** Subscribes to other tabs' changes of the records; returns the end. */
  watch?: (changed: () => void) => () => void;
}

export interface KioskTab {
  /**
   * Starts; `onChange` hears whether this tab runs the kiosk. Its first
   * decision always comes, false included.
   */
  start(onChange: (owner: boolean) => void): void;
  /** "Use this tab": this tab runs the kiosk once the other one stopped. */
  takeOver(): void;
  /**
   * The kiosk this tab ran has stopped and settled (its token rotation
   * stored): the tab that took over may run it now.
   */
  released(): void;
  /** Stops, giving up a record this tab holds (also one not confirmed). */
  stop(): void;
}

export function createKioskTab(options: KioskTabOptions): KioskTab {
  const { storage, id } = options;
  const clock = options.clock ?? systemClock;
  /** Whether the kiosk runs in this tab (as last told). */
  let owner = false;
  let decided = false;
  /** Whether this tab holds the record (confirmed, perhaps waiting). */
  let holding = false;
  /** The tab whose release this one waits for, before it runs. */
  let waitingFor: string | null = null;
  let running = false;
  let notify: (owner: boolean) => void = () => undefined;
  let timer: unknown = null;
  let confirmTimer: unknown = null;
  let handoffTimer: unknown = null;
  let unwatch: (() => void) | null = null;

  function readJson<T>(key: string): T | null {
    try {
      const raw = storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  function readOwner(): OwnerRecord | null {
    const value = readJson<Partial<OwnerRecord>>(OWNER_KEY);
    return value &&
      typeof value.tab === "string" &&
      typeof value.at === "number"
      ? { tab: value.tab, at: value.at }
      : null;
  }

  function writeJson(key: string, value: unknown) {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      // Unwritable storage: this tab runs alone, as before tabs were known.
    }
  }

  function writeOwner() {
    writeJson(OWNER_KEY, { tab: id, at: clock.now() } satisfies OwnerRecord);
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

  /** Runs now, or once `from` released the kiosk (or could not). */
  function runAfter(from: OwnerRecord | null) {
    holding = true;
    if (!from || from.tab === id) {
      waitingFor = null;
      set(true);
      return;
    }
    waitingFor = from.tab;
    clock.clearTimeout(handoffTimer);
    handoffTimer = clock.setTimeout(
      () => {
        handoffTimer = null;
        // Frozen or gone: no rotation of it can still be under way.
        if (running && holding && waitingFor === from.tab) {
          waitingFor = null;
          set(true);
        }
      },
      Math.max(0, from.at + HANDOFF_TIMEOUT_MS - clock.now()),
    );
    checkRelease();
    if (waitingFor !== null && !decided) set(false);
  }

  function checkRelease() {
    if (!waitingFor) return;
    const release = readJson<Partial<ReleaseRecord>>(RELEASE_KEY);
    if (release?.by === waitingFor && release.for === id) {
      waitingFor = null;
      clock.clearTimeout(handoffTimer);
      handoffTimer = null;
      set(true);
    }
  }

  function claim(from: OwnerRecord | null) {
    writeOwner();
    clock.clearTimeout(confirmTimer);
    confirmTimer = clock.setTimeout(() => {
      confirmTimer = null;
      if (!running) return;
      const record = readOwner();
      if (record === null || record.tab === id) {
        runAfter(from);
      } else {
        // Another tab claimed at the same moment and won: wait. The
        // first decision is told even when it is "no" (#990).
        set(false);
      }
    }, OWNER_CONFIRM_MS);
  }

  /** Lost the record to another tab: stop, and release once settled. */
  function lose(to: string) {
    holding = false;
    waitingFor = null;
    clock.clearTimeout(handoffTimer);
    handoffTimer = null;
    if (owner) {
      // The kiosk runs here: it stops; `released()` follows when settled.
      set(false);
    } else {
      // Nothing ran here: released at once.
      release(to);
      set(false);
    }
  }

  function release(to: string) {
    writeJson(RELEASE_KEY, { by: id, for: to } satisfies ReleaseRecord);
    options.channel?.postMessage({ releasedBy: id, for: to });
  }

  /** The heartbeat, and the check after another tab changed the records. */
  function check() {
    if (!running) return;
    const record = readOwner();
    if (holding) {
      if (record && record.tab !== id) {
        lose(record.tab);
        return;
      }
      writeOwner();
      checkRelease();
      return;
    }
    if ((record === null || stale(record)) && confirmTimer === null) {
      claim(record);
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
        claim(record);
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
      const from = readOwner();
      writeOwner();
      clock.clearTimeout(confirmTimer);
      confirmTimer = null;
      options.channel?.postMessage({ takenBy: id });
      runAfter(from);
    },
    released() {
      const record = readOwner();
      if (record && record.tab !== id) release(record.tab);
    },
    stop() {
      if (!running) return;
      running = false;
      clock.clearTimeout(timer);
      clock.clearTimeout(confirmTimer);
      clock.clearTimeout(handoffTimer);
      confirmTimer = null;
      unwatch?.();
      if (options.channel) options.channel.onmessage = null;
      // A record of this tab goes with it, also one not yet confirmed
      // (a quick reload, React's Strict Mode remount, #990).
      if (readOwner()?.tab === id) {
        try {
          storage.removeItem(OWNER_KEY);
        } catch {
          // See writeJson().
        }
      }
      holding = false;
      waitingFor = null;
      owner = false;
    },
  };
}

/**
 * Runs `run` while `tab` owns the kiosk (#988): started when it becomes
 * the owner, ended (its returned function) when another tab takes over;
 * once that end has settled (a token rotation under way stored), the tab
 * releases the kiosk to the other (#990). `onChange` hears every change.
 * Returns the end of it all: the run, and the tab's ownership.
 */
export function runWhenOwner(
  tab: KioskTab,
  run: () => () => Promise<void> | void,
  onChange: (owner: boolean) => void = () => undefined,
): () => void {
  let end: (() => Promise<void> | void) | null = null;
  let stopped = false;
  tab.start((owner) => {
    if (stopped) return;
    if (owner && !end) end = run();
    if (!owner && end) {
      const ending = end;
      end = null;
      void Promise.resolve(ending()).then(
        () => tab.released(),
        () => tab.released(),
      );
    }
    onChange(owner);
  });
  return () => {
    if (stopped) return;
    stopped = true;
    void end?.();
    end = null;
    tab.stop();
  };
}

/**
 * A new id for this page load. Not kept across reloads: a duplicated tab
 * would copy it. `crypto.randomUUID` needs a secure context, which a plain
 * HTTP kiosk on a local network is not.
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

/** Other tabs' changes of the records (the `storage` event). */
export function watchBrowserStorage(changed: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (
      event.key === OWNER_KEY ||
      event.key === RELEASE_KEY ||
      event.key === null
    )
      changed();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
