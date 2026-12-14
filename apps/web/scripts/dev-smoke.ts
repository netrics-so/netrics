/**
 * Development server guard (#1227): CI otherwise runs production builds
 * only, and some failures happen in `next dev` alone. In development React
 * Flight hands a client component an element a Server Component built as a
 * lazy reference (no `props`) when its model waits on another chunk; code
 * that reads such an element directly answers 500 in development while the
 * production build renders the same page.
 *
 * Starts `next dev` on a free port, requests the component gallery and its
 * frames twice each (cold, then warm), and fails on a status of 500 or more
 * or on a server error (`⨯`) in the server's output. The gallery renders
 * every @netrics/ui component, many with elements built in Server
 * Components; pages behind a session need the API and a database and are
 * covered by the e2e journeys on the production build.
 *
 * Run from the repository root after building the web app's workspace
 * dependencies: `pnpm web:dev-smoke`.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PATHS = [
  "/gallery?theme=light&locale=en",
  "/gallery?theme=dark&locale=de&wizardStep=3",
  "/gallery/page-frame",
  "/gallery/editor-frame",
];
const READY_MS = 120_000;
const REQUEST_MS = 180_000;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const port = Number(process.env.NETRICS_DEV_SMOKE_PORT) || (await freePort());
const origin = `http://127.0.0.1:${port}`;
let output = "";
const dev = spawn(
  process.execPath,
  [
    path.join(webDir, "node_modules/next/dist/bin/next"),
    "dev",
    "--port",
    String(port),
  ],
  {
    cwd: webDir,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  },
);
dev.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
dev.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));

function stop() {
  // The whole group: next dev starts a server process of its own.
  if (dev.pid) {
    try {
      process.kill(-dev.pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}

async function waitReady() {
  const until = Date.now() + READY_MS;
  while (Date.now() < until) {
    if (dev.exitCode !== null) throw new Error("next dev exited early");
    try {
      const response = await fetch(`${origin}/healthz`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`next dev was not ready within ${READY_MS / 1000} s`);
}

const failures: string[] = [];
try {
  await waitReady();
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
  for (const line of output.split("\n"))
    if (line.includes("⨯")) failures.push(`server: ${line.trim()}`);
} catch (error) {
  failures.push(String(error));
} finally {
  stop();
}

if (failures.length > 0) {
  console.error(
    `next dev failed:\n${failures.join("\n")}\n\n--- next dev output ---\n${output}`,
  );
  process.exit(1);
}
console.log("next dev renders the gallery without a server error.");
