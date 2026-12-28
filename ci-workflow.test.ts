import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/*
 * Guards on .github/workflows/ci.yml that no job's own run would catch.
 * The workflow is read as text (no YAML parser is a dependency of the
 * repository): a job is the lines from `  <name>:` under `jobs:` to the
 * next line at that indent.
 */

const CI = ".github/workflows/ci.yml";
const ci = readFileSync(CI, "utf8");

/** The jobs of a workflow, by name, each as its own text. */
function jobs(workflow: string): Map<string, string> {
  const lines = workflow.split("\n");
  const start = lines.indexOf("jobs:");
  const result = new Map<string, string>();
  if (start === -1) return result;
  let name: string | null = null;
  let body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const header = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (header || /^\S/.test(line)) {
      if (name) result.set(name, body.join("\n"));
      name = header ? header[1]! : null;
      body = [];
      if (!header) break;
      continue;
    }
    if (name) body.push(line);
  }
  if (name) result.set(name, body.join("\n"));
  return result;
}

/** Text without YAML and shell comments (a comment may name anything). */
const code = (text: string) =>
  text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");

// --- netrics-tv's path filter (#1383) ---------------------------------

/** The paths of `netrics-tv-changes`'s filter (its `paths=( … )`). */
function filterPaths(job: string): string[] {
  const block = /paths=\(([^)]*)\)/.exec(job);
  if (!block) return [];
  return block[1]!
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

/** Whether `file` (relative to the repository) is under one of `paths`. */
function covered(file: string, paths: string[]): boolean {
  return paths.some((p) => file === p || file.startsWith(`${p}/`));
}

/*
 * What a Swift test reads outside its bundle: every file reaches the
 * repository through `#filePath` (or `#file`), climbs with
 * `.deletingLastPathComponent()` and goes down with
 * `.appendingPathComponent("…")` or `.appending(path: "…")`. A chain
 * without a literal last step names a folder (read whole, or with names
 * built at run time): the folder counts as read. A `let` that holds such
 * a folder and is appended to later in the same file is followed.
 * Anything else that starts at `#filePath` is unreadable here and
 * reported as such, so the guard cannot pass by not understanding a read.
 */
function swiftReads(
  file: string,
  source: string,
): { reads: string[]; unreadable: string[] } {
  const reads: string[] = [];
  const unreadable: string[] = [];
  const folders = new Map<string, string>();
  const step =
    /^\s*(?:\/\/[^\n]*\n\s*)*\.(deletingLastPathComponent\(\)|appendingPathComponent\(\s*"([^"]*)"\s*\)|appending\(\s*path:\s*"([^"]*)"\s*\))/;
  const anchor =
    /(?:(?:static\s+|private\s+)*let\s+(\w+)\s*=\s*)?URL\(fileURLWithPath:\s*#file(?:Path)?\)/g;
  for (const match of source.matchAll(anchor)) {
    let at = path.posix.normalize(file);
    let rest = source.slice(match.index + match[0].length);
    let literal = false;
    for (;;) {
      const next = step.exec(rest);
      if (!next) break;
      if (next[1] === "deletingLastPathComponent()")
        at = path.posix.dirname(at);
      else {
        at = path.posix.normalize(path.posix.join(at, next[2] ?? next[3]!));
        literal = true;
      }
      rest = rest.slice(next[0].length);
    }
    if (at.startsWith("..") || at === ".") {
      unreadable.push(`${file}: a path above the repository`);
      continue;
    }
    reads.push(at);
    if (!literal && match[1]) folders.set(match[1], at);
  }
  for (const [name, folder] of folders)
    for (const use of source.matchAll(
      new RegExp(
        `\\b${name}\\.(?:appendingPathComponent\\(\\s*"([^"]*)"|appending\\(\\s*path:\\s*"([^"]*)")`,
        "g",
      ),
    ))
      reads.push(
        path.posix.normalize(path.posix.join(folder, use[1] ?? use[2]!)),
      );
  const anchors = source.match(/#file(?:Path)?\b/g)?.length ?? 0;
  const understood = [...source.matchAll(anchor)].length;
  if (anchors > understood)
    unreadable.push(
      `${file}: ${anchors - understood} use(s) of #filePath this guard cannot follow`,
    );
  return { reads, unreadable };
}

/** Every Swift file under `dir`, relative to the repository. */
function swiftFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".swift"))
    .map((file) => path.posix.join(dir, file.split(path.sep).join("/")));
}

/** What the Swift tests read that the filter does not cover. */
function uncovered(
  files: { file: string; source: string }[],
  paths: string[],
): string[] {
  const problems: string[] = [];
  for (const { file, source } of files) {
    const { reads, unreadable } = swiftReads(file, source);
    problems.push(...unreadable);
    for (const read of reads)
      if (!covered(read, paths))
        problems.push(`${file} reads ${read}, outside netrics-tv's filter`);
  }
  return problems;
}

describe("netrics-tv's path filter (#1383)", () => {
  const decision = jobs(ci).get("netrics-tv-changes") ?? "";
  const paths = filterPaths(decision);
  const swift = swiftFiles("apps/netrics-tv").map((file) => ({
    file,
    source: readFileSync(file, "utf8"),
  }));

  it("reads the filter and the reads (it does not pass by seeing nothing)", () => {
    expect(paths).toContain("apps/netrics-tv");
    expect(paths).toContain(".github/workflows/ci.yml");
    const reads = swift.flatMap(
      ({ file, source }) => swiftReads(file, source).reads,
    );
    // The reads outside apps/netrics-tv that exist today.
    expect(reads).toContain("packages/domain/test-vectors/screen-formats.json");
    expect(reads).toContain(
      "apps/server/src/devices/fixtures/compare-legacy-payloads.json",
    );
    expect(reads).toContain("apps/netrics-tv/fixtures/rows-widget-device.json");
  });

  it("covers every file a Swift test reads", () => {
    expect(uncovered(swift, paths)).toEqual([]);
  });

  it("self-test: a read outside the filter fails it, one inside does not", () => {
    const file = "apps/netrics-tv/NetricsKit/Tests/NetricsKitTests/X.swift";
    const outside = `enum V {
    static let url = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // NetricsKitTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // NetricsKit
        .deletingLastPathComponent()  // netrics-tv
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repository
        .appendingPathComponent("packages/contracts/fixtures/x.json")
}`;
    expect(uncovered([{ file, source: outside }], paths)).toEqual([
      `${file} reads packages/contracts/fixtures/x.json, outside netrics-tv's filter`,
    ]);
    const folder = `let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let a = root.appendingPathComponent("../../../../docs/x.md")`;
    expect(uncovered([{ file, source: folder }], paths)).toEqual([
      `${file} reads docs/x.md, outside netrics-tv's filter`,
    ]);
    const inside = outside.replace(
      "packages/contracts/fixtures/x.json",
      "packages/domain/test-vectors/x.json",
    );
    expect(uncovered([{ file, source: inside }], paths)).toEqual([]);
    expect(
      uncovered(
        [{ file, source: `let u = Bundle.main.url(forResource: #file)` }],
        paths,
      ),
    ).toHaveLength(1);
  });

  it("the decision job says that this test guards its paths", () => {
    const comment = ci.slice(
      ci.lastIndexOf("\n\n", ci.indexOf("\n  netrics-tv-changes:")),
      ci.indexOf("\n  netrics-tv-changes:"),
    );
    expect(comment).toContain("ci-workflow.test.ts");
  });
});

// --- Jobs that read a pull request's base (Review Focus 3) ------------

/*
 * A job that reads what a pull request is compared with (its base
 * branch, the pull request's own fields, the merge commit's first parent
 * or a merge base) meets a push to `main` after the merge, where none of
 * that exists or means the same. Such a job must decide by the event:
 * its text refers to `github.event_name` (in an `if:` or in the `env:`
 * its script tests). A job of a workflow that does not run on pull
 * requests reads no base.
 */
const BASE_READS: [RegExp, string][] = [
  [/github\.base_ref/, "github.base_ref"],
  [/github\.head_ref/, "github.head_ref"],
  [/github\.event\.pull_request/, "github.event.pull_request"],
  [/\bHEAD(?:\^|~)/, "the merge commit's parent (HEAD^)"],
  [/\bmerge-base\b/, "git merge-base"],
  [/rev-list\s+--parents/, "git rev-list --parents"],
  [/\bGITHUB_BASE_REF\b/, "GITHUB_BASE_REF"],
  [/\bGITHUB_HEAD_REF\b/, "GITHUB_HEAD_REF"],
];

function baseReaders(workflow: string): string[] {
  if (!/^\s{2}pull_request(?:_target)?:/m.test(workflow)) return [];
  const problems: string[] = [];
  for (const [name, text] of jobs(workflow)) {
    const body = code(text);
    const reads = BASE_READS.filter(([pattern]) => pattern.test(body)).map(
      ([, label]) => label,
    );
    if (reads.length === 0) continue;
    if (!/github\.event_name|GITHUB_EVENT_NAME/.test(body))
      problems.push(
        `${name} reads ${reads.join(", ")} without deciding by github.event_name`,
      );
  }
  return problems;
}

describe("no job reads a pull request's base without a push path", () => {
  it("in any workflow", () => {
    const problems = readdirSync(".github/workflows")
      .filter((file) => /\.ya?ml$/.test(file))
      .flatMap((file) =>
        baseReaders(readFileSync(`.github/workflows/${file}`, "utf8")).map(
          (problem) => `${file}: ${problem}`,
        ),
      );
    expect(problems).toEqual([]);
  });

  it("sees the job in ci.yml that does read the base (it does not pass by seeing nothing)", () => {
    const decision = code(jobs(ci).get("netrics-tv-changes") ?? "");
    expect(BASE_READS.some(([pattern]) => pattern.test(decision))).toBe(true);
    expect(jobs(ci).size).toBeGreaterThan(10);
  });

  it("self-test: a job reading the base with no push path fails it", () => {
    const workflow = (job: string) => `on:
  push:
    branches: [main]
  pull_request:

jobs:
  first:
    runs-on: ubuntu-26.04
    steps:
      - run: echo fine
${job}
  last:
    runs-on: ubuntu-26.04
`;
    const reader = `  changed:
    runs-on: ubuntu-26.04
    steps:
      - env:
          BASE: \${{ github.base_ref }}
        run: git diff --name-only "origin/$BASE"...HEAD`;
    expect(baseReaders(workflow(reader))).toEqual([
      "changed reads github.base_ref without deciding by github.event_name",
    ]);
    const parent = `  changed:
    runs-on: ubuntu-26.04
    steps:
      # github.event_name is not tested here, only named in a comment.
      - run: git diff --quiet HEAD^1 HEAD -- apps`;
    expect(baseReaders(workflow(parent))).toHaveLength(1);
    const guarded = reader.replace(
      "    runs-on: ubuntu-26.04",
      "    if: github.event_name == 'pull_request'\n    runs-on: ubuntu-26.04",
    );
    expect(baseReaders(workflow(guarded))).toEqual([]);
    // A workflow that never runs on a pull request reads no base.
    expect(
      baseReaders(workflow(reader).replace("  pull_request:\n", "")),
    ).toEqual([]);
  });
});

// --- The build artifact (#1263) ----------------------------------------

describe("the build artifact", () => {
  it("every job that unpacks the build checks the server, the web app and a package", () => {
    const unpacking = [...jobs(ci)].filter(([, text]) =>
      text.includes("name: Unpack the build"),
    );
    expect(unpacking.map(([name]) => name).sort()).toEqual([
      "e2e-mail",
      "e2e-shard",
      "visual-engine",
    ]);
    for (const [name, text] of unpacking) {
      const step = text.slice(text.indexOf("name: Unpack the build"));
      const run = step.slice(0, step.indexOf("\n      - "));
      expect(run, name).toContain("test -f apps/server/dist/index.js");
      expect(run, name).toContain("test -f apps/web/.next/BUILD_ID");
      expect(run, name).toContain("test -d packages/database/dist");
    }
  });

  it("is kept for three days (a re-run over a weekend finds it)", () => {
    const build = jobs(ci).get("build") ?? "";
    expect(build).toMatch(/retention-days: 3\b/);
  });
});

// --- The self-host walk (#1373) ----------------------------------------

describe("selfhost: first setup through the web page", () => {
  const selfhost = jobs(ci).get("selfhost") ?? "";
  const lines = selfhost.split("\n");
  const index = (pattern: RegExp) =>
    lines.findIndex((line) => pattern.test(line));

  it("walks the setup page in a browser instead of signing up with curl", () => {
    expect(selfhost).toContain("node ../../scripts/selfhost/setup-walk.ts");
    expect(code(ci)).not.toContain("x-netrics-setup-token");
  });

  it("masks the setup token before anything can print it", () => {
    const install = index(/\.\/install\.sh/);
    const mask = index(/echo "::add-mask::\$token"/);
    expect(install).toBeGreaterThan(-1);
    expect(mask).toBeGreaterThan(install);
    // install.sh prints the token: its output goes to a file, not the log.
    expect(lines[install]).toMatch(/\.\/install\.sh [^>|]*> "\$INSTALL_OUT"$/);
    expect(selfhost).toMatch(/INSTALL_OUT: \$\{\{ runner\.temp \}\}\//);
    // Before the mask, that file is only read into the variable.
    const reads = lines
      .map((line, i) => ({ line: line.trim(), i }))
      .filter(({ line, i }) => i !== install && line.includes("$INSTALL_OUT"));
    expect(reads.length).toBeGreaterThanOrEqual(2);
    for (const { line, i } of reads)
      if (i < mask) expect(line).toMatch(/^token=\$\(sed -n /);
      else expect(line).toMatch(/^sed "s\/\$token\/\[setup token\]\/g"/);
  });

  it("hands the token to the walk in a file, never on its command line", () => {
    const walk = lines.find((line) => line.includes("setup-walk.ts")) ?? "";
    expect(walk).toContain('"$TOKEN_FILE"');
    expect(walk).not.toMatch(/\$token\b/);
  });
});

// --- selfhost's published ports (#1532) ------------------------------

const COMPOSE = "deploy/compose/compose.yml";

/**
 * The selfhost job's override of Caddy's ports, written before the first
 * `docker compose up`: the entries of its `ports: !override` list, or null
 * when there is no such override.
 */
function caddyOverridePorts(job: string): string[] | null {
  const lines = job.split("\n");
  const start = lines.findIndex((line) =>
    /cat > compose\.override\.yml <<'YAML'$/.test(line.trim()),
  );
  const up = lines.findIndex((line) => line.trim() === "docker compose up -d");
  if (start === -1 || up === -1 || start > up) return null;
  const end = lines.findIndex((line, i) => i > start && line.trim() === "YAML");
  const body = lines.slice(start + 1, end).map((line) => line.trim());
  if (!body.includes("caddy:") || !body.includes("ports: !override"))
    return null;
  return body
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).replace(/^"|"$/g, ""));
}

/**
 * The `ports:` entries of the `caddy` service in a compose file, as
 * self-hosters run them (comments left out); empty when there are none.
 */
function shippedCaddyPorts(compose: string): string[] {
  const lines = compose.split("\n");
  const service = lines.findIndex((line) => line === "  caddy:");
  if (service === -1) return [];
  const ports: string[] = [];
  let inPorts = false;
  for (const line of lines.slice(service + 1)) {
    if (/^ {2}\S/.test(line)) break; // the next service
    if (/^ {4}\S/.test(line)) {
      inPorts = line.trim() === "ports:";
      continue;
    }
    const entry = /^ {6}- "?([^"]*)"?\s*$/.exec(line);
    if (inPorts && entry) ports.push(entry[1]!);
  }
  return ports;
}

/** What the override must be: the shipped entries, on loopback only. */
const onLoopback = (ports: string[]) =>
  ports.map((port) => `127.0.0.1:${port}`);

describe("selfhost: Caddy publishes on loopback only (#1532)", () => {
  const selfhost = jobs(ci).get("selfhost") ?? "";
  const shipped = shippedCaddyPorts(readFileSync(COMPOSE, "utf8"));

  it("reads the shipped ports (it does not pass by seeing nothing)", () => {
    expect(shipped.length).toBeGreaterThanOrEqual(2);
  });

  it("overrides them with the same entries on 127.0.0.1, before the first docker compose up", () => {
    // GitHub's egress proxy holds 127.0.0.2:443 on some runners; a bind to
    // every address fails against it. The override restates the shipped
    // entries, so a change to them must change it too, or selfhost would
    // no longer run what self-hosters run.
    expect(caddyOverridePorts(selfhost)).toEqual(onLoopback(shipped));
  });

  it("self-test: no override, one binding every address, or one that drifted from the shipped entries fails it", () => {
    const write = (ports: string[]) =>
      [
        "        run: |",
        "          cat > compose.override.yml <<'YAML'",
        "          services:",
        "            caddy:",
        "              ports: !override",
        ...ports.map((port) => `                - "${port}"`),
        "          YAML",
        "          docker compose up -d",
      ].join("\n");
    const compose = [
      "services:",
      "  web:",
      "    ports:",
      '      - "3000:3000"',
      "  caddy:",
      "    image: caddy",
      "    ports:",
      "      # a comment",
      '      - "${HTTP:-80}:80"',
      '      - "${HTTPS:-443}:${HTTPS:-443}"',
      "    environment:",
      "      A: b",
      "  backup:",
      "    image: x",
    ].join("\n");
    const sample = shippedCaddyPorts(compose);
    expect(sample).toEqual(["${HTTP:-80}:80", "${HTTPS:-443}:${HTTPS:-443}"]);
    expect(
      caddyOverridePorts("        run: |\n          docker compose up -d"),
    ).toBeNull();
    expect(caddyOverridePorts(write(sample))).not.toEqual(onLoopback(sample));
    expect(
      caddyOverridePorts(
        write(["127.0.0.1:${HTTP:-80}:80", "127.0.0.1:${HTTPS:-443}:443"]),
      ),
    ).not.toEqual(onLoopback(sample));
    expect(caddyOverridePorts(write(onLoopback(sample)))).toEqual(
      onLoopback(sample),
    );
  });
});
