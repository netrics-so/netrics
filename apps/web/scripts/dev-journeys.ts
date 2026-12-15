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
 * a warning annotation naming the failed journeys.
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
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
import { warmUp } from "./warm-up.ts";

const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;
console.log(`dev journeys: runner pid ${process.pid}`);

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

const failures: string[] = [];
let journeys: string[] = [];
let devOutput = "";
let recompiles: string[] = [];
let ran = false;
const base = process.env.NETRICS_DEV_JOURNEYS_OUTPUT ?? tmpdir();
mkdirSync(base, { recursive: true });
const runDir = mkdtempSync(path.join(base, "netrics-dev-journeys-"));
console.log(`dev journeys: output in ${runDir}`);
try {
  // The e2e seeds' own guard (#1094), imported at run time: it lives
  // outside this app's TypeScript project.
  const { throwawayOwnerUrl } = (await import(
    pathToFileURL(path.join(repoDir, "e2e/support/owner-db.ts")).href
  )) as { throwawayOwnerUrl: () => string };
  throwawayOwnerUrl();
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
    const mark = dev.output().length;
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
    recompiles = dev
      .output()
      .slice(mark)
      .split("\n")
      .filter((line) => /compil|reload|fast refresh/i.test(line))
      .map((line) => line.trim());
    if (code !== 0) {
      journeys = failedJourneys(report);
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

if (failures.length > 0) {
  if (process.env.GITHUB_ACTIONS)
    console.log(
      `::warning title=Dev-mode journeys failed (trial, #1260)::${
        journeys.length ? `Failed: ${journeys.join("; ")}.` : failures[0]
      }${ran ? ` Recompiles during the journeys: ${recompiles.length}.` : ""} Report: the dev-journeys-report artifact.`,
    );
  console.error(
    `next dev journeys failed:\n${failures.join("\n")}\n\n` +
      `--- next dev's compile and reload lines during the journeys ---\n${recompiles.join("\n") || "(none)"}\n\n` +
      `--- next dev output ---\n${devOutput}\n\nOutput kept in ${runDir}`,
  );
  process.exit(1);
}
rmSync(runDir, { recursive: true, force: true });
console.log(`next dev renders every area's journey (${seconds()}).`);
