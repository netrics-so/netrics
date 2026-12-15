/**
 * One journey per area against `next dev` (#1241). CI otherwise renders
 * production builds only, and some crashes happen in development alone
 * (#1227: React Flight hands a client component a lazy element there).
 * `pnpm web:dev-smoke` covers the gallery; this covers pages behind a
 * session, which need the API and a migrated database.
 *
 * Starts `next dev` on the journeys' web port (NETRICS_E2E_WEB_PORT,
 * default 3000), runs the Playwright project in playwright.dev.config.ts
 * (e2e/dev-mode: Build, Data, Admin; its config starts the built API),
 * and fails when a journey fails (an HTTP 5xx, Next's error overlay, an
 * error boundary) or when the server logged an error (`⨯`). next dev and
 * Playwright each run in a process group of their own, killed at the end
 * and on SIGINT or SIGTERM (scripts/dev-server.ts); Playwright gets a
 * SIGINT first, so that it stops the API it started.
 *
 * Run from the repository root after `pnpm build` and `pnpm db:migrate`,
 * with the e2e environment (DATABASE_URL and the rest, as `pnpm e2e`):
 * `pnpm web:dev-journeys`. Extra arguments go to `playwright test`.
 */
import path from "node:path";

import { repoDir, spawnGroup, startDevServer } from "./dev-server.ts";

const webPort = Number(process.env.NETRICS_E2E_WEB_PORT ?? 3000);
const apiPort = Number(process.env.NETRICS_E2E_API_PORT ?? 3001);
const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;

const dev = startDevServer({
  port: webPort,
  host: "localhost",
  env: {
    NETRICS_API_URL:
      process.env.NETRICS_API_URL ?? `http://localhost:${apiPort}`,
  },
});

const failures: string[] = [];
try {
  await dev.ready();
  console.log(`next dev ready on ${dev.origin} after ${seconds()}`);
  const playwright = spawnGroup(
    process.execPath,
    [
      path.join(repoDir, "node_modules/@playwright/test/cli.js"),
      "test",
      "--config",
      "playwright.dev.config.ts",
      ...process.argv.slice(2),
    ],
    // At SIGINT, Playwright stops the API it started (its own group).
    { cwd: repoDir, stdio: "inherit", first: "SIGINT" },
  );
  const code = await new Promise<number>((resolve) =>
    playwright.child.once("exit", (exitCode) => resolve(exitCode ?? 1)),
  );
  playwright.stop();
  if (code !== 0) failures.push(`the journeys failed (exit code ${code})`);
  // Errors React or Next logged while rendering, even where the page was
  // rescued on the client.
  for (const line of dev.serverErrors()) failures.push(`server: ${line}`);
} catch (error) {
  failures.push(String(error));
} finally {
  dev.stop();
}

if (failures.length > 0) {
  console.error(
    `next dev failed:\n${failures.join("\n")}\n\n--- next dev output ---\n${dev.output()}`,
  );
  process.exit(1);
}
console.log(`next dev renders every area's journey (${seconds()}).`);
