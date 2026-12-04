import { createRawSqlClient, type Sql } from "@netrics/database";

// Live screens (#789, ADR 0031): the API process holds one LISTEN
// connection on "netrics_screens", where database triggers (migration 0100)
// send the workspace id of every change a screen's payload is built from.
// A device that waits on its payload (`?wait=`) is woken by a change of its
// workspace and rebuilds the payload in its own workspace transaction; no
// pool connection is held while it waits.
//
// A notification is a hint, never data: it names a workspace and nothing
// else, and the rebuild decides whether the screen sees anything new. So
// a lost notification (the connection dropped) costs a late update, never
// a wrong one: on every (re)connect everything counts as changed.

/** The channel the triggers of migration 0100 notify. */
export const SCREENS_CHANNEL = "netrics_screens";

/** Changes of one workspace within this window wake its waiters once. */
export const SCREEN_CHANGE_SETTLE_MS = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type ScreenWaitOutcome = "changed" | "timeout" | "aborted";

export interface ScreenChanges {
  /** Whether changes reach this process now; waits are offered only then. */
  isLive(): boolean;
  /**
   * A value that changes with every change of the workspace (and on every
   * reconnect): part of the payload memo's key, so a change is never
   * answered from the memo, and the starting point of `wait`.
   */
  generation(workspaceId: string): string;
  /**
   * Resolves "changed" once the workspace's generation differs from
   * `since` (at once when it already does), "timeout" after `ms`, and
   * "aborted" when `signal` aborts or the process shuts down.
   */
  wait(
    workspaceId: string,
    since: string,
    ms: number,
    signal?: AbortSignal,
  ): Promise<ScreenWaitOutcome>;
  /** Ends every wait ("aborted") and closes the connection. */
  close(): Promise<void>;
}

/** What the hub needs from a LISTEN connection; tests pass a fake. */
export interface ScreenChangeSource {
  /**
   * Starts listening. `onChange` gets each notification's payload,
   * `onUp` every time the listener is (re)connected, `onDown` every time
   * it is lost. Returns a function that stops it.
   */
  start(handlers: {
    onChange: (payload: string) => void;
    onUp: () => void;
    onDown: () => void;
  }): () => Promise<void>;
}

interface Waiter {
  since: string;
  resolve: (outcome: ScreenWaitOutcome) => void;
}

export function createScreenChanges(
  source: ScreenChangeSource,
  options: { settleMs?: number } = {},
): ScreenChanges {
  const settleMs = options.settleMs ?? SCREEN_CHANGE_SETTLE_MS;
  let live = false;
  let closed = false;
  /** Bumped on every (re)connect: what came before may have been missed. */
  let epoch = 0;
  /** Per workspace, bumped on each change. Bounded by the workspaces. */
  const counters = new Map<string, number>();
  const waiters = new Map<string, Set<Waiter>>();
  const settling = new Map<string, ReturnType<typeof setTimeout>>();

  const generation = (workspaceId: string) =>
    `${epoch}.${counters.get(workspaceId) ?? 0}`;

  function wake(workspaceId: string) {
    const current = generation(workspaceId);
    for (const waiter of waiters.get(workspaceId) ?? []) {
      if (waiter.since !== current) {
        waiter.resolve("changed");
      }
    }
  }

  function wakeAll(outcome?: ScreenWaitOutcome) {
    for (const [workspaceId, set] of waiters) {
      if (outcome) {
        for (const waiter of set) waiter.resolve(outcome);
      } else {
        wake(workspaceId);
      }
    }
  }

  function onChange(payload: string) {
    const workspaceId = payload.trim().toLowerCase();
    if (!UUID.test(workspaceId)) {
      return;
    }
    // At once for the memo key; the waiters a moment later, so the writes
    // of one save or sync wake them once.
    counters.set(workspaceId, (counters.get(workspaceId) ?? 0) + 1);
    if (!waiters.has(workspaceId) || settling.has(workspaceId)) {
      return;
    }
    settling.set(
      workspaceId,
      setTimeout(() => {
        settling.delete(workspaceId);
        wake(workspaceId);
      }, settleMs),
    );
  }

  const stop = source.start({
    onChange,
    onUp: () => {
      if (closed) return;
      live = true;
      epoch += 1;
      wakeAll();
    },
    onDown: () => {
      live = false;
    },
  });

  return {
    isLive: () => live && !closed,
    generation,
    wait(workspaceId, since, ms, signal) {
      if (closed || signal?.aborted) {
        return Promise.resolve("aborted");
      }
      if (generation(workspaceId) !== since) {
        return Promise.resolve("changed");
      }
      return new Promise((resolve) => {
        const set = waiters.get(workspaceId) ?? new Set<Waiter>();
        waiters.set(workspaceId, set);
        const waiter: Waiter = {
          since,
          resolve: (outcome) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", onAbort);
            set.delete(waiter);
            if (set.size === 0 && waiters.get(workspaceId) === set) {
              waiters.delete(workspaceId);
            }
            resolve(outcome);
          },
        };
        const onAbort = () => waiter.resolve("aborted");
        const timer = setTimeout(() => waiter.resolve("timeout"), ms);
        signal?.addEventListener("abort", onAbort, { once: true });
        set.add(waiter);
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      live = false;
      for (const timer of settling.values()) clearTimeout(timer);
      settling.clear();
      wakeAll("aborted");
      await stop();
    },
  };
}

/** How long to wait before listening again after the connection failed. */
export function reconnectDelayMs(failures: number): number {
  return Math.min(1000 * 2 ** Math.max(failures - 1, 0), 30_000);
}

/**
 * LISTEN on its own connection, outside the request pool: one per API
 * process, reconnected with backoff. The connection only listens; it
 * reads no tenant data.
 */
export function postgresScreenChangeSource(
  databaseUrl: string,
  options: { log?: (message: string, error?: unknown) => void } = {},
): ScreenChangeSource {
  return {
    start({ onChange, onUp, onDown }) {
      let stopped = false;
      let failures = 0;
      let retry: ReturnType<typeof setTimeout> | null = null;
      let client: Sql | null = null;

      const scheduleConnect = () => {
        if (stopped || retry) return;
        failures += 1;
        retry = setTimeout(() => {
          retry = null;
          void connect();
        }, reconnectDelayMs(failures));
      };

      async function connect() {
        if (stopped) return;
        const sql = createRawSqlClient(databaseUrl, {
          max: 1,
          idle_timeout: 0,
          max_lifetime: null,
          // Long-lived and otherwise silent: TCP keepalive finds a dead peer.
          keep_alive: 30,
          onnotice: () => undefined,
          onnotify: (channel, payload) => {
            if (channel === SCREENS_CHANNEL) onChange(payload);
          },
          onclose: () => {
            if (client !== sql) return;
            client = null;
            onDown();
            void sql.end({ timeout: 0 }).catch(() => undefined);
            scheduleConnect();
          },
        });
        client = sql;
        try {
          await sql.unsafe(`listen ${SCREENS_CHANNEL}`);
          if (stopped || client !== sql) return;
          failures = 0;
          onUp();
        } catch (error) {
          if (client === sql) {
            client = null;
            onDown();
            options.log?.("screen change listener failed", error);
            void sql.end({ timeout: 0 }).catch(() => undefined);
            scheduleConnect();
          }
        }
      }

      void connect();

      return async () => {
        stopped = true;
        if (retry) clearTimeout(retry);
        const sql = client;
        client = null;
        await sql?.end({ timeout: 0 }).catch(() => undefined);
      };
    },
  };
}
