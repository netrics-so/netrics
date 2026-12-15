/**
 * Development server guard (#1227): CI otherwise runs production builds
 * only, and some failures happen in `next dev` alone. In development React
 * Flight hands a client component an element a Server Component built as a
 * lazy reference (no `props`) when its model waits on another chunk; code
 * that reads such an element directly answers 500 in development while the
 * production build renders the same page.
 *
 * Starts `next dev` on a free port (scripts/dev-server.ts: its own process
 * group, ready only once that group listens on the port, stopped at the
 * end, on failure and on SIGINT, SIGTERM or SIGHUP), requests the component gallery and its
 * frames twice each (cold, then warm), and fails on a status of 500 or more
 * or on a server error (`⨯`) in the server's output. The gallery renders
 * every @netrics/ui component, many with elements built in Server
 * Components; pages behind a session need the API and a database and are
 * covered by the e2e journeys on the production build.
 *
 * Run from the repository root after building the web app's workspace
 * dependencies: `pnpm web:dev-smoke`.
 */
import { freePort, startDevServer } from "./dev-server.ts";

const PATHS = [
  "/gallery?theme=light&locale=en",
  "/gallery?theme=dark&locale=de&wizardStep=3",
  "/gallery/page-frame",
  "/gallery/editor-frame",
];
const REQUEST_MS = 180_000;

const port = Number(process.env.NETRICS_DEV_SMOKE_PORT) || (await freePort());
// Its own process group, killed at the end and on SIGINT/SIGTERM (#1241).
const dev = startDevServer({ port });
const origin = dev.origin;

const failures: string[] = [];
try {
  await dev.ready();
  for (const round of ["cold", "warm"])
    for (const page of PATHS) {
      const response = await fetch(`${origin}${page}`, {
        signal: AbortSignal.timeout(REQUEST_MS),
        redirect: "manual",
      });
      await response.arrayBuffer();
      console.log(`${round} ${response.status} ${page}`);
      if (response.status >= 500)
        failures.push(`${page} (${round}): ${response.status}`);
    }
  // Errors React or Next logged while rendering, even where the page was
  // rescued on the client.
  for (const line of dev.serverErrors()) failures.push(`server: ${line}`);
} catch (error) {
  failures.push(String(error));
} finally {
  await dev.stop();
}

if (failures.length > 0) {
  console.error(
    `next dev failed:\n${failures.join("\n")}\n\n--- next dev output ---\n${dev.output()}`,
  );
  process.exit(1);
}
console.log("next dev renders the gallery without a server error.");
