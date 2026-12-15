/**
 * One journey per area against `next dev` (#1241). CI otherwise renders
 * production builds only, and some crashes happen in development alone
 * (#1227). `pnpm web:dev-smoke` covers the gallery; this covers pages
 * behind a session, which need the API and a migrated database.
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
 * Then it runs playwright.dev.config.ts (e2e/dev-mode: Build, Data,
 * Admin) and fails when a journey fails (an HTTP 5xx, a page error,
 * Next's error overlay, an error boundary), when a server exited during
 * the run, or when next dev logged a server error (`⨯`).
 *
 * Every process runs in a process group of its own, printed at start and
 * killed at the end, on failure, on SIGINT, SIGTERM or SIGHUP (a second signal:
 * SIGKILL at once) and on an uncaught error (scripts/dev-server.ts).
 * After a SIGKILL of this script: `kill -KILL -<pgid>` for each printed
 * group.
 *
 * Run from the repository root after `pnpm build` and `pnpm db:migrate`
 * of that database: `pnpm web:dev-journeys`. Extra arguments go to
 * `playwright test`.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  freePort,
  repoDir,
  spawnGroup,
  startDevServer,
  waitForOwnServer,
} from "./dev-server.ts";

const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;
console.log(`dev journeys: runner pid ${process.pid}`);

const failures: string[] = [];
let devOutput = "";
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
    console.log(`API on ${api}, next dev on ${web}, ready after ${seconds()}`);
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
        env: { ...process.env, ...ports, NETRICS_DEV_JOURNEYS_RUN: "1" },
        stdio: "inherit",
      },
    );
    const code = await new Promise<number>((resolve) =>
      playwright.child.once("exit", (exitCode) => resolve(exitCode ?? 1)),
    );
    await playwright.stop();
    if (code !== 0) failures.push(`the journeys failed (exit code ${code})`);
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

if (failures.length > 0) {
  console.error(
    `next dev journeys failed:\n${failures.join("\n")}\n\n--- next dev output ---\n${devOutput}`,
  );
  process.exit(1);
}
console.log(`next dev renders every area's journey (${seconds()}).`);
