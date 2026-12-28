/**
 * Processes for the development-mode checks (#1227, #1241):
 * `pnpm web:dev-smoke` (the gallery) and `pnpm web:dev-journeys` (one
 * journey per area).
 *
 * Every process a run starts goes through `spawnGroup`: a process group
 * of its own (`detached`), its PID printed, and the group known here.
 * Nothing else is ever signalled: no process is found by name or pattern.
 * Stopping kills the known groups and the groups of their descendants
 * (found by parentage at that moment, so a browser Playwright started in
 * a group of its own goes too); never the runner's own group.
 *
 * - Normal end and failure: the caller stops its groups; whatever is left
 *   is killed with SIGKILL as this process exits.
 * - SIGINT, SIGTERM or SIGHUP: SIGTERM to every group, SIGKILL to what is still
 *   there after STOP_GRACE_MS, then exit (130 or 143). A second signal
 *   meanwhile kills every group with SIGKILL at once and exits.
 * - An uncaught exception or rejection: SIGKILL to every group, exit 1.
 * - A SIGKILL of the runner itself cannot be caught: its groups stay.
 *   The runner prints each group's PID as it starts it; kill them with
 *   `kill -KILL -<pgid> …` (the minus sign: the whole group).
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const webDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const repoDir = path.resolve(webDir, "../..");

/** How long the groups get after SIGTERM before SIGKILL (env: tests). */
export const STOP_GRACE_MS =
  Number(process.env.NETRICS_DEV_STOP_GRACE_MS) || 5_000;

/** A port nothing listens on now (the system picks it). */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/** The process groups this run started and has not seen end yet. */
const groups = new Map<number, { label: string; child: ChildProcess }>();

/** This process's own group: never signalled. */
function ownGroup(): number | null {
  try {
    return Number(
      execFileSync("ps", ["-o", "pgid=", "-p", String(process.pid)], {
        encoding: "utf8",
      }).trim(),
    );
  } catch {
    return null;
  }
}

/**
 * The groups `roots` (default: every known group) plus the groups of
 * every descendant of their members, from one snapshot of the process
 * table (by parentage only).
 */
function groupsToKill(roots: Iterable<number> = groups.keys()): number[] {
  const known = new Set(roots);
  const result = new Set(known);
  let table: { pid: number; ppid: number; pgid: number }[] = [];
  try {
    table = execFileSync("ps", ["-A", "-o", "pid=,ppid=,pgid="], {
      encoding: "utf8",
    })
      .split("\n")
      .map((line) => line.trim().split(/\s+/).map(Number))
      .filter((row) => row.length === 3 && row.every(Number.isFinite))
      .map(([pid, ppid, pgid]) => ({ pid: pid!, ppid: ppid!, pgid: pgid! }));
  } catch {
    // No ps: the known groups only.
  }
  const children = new Map<number, number[]>();
  for (const row of table)
    children.set(row.ppid, [...(children.get(row.ppid) ?? []), row.pid]);
  const pgidOf = new Map(table.map((row) => [row.pid, row.pgid]));
  const queue = table.filter((row) => known.has(row.pgid)).map((r) => r.pid);
  const seen = new Set<number>();
  while (queue.length > 0) {
    const pid = queue.pop()!;
    if (seen.has(pid)) continue;
    seen.add(pid);
    const pgid = pgidOf.get(pid);
    if (pgid !== undefined) result.add(pgid);
    queue.push(...(children.get(pid) ?? []));
  }
  const own = ownGroup();
  return [...result].filter((pgid) => pgid > 1 && pgid !== own);
}

function signalGroups(pgids: number[], signal: NodeJS.Signals) {
  for (const pgid of pgids) {
    try {
      process.kill(-pgid, signal);
    } catch {
      // Already gone.
    }
  }
}

function alive(pgid: number): boolean {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
}

/** SIGTERM to every group, SIGKILL after `graceMs` to what is left. */
export async function stopAllGroups(graceMs = STOP_GRACE_MS): Promise<void> {
  const pgids = groupsToKill();
  signalGroups(pgids, "SIGTERM");
  const until = Date.now() + graceMs;
  while (pgids.some(alive) && Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 100));
  signalGroups(pgids.filter(alive), "SIGKILL");
  groups.clear();
}

/** SIGKILL to every group at once (synchronous: safe in `exit`). */
export function killAllGroups() {
  if (groups.size === 0) return;
  signalGroups(groupsToKill(), "SIGKILL");
  groups.clear();
}

let installed = false;
let signals = 0;
/** The stop signal received, if any: no group starts after it. */
let stopping: NodeJS.Signals | null = null;
/**
 * The handlers above, installed once. `spawnGroup` installs them with
 * the first group; a runner that must answer a signal before it starts
 * one (with no group, the handler only exits) calls this first.
 */
export function installHandlers() {
  if (installed) return;
  installed = true;
  // SIGHUP: the terminal was closed.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    // `on`, not `once`: a second signal must find a handler too.
    process.on(signal, () => {
      signals += 1;
      stopping ??= signal;
      const code = { SIGINT: 130, SIGHUP: 129, SIGTERM: 143 }[signal];
      if (signals > 1) {
        console.error(`${signal} again: killing every process group now.`);
        killAllGroups();
        process.exit(code);
      }
      console.error(`${signal}: stopping every process group.`);
      void stopAllGroups().then(() => process.exit(code));
    });
  const crash = (error: unknown) => {
    console.error(error);
    killAllGroups();
    process.exit(1);
  };
  process.on("uncaughtException", crash);
  process.on("unhandledRejection", crash);
  process.on("exit", killAllGroups);
}

export type Group = {
  child: ChildProcess;
  /** The group's id (the leader's PID). */
  pgid: number;
  /** Everything it printed so far (`stdio: "pipe"`). */
  output(): string;
  /** The same, line by line, each with the time it arrived (ms epoch). */
  lines(): { at: number; text: string }[];
  /** Whether the leader has exited. */
  exited(): boolean;
  /** SIGTERM to the group, SIGKILL after the grace time. */
  stop(graceMs?: number): Promise<void>;
};

/**
 * Starts `command` as the leader of a process group of its own and
 * prints its PID. `stdio: "pipe"` keeps its output (also echoed when
 * `echo` is set); "inherit" passes it through.
 */
export function spawnGroup(
  label: string,
  command: string,
  args: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    stdio: "inherit" | "pipe";
  },
): Group {
  installHandlers();
  if (stopping) throw new Error(`${label} not started: stopping (${stopping})`);
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    stdio: options.stdio === "pipe" ? ["ignore", "pipe", "pipe"] : "inherit",
    detached: true,
  });
  const pgid = child.pid;
  if (!pgid) throw new Error(`${label} did not start`);
  groups.set(pgid, { label, child });
  console.log(`${label}: process group ${pgid}`);
  let output = "";
  const lines: { at: number; text: string }[] = [];
  const partial = { stdout: "", stderr: "" };
  for (const stream of ["stdout", "stderr"] as const)
    child[stream]?.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      const parts = (partial[stream] + text).split("\n");
      partial[stream] = parts.pop() ?? "";
      const at = Date.now();
      for (const line of parts) lines.push({ at, text: line });
    });
  return {
    child,
    pgid,
    output: () => output,
    lines: () => lines,
    exited: () => child.exitCode !== null || child.signalCode !== null,
    async stop(graceMs = STOP_GRACE_MS) {
      if (!groups.has(pgid)) return;
      // The group and its descendants' groups (a browser Playwright
      // started in a group of its own), found while the leader lives.
      const pgids = groupsToKill([pgid]);
      signalGroups(pgids, "SIGTERM");
      const until = Date.now() + graceMs;
      while (pgids.some(alive) && Date.now() < until)
        await new Promise((resolve) => setTimeout(resolve, 100));
      signalGroups(pgids.filter(alive), "SIGKILL");
      groups.delete(pgid);
    },
  };
}

/**
 * The PIDs listening on TCP `port`: `ss` on Linux (iproute2, on every CI
 * runner; lsof is not), `lsof` elsewhere (macOS). Own processes need no
 * privileges in either. Empty when nothing listens.
 */
function listeningPids(port: number): string[] {
  try {
    if (process.platform === "linux")
      return [
        ...execFileSync("ss", ["-Hltnp", `sport = :${port}`], {
          encoding: "utf8",
        }).matchAll(/pid=(\d+)/g),
      ].map((match) => match[1]!);
    return execFileSync(
      "lsof",
      ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"],
      { encoding: "utf8" },
    )
      .split("\n")
      .filter(Boolean);
  } catch {
    return []; // lsof exits 1 when nothing listens.
  }
}

/**
 * Whether a process of group `pgid` listens on TCP `port`: the server
 * answering there is the one this run started, not another app that
 * holds the port.
 */
export function ownsPort(port: number, pgid: number): boolean {
  const pids = listeningPids(port);
  return pids.some((pid) => {
    try {
      return (
        Number(
          execFileSync("ps", ["-o", "pgid=", "-p", pid], {
            encoding: "utf8",
          }).trim(),
        ) === pgid
      );
    } catch {
      return false;
    }
  });
}

/**
 * Waits until `url` answers OK and a process of `group` listens on
 * `port`; throws when the group's leader exits first or after `ms`.
 */
export async function waitForOwnServer(
  label: string,
  group: Group,
  port: number,
  url: string,
  ms = 120_000,
): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (group.exited())
      throw new Error(
        `${label} exited before it was ready:\n${group.output()}`,
      );
    let ok = false;
    try {
      ok = (await fetch(url)).ok;
    } catch {
      // Not listening yet.
    }
    if (ok && ownsPort(port, group.pgid) && !group.exited()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `${label} was not ready on port ${port} within ${ms / 1000} s`,
  );
}

export type DevServer = Group & {
  origin: string;
  /** The lines of a server error (`⨯`) React or Next logged so far. */
  serverErrors(): string[];
  /** Waits until this run's next dev answers on its port. */
  ready(ms?: number): Promise<void>;
};

/** `next dev` on `port` (it starts a server process of its own). */
export function startDevServer({
  port,
  host = "127.0.0.1",
  env = {},
}: {
  port: number;
  /** The host of `origin`; next dev listens on every interface. */
  host?: string;
  env?: Record<string, string>;
}): DevServer {
  const group = spawnGroup(
    "next dev",
    process.execPath,
    [
      path.join(webDir, "node_modules/next/dist/bin/next"),
      "dev",
      "--port",
      String(port),
    ],
    {
      cwd: webDir,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...env },
      stdio: "pipe",
    },
  );
  const origin = `http://${host}:${port}`;
  return {
    ...group,
    origin,
    serverErrors: () =>
      group
        .output()
        .split("\n")
        .filter((line) => line.includes("⨯"))
        .map((line) => line.trim()),
    ready: (ms) =>
      waitForOwnServer("next dev", group, port, `${origin}/healthz`, ms),
  };
}
