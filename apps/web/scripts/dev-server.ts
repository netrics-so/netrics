/**
 * `next dev` for the development-mode checks (#1227, #1241):
 * `pnpm web:dev-smoke` (the gallery) and `pnpm web:dev-journeys` (one
 * journey per area). The server runs in a process group of its own, its
 * output kept; stopping it kills that group only, never another process
 * of the machine. Every group started here is also killed when this
 * process is interrupted or terminated (Ctrl-C, a cancelled CI job) and
 * when it exits.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const webDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const repoDir = path.resolve(webDir, "../..");

/** A port nothing listens on now. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/**
 * The process groups this process started and has not stopped yet, each
 * with the signal its leader gets first to clean up after itself (none:
 * the group is killed at once).
 */
const groups = new Map<
  number,
  { child: ChildProcess; first?: NodeJS.Signals }
>();
function killGroup(pid: number) {
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // Already gone.
  }
}
/** Lets every leader that asked for it clean up (10 s at most), then kills every group. */
async function stopAll() {
  const leaders = [...groups.values()].filter(
    ({ child, first }) => first && child.exitCode === null,
  );
  await Promise.all(
    leaders.map(
      ({ child, first }) =>
        new Promise<void>((resolve) => {
          const done = setTimeout(resolve, 10_000);
          child.once("exit", () => {
            clearTimeout(done);
            resolve();
          });
          child.kill(first);
        }),
    ),
  );
  for (const pid of groups.keys()) killGroup(pid);
  groups.clear();
}
let hooked = false;
function stopAllOnExit() {
  if (hooked) return;
  hooked = true;
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      void stopAll().then(() => process.exit(signal === "SIGINT" ? 130 : 143));
    });
  process.once("exit", () => {
    for (const pid of groups.keys()) killGroup(pid);
  });
}

/**
 * Starts `command` in a process group of its own (`detached`), which this
 * process kills when it is interrupted, terminated or exits. `first`: the
 * signal the leader gets before that, to clean up what it started
 * outside its group (Playwright stops its web servers at SIGINT). Answers
 * the child and `stop`, which kills the group now (idempotent).
 */
export function spawnGroup(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    stdio: "inherit" | "pipe";
    first?: NodeJS.Signals;
  },
): { child: ChildProcess; stop(): void } {
  stopAllOnExit();
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    stdio: options.stdio === "pipe" ? ["ignore", "pipe", "pipe"] : "inherit",
    detached: true,
  });
  const pid = child.pid;
  if (pid) groups.set(pid, { child, first: options.first });
  return {
    child,
    stop() {
      if (pid && groups.delete(pid)) killGroup(pid);
    },
  };
}

export type DevServer = {
  origin: string;
  child: ChildProcess;
  /** Everything the server printed so far. */
  output(): string;
  /** The lines of a server error (`⨯`) React or Next logged so far. */
  serverErrors(): string[];
  /** Waits for /healthz, or throws after `ms`. */
  ready(ms?: number): Promise<void>;
  /** Kills the server's process group (idempotent). */
  stop(): void;
};

/** `next dev` on `port` (next dev starts a server process of its own). */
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
  let output = "";
  const { child, stop } = spawnGroup(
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
  child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const origin = `http://${host}:${port}`;
  return {
    origin,
    child,
    output: () => output,
    serverErrors: () =>
      output
        .split("\n")
        .filter((line) => line.includes("⨯"))
        .map((line) => line.trim()),
    async ready(ms = 120_000) {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        if (child.exitCode !== null) throw new Error("next dev exited early");
        try {
          const response = await fetch(`${origin}/healthz`);
          if (response.ok) return;
        } catch {
          // Not listening yet.
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      throw new Error(`next dev was not ready within ${ms / 1000} s`);
    },
    stop,
  };
}
