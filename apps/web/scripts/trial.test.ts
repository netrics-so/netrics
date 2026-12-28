import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import { resultLine, workflowCommand } from "./trial.ts";

/*
 * The development-mode journeys' trial bookkeeping (#1260): the warning
 * annotation, the result line the trial is counted by, the runner's own
 * deadline and a signal before the first server starts. The last two
 * with a real runner process, as dev-server.test.ts does.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const trialModule = path.join(here, "trial.ts");
const devServerModule = path.join(here, "dev-server.ts");
const dir = mkdtempSync(path.join(tmpdir(), "trial-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/*
 * Everything a test started, killed with SIGKILL however it ends: the
 * runner (while it is still this test's child) and every group it
 * printed. No name, no pattern.
 */
const startedRunners: number[] = [];
const startedGroups: number[] = [];
const testGroup = Number(
  execFileSync("ps", ["-o", "pgid=", "-p", String(process.pid)], {
    encoding: "utf8",
  }).trim(),
);
afterEach(() => {
  for (const pgid of startedGroups.splice(0))
    if (pgid > 1 && pgid !== testGroup)
      try {
        process.kill(-pgid, "SIGKILL");
      } catch {
        // Gone.
      }
  for (const pid of startedRunners.splice(0))
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // Gone.
    }
});

const alive = (pgid: number) => {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Runs `body` as a runner script; `act` once it printed READY. */
async function run(body: string, act: (pid: number) => void = () => {}) {
  const file = path.join(
    dir,
    `runner-${Math.random().toString(36).slice(2)}.ts`,
  );
  writeFileSync(
    file,
    `import { startTrial } from ${JSON.stringify(trialModule)};
import { spawnGroup } from ${JSON.stringify(devServerModule)};
${body}
console.log("READY");
setInterval(() => {}, 1000);
`,
  );
  const child = spawn(process.execPath, [file], {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GITHUB_ACTIONS: "true",
      NETRICS_DEV_STOP_GRACE_MS: "500",
    },
  });
  if (child.pid) startedRunners.push(child.pid);
  let out = "";
  const collect = (chunk: Buffer) => {
    out += chunk.toString();
    for (const match of out.matchAll(/process group (\d+)/g))
      if (!startedGroups.includes(Number(match[1])))
        startedGroups.push(Number(match[1]));
  };
  child.stdout!.on("data", collect);
  child.stderr!.on("data", collect);
  const exited = new Promise<number | null>((resolve) =>
    child.once("exit", (code) => resolve(code)),
  );
  const started = Date.now();
  while (!out.includes("READY")) {
    if (Date.now() - started > 15_000) throw new Error(out);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const at = Date.now();
  act(child.pid!);
  const code = await exited;
  return { code, out, took: Date.now() - at };
}

describe("workflowCommand (#1260)", () => {
  it("escapes the title, so a comma does not end it", () => {
    expect(
      workflowCommand(
        "warning",
        { title: "Dev-mode journeys failed (trial, #1260)" },
        "Failed: Build: Dashboards, New dashboard.",
      ),
    ).toBe(
      "::warning title=Dev-mode journeys failed (trial%2C #1260)::Failed: Build: Dashboards, New dashboard.",
    );
  });

  it("keeps a message of several lines and a percent sign in one command", () => {
    expect(
      workflowCommand("warning", { title: "a: b" }, "50% done\nsecond line\r"),
    ).toBe("::warning title=a%3A b::50%25 done%0Asecond line%0D");
  });
});

describe("resultLine (#1260)", () => {
  it("is the line the trial is counted by", () => {
    expect(
      resultLine("clean", {
        stage: "done",
        recompiles: () => 0,
        failedJourneys: 0,
        documents: 7,
        outsideWrites: 0,
      }),
    ).toBe(
      "dev-journeys: result=clean stage=done recompiles=0 failed_journeys=0 document_loads=7 writes_outside_next=0",
    );
  });
});

describe("startTrial (#1260)", () => {
  it("a signal before the first server starts ends the run at once, aborted and annotated", async () => {
    const result = await run(`startTrial({ deadlineMs: 60_000 });`, (pid) =>
      process.kill(pid, "SIGTERM"),
    );
    expect(result.code).toBe(143);
    expect(result.took).toBeLessThan(5_000);
    expect(result.out).toMatch(
      /^dev-journeys: result=aborted stage=setup .* signal=SIGTERM$/m,
    );
    expect(result.out).toMatch(
      /^::warning title=Dev-mode journeys stopped \(trial%2C #1260\)::/m,
    );
  }, 30_000);

  it("stops at its own deadline: kills its groups, annotates, prints its result line", async () => {
    const result = await run(
      `startTrial({ deadlineMs: 300, graceMs: 500 });
const group = spawnGroup("stuck", process.execPath, ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { cwd: process.cwd(), stdio: "pipe" });
console.log("STUCK " + group.pgid);`,
    );
    expect(result.code).toBe(1);
    expect(result.out).toMatch(
      /^::warning title=Dev-mode journeys failed \(trial%2C #1260\)::.*deadline/m,
    );
    expect(result.out).toMatch(
      /^dev-journeys: result=failed stage=setup .* reason=deadline$/m,
    );
    const stuck = Number(/STUCK (\d+)/.exec(result.out)![1]);
    const until = Date.now() + 3_000;
    while (alive(stuck) && Date.now() < until)
      await new Promise((resolve) => setTimeout(resolve, 50));
    expect(alive(stuck)).toBe(false);
  }, 30_000);
});
