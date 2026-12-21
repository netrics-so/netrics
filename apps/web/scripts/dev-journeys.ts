/**
 * One journey per area against `next dev` (#1241). CI otherwise renders
 * production builds only, and some crashes happen in development alone
 * (#1227). `pnpm web:dev-smoke` covers the gallery; this covers pages
 * behind a session, which need the API and a migrated database. In CI it
 * runs on trial, not blocking (#1260).
 *
 * It never attaches to anything it did not start:
 * - Database: refused unless DATABASE_URL and DATABASE_MIGRATION_URL
 *   name the same database and that name marks it as throwaway
 *   (`netrics_dev`, `netrics_e2e…`, `netrics_test…`, `netrics_s<n>…`;
 *   e2e/support/owner-db.ts): the journeys create accounts, workspaces
 *   and a project. Limit: only the name is checked, not the host: a
 *   remote database with such a name passes.
 * - Ports: two free ports picked now, one for the built API and one for
 *   next dev, both started here; their URLs go to both servers and to
 *   Playwright (NETRICS_E2E_WEB_PORT, NETRICS_E2E_API_PORT and the
 *   servers' BETTER_AUTH_URL, WEB_ORIGIN, NETRICS_API_URL, overriding
 *   any set). Playwright starts no server (playwright.dev.config.ts).
 * - Ready means: the health URL answers, a process of the server's own
 *   group listens on its port (ss on Linux, lsof elsewhere), and the
 *   server has not exited. Limit: on macOS a foreign process bound to
 *   the same port on one specific address (127.0.0.1) can sit beside
 *   ours on the wildcard address and answer the health URL while ours
 *   listens too; the free port picked just before makes that unlikely.
 *
 * Before the journeys, a warm-up (scripts/warm-up.ts) requests every
 * route they open, signed in, and waits until next dev is quiet, so no
 * journey races a first compile; a route answering 500 fails it by name.
 *
 * Then it runs playwright.dev.config.ts (e2e/dev-mode: Build, Data,
 * Admin) with its output in a folder of this run outside the repository
 * (next dev watches the workspace root), printed at start and removed on
 * success. It fails when a journey fails (an HTTP 5xx, a page error,
 * Next's error overlay, an error boundary), when a server exited during
 * the run, or when next dev logged a server error (`⨯`). It always says
 * how often next dev recompiled while the journeys ran and whether
 * next dev rewrote apps/web/next-env.d.ts or tsconfig.json, and when;
 * on a failure it lists those lines. In GitHub Actions a failure is also
 * a warning annotation naming the failed journeys. It prints
 * `dev-journeys: start` first and, on every way out (a signal and a crash
 * included), one last line `dev-journeys: result=clean|failed|aborted …`
 * for the trial's count (#1260).
 *
 * Every process runs in a process group of its own, printed at start and
 * killed at the end, on failure, on SIGINT, SIGTERM or SIGHUP (a second
 * signal: SIGKILL at once) and on an uncaught error
 * (scripts/dev-server.ts). After a SIGKILL of this script:
 * `kill -KILL -<pgid>` for each printed group.
 *
 * Run from the repository root after `pnpm build` and `pnpm db:migrate`
 * of that database: `pnpm web:dev-journeys`. Extra arguments go to
 * `playwright test`. NETRICS_DEV_JOURNEYS_OUTPUT: the folder the run's
 * own folder is made in (default: the system's temp folder).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  writeSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  freePort,
  repoDir,
  spawnGroup,
  startDevServer,
  waitForOwnServer,
  webDir,
} from "./dev-server.ts";
import {
  diffSnapshots,
  groupChanges,
  snapshot,
  type Change,
} from "./tree-snapshot.ts";
import { warmUp } from "./warm-up.ts";

const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;
console.log(`dev journeys: runner pid ${process.pid}`);
console.log("dev-journeys: start");

/** The files next dev may rewrite, with a hash of their content now. */
const WATCHED = ["next-env.d.ts", "tsconfig.json"];
const fingerprint = () =>
  WATCHED.map((file) => {
    try {
      return createHash("sha1")
        .update(readFileSync(path.join(webDir, file)))
        .digest("hex");
    } catch {
      return "missing";
    }
  });
const rewrites: string[] = [];
let last = fingerprint();
/** Notes which watched file changed since the last stage. */
function stage(name: string) {
  const now = fingerprint();
  WATCHED.forEach((file, index) => {
    if (now[index] !== last[index])
      rewrites.push(`apps/web/${file} rewritten before "${name}"`);
  });
  last = now;
}

/** The titles of the tests that did not pass, from Playwright's JSON report. */
function failedJourneys(file: string): string[] {
  type Suite = {
    title: string;
    specs?: { title: string; ok: boolean }[];
    suites?: Suite[];
  };
  try {
    const report = JSON.parse(readFileSync(file, "utf8")) as {
      suites: Suite[];
    };
    const failed: string[] = [];
    const walk = (suite: Suite) => {
      for (const spec of suite.specs ?? [])
        if (!spec.ok) failed.push(spec.title);
      for (const inner of suite.suites ?? []) walk(inner);
    };
    report.suites.forEach(walk);
    return failed;
  } catch {
    return [];
  }
}

/*
 * Diagnostics for the reload loop (#1260): next dev recompiles over and
 * over while the journeys run and every page reloads until the journeys
 * time out. What triggers it is not known; a run records what it can see:
 * - whether next dev started on an existing apps/web/.next/dev (a stale
 *   one stopped a loop locally when deleted; CI's dev smoke check runs
 *   next dev just before and leaves one);
 * - every file of the repository written while the journeys ran
 *   (tree-snapshot.ts; next dev watches the whole workspace root);
 * - what next dev's HMR socket told each page and why each page reloaded
 *   (e2e/dev-mode/dev-check.ts writes it to the run's folder);
 * - one timeline of those with next dev's compile lines.
 * A short summary is printed on every run, the whole of it on a failure
 * (and in diagnostics.txt of the run's folder, kept on a failure).
 */
const devDir = path.join(webDir, ".next/dev");
/** How apps/web/.next/dev looked before next dev started. */
function devDirState(): string {
  if (!existsSync(devDir)) return "absent";
  let entries: string[] = [];
  try {
    entries = readdirSync(devDir).sort();
  } catch {
    // Unreadable: the folder's own time says what it can.
  }
  // The newest of the folder and its entries: a folder's own time moves
  // only when an entry is added or removed, not when one is rewritten.
  const newest = Math.max(
    ...[devDir, ...entries.map((entry) => path.join(devDir, entry))].map(
      (file) => {
        try {
          return statSync(file).mtimeMs;
        } catch {
          return 0;
        }
      },
    ),
  );
  const age = Math.round((Date.now() - newest) / 60_000);
  return `present (newest entry written ${age} min ago; ${entries.join(", ") || "empty"})`;
}

type HmrRecord = { at: number; url: string; type: string; detail: string };
function hmrRecords(dir: string): HmrRecord[] {
  const folder = path.join(dir, "hmr");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .flatMap((file) =>
      readFileSync(path.join(folder, file), "utf8").split("\n").filter(Boolean),
    )
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as HmrRecord];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.at - b.at);
}

/** Counts of `values`, most first, as `value ×n`. */
function tally(values: string[], limit = 15): string[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, n]) => `${value} ×${n}`);
}

const NEXT_DIR = "apps/web/.next/";
/** Files listed one by one in the timeline (outside apps/web/.next). */
const OUTSIDE_LISTED = 200;
/** Paths under apps/web/.next listed as a sample. */
const INSIDE_SAMPLE = 20;

/**
 * The summary (always printed), the detail (on a failure) and the full
 * detail with every changed file (diagnostics.txt). The timeline keeps
 * every compile line and every HMR message and reload; files outside
 * apps/web/.next (the suspects) are listed one by one (capped, the cap
 * named); files under it are one line per folder (count, first and last
 * write), so cache writes cannot crowd out the rest.
 */
function diagnose(input: {
  devDirBefore: string;
  from: number;
  compiles: { at: number; text: string }[];
  changes: Change[];
  hmr: HmrRecord[];
}): { summary: string[]; detail: string; full: string } {
  const { devDirBefore, from, compiles, changes, hmr } = input;
  const outside = changes.filter((c) => !c.path.startsWith(NEXT_DIR));
  const inside = changes.filter((c) => c.path.startsWith(NEXT_DIR));
  const documents = hmr.filter((r) => r.type === "document load").length;
  const reloads = hmr.filter((r) => /^client: .*reload/.test(r.type));
  const summary = [
    `apps/web/.next/dev before next dev started: ${devDirBefore}`,
    `files written in the repository while the journeys ran: ${changes.length} (${outside.length} outside apps/web/.next)`,
    `HMR: ${hmr.filter((r) => r.type !== "document load").length} messages, ${documents} document loads, ${reloads.length} reloads the client announced`,
  ];
  const t = (at: number) => `+${((at - from) / 1000).toFixed(1)} s`;
  // Under apps/web/.next: per folder (its first three levels below it).
  const folders = new Map<
    string,
    { count: number; first: number; last: number }
  >();
  for (const change of inside) {
    const segments = change.path.split("/");
    // apps/web/.next/dev/cache/turbopack: its first three levels; a file
    // nearer the top stands under its own folder.
    const key = segments.slice(0, Math.min(6, segments.length - 1)).join("/");
    const at = change.mtimeMs ?? from;
    const folder = folders.get(key) ?? { count: 0, first: at, last: at };
    folder.count += 1;
    folder.first = Math.min(folder.first, at);
    folder.last = Math.max(folder.last, at);
    folders.set(key, folder);
  }
  const listed = outside
    .filter((c) => c.mtimeMs === undefined || c.mtimeMs >= from)
    .slice(0, OUTSIDE_LISTED);
  const unlisted = outside.length - listed.length;
  const timeline = [
    ...compiles.map((line) => ({
      at: line.at,
      text: `next dev: ${line.text}`,
    })),
    ...hmr
      .filter((r) => !["built", "building", "sync"].includes(r.type))
      .map((r) => ({
        at: r.at,
        text: `page ${r.url}: ${r.type}${r.detail ? ` ${r.detail}` : ""}`,
      })),
    ...listed.map((c) => ({
      at: c.mtimeMs ?? from,
      text: `file ${c.kind}: ${c.path}`,
    })),
    ...[...folders].map(([key, f]) => ({
      at: f.first,
      text: `files under ${key}/: ${f.count} written, the last at ${t(f.last)}`,
    })),
  ]
    .sort((a, b) => a.at - b.at)
    .map((entry) => `${t(entry.at)} ${entry.text.slice(0, 400)}`);
  if (unlisted > 0)
    timeline.push(
      `(${unlisted} more files outside apps/web/.next not listed here; all are in diagnostics.txt)`,
    );
  const orNone = (lines: string[]) => (lines.length ? lines : ["(none)"]);
  const reasons = hmr
    .filter((r) => r.type === "reloadPage" || r.type.startsWith("client:"))
    .map((r) => `${r.type} ${r.detail}`.slice(0, 400));
  const updates = hmr
    .filter((r) => r.type === "turbopack-message")
    .map((r) => r.detail.slice(0, 400));
  const sample = inside
    .slice(0, INSIDE_SAMPLE)
    .map((c) => `${c.kind}: ${c.path}`);
  if (inside.length > INSIDE_SAMPLE)
    sample.push(
      `(${inside.length - INSIDE_SAMPLE} more; all in diagnostics.txt)`,
    );
  const detail = [
    ...summary,
    "",
    "--- files written in the repository during the journeys (by folder) ---",
    ...orNone(groupChanges(changes)),
    "",
    `--- outside apps/web/.next, each (first ${OUTSIDE_LISTED}) ---`,
    ...orNone(
      outside.slice(0, OUTSIDE_LISTED).map((c) => `${c.kind}: ${c.path}`),
    ),
    ...(outside.length > OUTSIDE_LISTED
      ? [`(${outside.length - OUTSIDE_LISTED} more; all in diagnostics.txt)`]
      : []),
    "",
    `--- under apps/web/.next, a sample (first ${INSIDE_SAMPLE}) ---`,
    ...orNone(sample),
    "",
    "--- HMR messages by type ---",
    ...orNone(tally(hmr.map((r) => r.type))),
    "",
    "--- why pages reloaded (reloadPage reasons, the client's reload events) ---",
    ...orNone(tally(reasons)),
    "",
    "--- what Turbopack's updates named ---",
    ...orNone(tally(updates)),
    "",
    "--- timeline from the journeys' start (every compile line and HMR message) ---",
    ...orNone(timeline),
  ].join("\n");
  const full = [
    detail,
    "",
    "--- every file written in the repository during the journeys ---",
    ...orNone(
      changes.map(
        (c) =>
          `${c.mtimeMs === undefined ? "" : `${t(c.mtimeMs)} `}${c.kind}: ${c.path}`,
      ),
    ),
  ].join("\n");
  return { summary, detail, full };
}

/*
 * One result line on every way out, so the trial (#1260) is counted by a
 * search of the logs: `dev-journeys: result=clean|failed|aborted …`.
 * Only result=clean is a clean run. `aborted`: the script was stopped (a
 * signal: the step's timeout, a cancel) or crashed before it decided.
 */
const outcome = {
  stage: "setup" as "setup" | "journeys" | "done",
  recompiles: (): number | null => null,
  failedJourneys: null as number | null,
  documents: null as number | null,
  outsideWrites: null as number | null,
  printed: false,
};
function resultLine(result: "clean" | "failed" | "aborted"): string {
  const value = (n: number | null) => (n === null ? "unknown" : String(n));
  return `dev-journeys: result=${result} stage=${outcome.stage} recompiles=${value(outcome.recompiles())} failed_journeys=${value(outcome.failedJourneys)} document_loads=${value(outcome.documents)} writes_outside_next=${value(outcome.outsideWrites)}`;
}
let signalled: string | null = null;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  // Beside dev-server's own handler, which stops the groups and exits.
  process.on(signal, () => (signalled ??= signal));
function printResult(wanted: "clean" | "failed" | "aborted") {
  if (outcome.printed) return;
  outcome.printed = true;
  // Stopped from outside: whatever the journeys did after that is no run.
  const result = signalled ? "aborted" : wanted;
  if (signalled) outcome.failedJourneys = null; // Killed, not judged.
  // Synchronous: also from the exit handler.
  writeSync(
    1,
    `${resultLine(result)}${signalled ? ` signal=${signalled}` : ""}\n`,
  );
}
// Registered after dev-server's own handlers would be too late for an
// early crash; `exit` runs on every way out, signals included (their
// handlers end with process.exit).
process.on("exit", () => printResult("aborted"));

const failures: string[] = [];
let diagnosis: { summary: string[]; detail: string; full: string } | null =
  null;
let journeys: string[] = [];
let devOutput = "";
let recompiles: string[] = [];
let ran = false;
// The e2e seeds' own guard (#1094), imported at run time: it lives
// outside this app's TypeScript project. Before the run's folder is
// made, so a refused run leaves nothing behind.
try {
  const { throwawayOwnerUrl } = (await import(
    pathToFileURL(path.join(repoDir, "e2e/support/owner-db.ts")).href
  )) as { throwawayOwnerUrl: () => string };
  throwawayOwnerUrl();
} catch (error) {
  console.error(`next dev journeys failed:\n${String(error)}`);
  printResult("failed");
  process.exit(1);
}
const base = process.env.NETRICS_DEV_JOURNEYS_OUTPUT ?? tmpdir();
mkdirSync(base, { recursive: true });
const runDir = mkdtempSync(path.join(base, "netrics-dev-journeys-"));
console.log(`dev journeys: output in ${runDir}`);
try {
  const apiPort = await freePort();
  let webPort = await freePort();
  while (webPort === apiPort) webPort = await freePort();
  const api = `http://localhost:${apiPort}`;
  const web = `http://localhost:${webPort}`;
  const ports = {
    NETRICS_E2E_WEB_PORT: String(webPort),
    NETRICS_E2E_API_PORT: String(apiPort),
    BETTER_AUTH_URL: api,
    WEB_ORIGIN: web,
    NETRICS_API_URL: api,
  };

  const server = spawnGroup(
    "API",
    process.execPath,
    [path.join(repoDir, "apps/server/dist/index.js")],
    {
      cwd: repoDir,
      env: { ...process.env, ...ports, PORT: String(apiPort) },
      stdio: "pipe",
    },
  );
  const devDirBefore = devDirState();
  console.log(`apps/web/.next/dev before next dev starts: ${devDirBefore}`);
  const dev = startDevServer({ port: webPort, host: "localhost", env: ports });
  try {
    await waitForOwnServer("API", server, apiPort, `${api}/health/live`);
    await dev.ready();
    stage("ready");
    console.log(`API on ${api}, next dev on ${web}, ready after ${seconds()}`);
    const took = await warmUp(web, dev.output);
    stage("warm-up");
    console.log(`warm-up done after ${seconds()}:\n  ${took.join("\n  ")}`);

    ran = true;
    const treeBefore = snapshot(repoDir);
    const from = Date.now();
    outcome.stage = "journeys";
    outcome.recompiles = () =>
      dev
        .lines()
        .filter(
          (line) =>
            line.at >= from && /compil|reload|fast refresh/i.test(line.text),
        ).length;
    const report = path.join(runDir, "results.json");
    const playwright = spawnGroup(
      "Playwright",
      process.execPath,
      [
        path.join(repoDir, "node_modules/@playwright/test/cli.js"),
        "test",
        "--config",
        "playwright.dev.config.ts",
        ...process.argv.slice(2),
      ],
      {
        cwd: repoDir,
        env: {
          ...process.env,
          ...ports,
          NETRICS_DEV_JOURNEYS_RUN: "1",
          NETRICS_DEV_JOURNEYS_RUN_DIR: runDir,
        },
        stdio: "inherit",
      },
    );
    const code = await new Promise<number>((resolve) =>
      playwright.child.once("exit", (exitCode) => resolve(exitCode ?? 1)),
    );
    await playwright.stop();
    stage("the journeys' end");
    const changes = diffSnapshots(treeBefore, snapshot(repoDir));
    const compiles = dev
      .lines()
      .filter((line) => line.at >= from)
      .filter((line) => /compil|reload|fast refresh/i.test(line.text))
      .map((line) => ({ at: line.at, text: line.text.trim() }));
    recompiles = compiles.map((line) => line.text);
    const hmr = hmrRecords(runDir);
    diagnosis = diagnose({ devDirBefore, from, compiles, changes, hmr });
    outcome.documents = hmr.filter((r) => r.type === "document load").length;
    outcome.outsideWrites = changes.filter(
      (c) => !c.path.startsWith(NEXT_DIR),
    ).length;
    outcome.failedJourneys = 0;
    if (code !== 0) {
      journeys = failedJourneys(report);
      outcome.failedJourneys = journeys.length;
      failures.push(
        `the journeys failed (exit code ${code})${journeys.length ? `: ${journeys.join("; ")}` : ""}`,
      );
    }
    for (const [label, group] of [
      ["API", server],
      ["next dev", dev],
    ] as const)
      if (group.exited()) failures.push(`${label} exited during the run`);
    // Errors React or Next logged while rendering, even where the page
    // was rescued on the client.
    for (const line of dev.serverErrors()) failures.push(`server: ${line}`);
  } finally {
    devOutput = dev.output();
    await Promise.all([dev.stop(), server.stop()]);
  }
} catch (error) {
  failures.push(String(error));
}

if (ran)
  console.log(
    `next dev recompiled ${recompiles.length} times while the journeys ran.`,
  );
for (const line of rewrites) console.log(line);
for (const line of diagnosis?.summary ?? []) console.log(line);

if (failures.length > 0) {
  if (process.env.GITHUB_ACTIONS)
    console.log(
      `::warning title=Dev-mode journeys failed (trial, #1260)::${
        journeys.length ? `Failed: ${journeys.join("; ")}.` : failures[0]
      }${ran ? ` Recompiles during the journeys: ${recompiles.length}.` : ""} Report: the dev-journeys-report artifact.`,
    );
  if (diagnosis)
    writeFileSync(path.join(runDir, "diagnostics.txt"), diagnosis.full);
  console.error(
    `next dev journeys failed:\n${failures.join("\n")}\n\n` +
      `--- next dev's compile and reload lines during the journeys ---\n${recompiles.join("\n") || "(none)"}\n\n` +
      (diagnosis ? `${diagnosis.detail}\n\n` : "") +
      `--- next dev output ---\n${devOutput}\n\nOutput kept in ${runDir}`,
  );
  if (outcome.stage === "journeys" && !signalled) outcome.stage = "done";
  printResult("failed");
  process.exit(1);
}
rmSync(runDir, { recursive: true, force: true });
console.log(`next dev renders every area's journey (${seconds()}).`);
outcome.stage = "done";
printResult("clean");
