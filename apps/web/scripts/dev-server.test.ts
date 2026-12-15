import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it } from "vitest";

/*
 * The cleanup of scripts/dev-server.ts (#1241), with a real runner
 * process: it starts two process groups whose leaders ignore SIGINT and
 * SIGTERM, one of which starts a grandchild in a group of its own (as
 * Playwright starts a browser). Whatever the runner is sent, none of
 * them may survive it.
 */

const helper = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "dev-server.ts",
);
const dir = mkdtempSync(path.join(tmpdir(), "dev-server-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/*
 * What a test started, recorded as soon as it is known: its runner's
 * PID and every process group the runner printed (each leader's PID is
 * its group id; the grandchild leads a group of its own). However a test
 * ends (a failed assertion, a throw, vitest's timeout), afterEach kills
 * exactly these with SIGKILL: no name, no pattern, never an id below 2
 * nor this test process's own group.
 */
const startedRunners: number[] = [];
const startedGroups: number[] = [];
const testGroup = Number(
  execFileSync("ps", ["-o", "pgid=", "-p", String(process.pid)], {
    encoding: "utf8",
  }).trim(),
);
function record(output: string) {
  for (const match of output.matchAll(
    /process group (\d+)|GRANDCHILD (\d+)/g,
  )) {
    const id = Number(match[1] ?? match[2]);
    if (!startedGroups.includes(id)) startedGroups.push(id);
  }
}
/** pid → { ppid, pgid } of every process now (one `ps` snapshot). */
function processTable(): Map<number, { ppid: number; pgid: number }> {
  const table = new Map<number, { ppid: number; pgid: number }>();
  for (const line of execFileSync("ps", ["-A", "-o", "pid=,ppid=,pgid="], {
    encoding: "utf8",
  }).split("\n")) {
    const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
    if (pid && ppid !== undefined && pgid !== undefined)
      table.set(pid, { ppid, pgid });
  }
  return table;
}
afterEach(async () => {
  const table = processTable();
  // A group only while a process is still in it; a runner only while it
  // is still this test's child (not a reused id).
  const members = new Set([...table.values()].map((row) => row.pgid));
  for (const pgid of startedGroups.splice(0))
    if (pgid > 1 && pgid !== testGroup && members.has(pgid))
      try {
        process.kill(-pgid, "SIGKILL");
      } catch {
        // Gone.
      }
  for (const pid of startedRunners.splice(0))
    if (pid > 1 && pid !== process.pid && table.get(pid)?.ppid === process.pid)
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Gone.
      }
});

const STUBBORN = `process.on("SIGTERM", () => {}); process.on("SIGINT", () => {}); setInterval(() => {}, 1000);`;
const PARENT = `
const { spawn } = require("node:child_process");
const grandchild = spawn(process.execPath, ["-e", ${JSON.stringify(STUBBORN)}], { detached: true, stdio: "ignore" });
console.log("GRANDCHILD " + grandchild.pid);
${STUBBORN}`;

function runner(after: string): string {
  const file = path.join(
    dir,
    `runner-${Math.random().toString(36).slice(2)}.ts`,
  );
  writeFileSync(
    file,
    `import { spawnGroup } from ${JSON.stringify(helper)};
const a = spawnGroup("a", process.execPath, ["-e", ${JSON.stringify(PARENT)}], { cwd: process.cwd(), stdio: "pipe" });
const b = spawnGroup("b", process.execPath, ["-e", ${JSON.stringify(STUBBORN)}], { cwd: process.cwd(), stdio: "pipe" });
while (!/GRANDCHILD (\\d+)/.test(a.output())) await new Promise((r) => setTimeout(r, 20));
console.log("GRANDCHILD " + /GRANDCHILD (\\d+)/.exec(a.output())[1]);
console.log("PIDS " + [a.pgid, b.pgid, /GRANDCHILD (\\d+)/.exec(a.output())[1]].join(" "));
${after}
setInterval(() => {}, 1000);
`,
  );
  return file;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Starts the runner, waits for its PIDs, runs `act`, returns its exit. */
async function run(
  after: string,
  act: (runner: ReturnType<typeof spawn>) => Promise<void>,
  graceMs = 3_000,
) {
  const child = spawn(process.execPath, [runner(after)], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NETRICS_DEV_STOP_GRACE_MS: String(graceMs) },
  });
  if (child.pid) startedRunners.push(child.pid);
  let out = "";
  child.stdout!.on("data", (chunk: Buffer) => {
    out += chunk.toString();
    record(out);
  });
  child.stderr!.on("data", (chunk: Buffer) => (out += chunk.toString()));
  const exited = new Promise<number | null>((resolve) =>
    child.once("exit", (code) => resolve(code)),
  );
  const started = Date.now();
  while (!/PIDS /.test(out)) {
    if (Date.now() - started > 15_000) throw new Error(out);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const pids = /PIDS ([\d ]+)/.exec(out)![1]!.trim().split(" ").map(Number);
  expect(pids.every(alive)).toBe(true);
  const at = Date.now();
  await act(child);
  const code = await exited;
  const took = Date.now() - at;
  // Reaped by init once their parents are gone: give it a moment.
  const until = Date.now() + 3_000;
  while (pids.some(alive) && Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 50));
  const survivors = pids.filter(alive);
  for (const pid of survivors) process.kill(pid, "SIGKILL");
  return { code, took, survivors };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("dev-server process groups (#1241)", () => {
  it("a second SIGINT kills every group at once, the grandchild's too", async () => {
    const result = await run(
      "",
      async (child) => {
        child.kill("SIGINT");
        await wait(300);
        child.kill("SIGINT");
      },
      10_000,
    );
    expect(result.code).toBe(130);
    // Long before the 10 s grace of the first signal ran out.
    expect(result.took).toBeLessThan(5_000);
    expect(result.survivors).toEqual([]);
  }, 30_000);

  it("SIGHUP (a closed terminal) stops every group as SIGTERM does", async () => {
    const result = await run(
      "",
      async (child) => {
        child.kill("SIGHUP");
      },
      1_000,
    );
    expect(result.code).toBe(129);
    expect(result.survivors).toEqual([]);
  }, 30_000);

  it("one SIGTERM: SIGTERM, then SIGKILL after the grace time", async () => {
    const result = await run(
      "",
      async (child) => {
        child.kill("SIGTERM");
      },
      1_000,
    );
    expect(result.code).toBe(143);
    expect(result.survivors).toEqual([]);
  }, 30_000);

  it("an uncaught error kills every group", async () => {
    const result = await run(
      `setTimeout(() => { throw new Error("boom"); }, 100);`,
      async () => {},
    );
    expect(result.code).toBe(1);
    expect(result.survivors).toEqual([]);
  }, 30_000);

  it("a normal exit kills what is left", async () => {
    const result = await run(
      `setTimeout(() => process.exit(0), 100);`,
      async () => {},
    );
    expect(result.code).toBe(0);
    expect(result.survivors).toEqual([]);
  }, 30_000);
});
