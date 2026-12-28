/**
 * The development-mode journeys' trial bookkeeping (#1260): how a run of
 * `pnpm web:dev-journeys` ends, whatever ends it.
 *
 * - One result line on every way out, so the trial is counted by a
 *   search of the logs: `dev-journeys: result=clean|failed|aborted …`.
 *   Only result=clean is a clean run. `aborted`: stopped from outside (a
 *   signal: a cancel, the step's timeout) or crashed before it decided.
 * - In GitHub Actions, a run that is not clean is also a warning
 *   annotation, whatever stage it stopped in (a refused database, a
 *   server that did not start, a signal, the deadline).
 * - Its own deadline (default 5 minutes, NETRICS_DEV_JOURNEYS_DEADLINE_MS),
 *   shorter than the CI step's timeout, so a stuck run still decides and
 *   keeps its diagnostics: at the deadline every process group is
 *   stopped, which ends whatever the runner waits for; the runner then
 *   reports as on any failure. If it has not finished `graceMs` later,
 *   the trial reports and exits itself.
 * - A signal at any time, also before the first server starts: the stop
 *   handlers of dev-server.ts are installed at once (with no group yet,
 *   they only exit), so the signal ends the run instead of being noted
 *   and ignored.
 */
import { writeSync } from "node:fs";

import { installHandlers, killAllGroups, stopAllGroups } from "./dev-server.ts";

export type Result = "clean" | "failed" | "aborted";

export type Outcome = {
  stage: "setup" | "journeys" | "done";
  recompiles: () => number | null;
  failedJourneys: number | null;
  documents: number | null;
  outsideWrites: number | null;
};

/*
 * A workflow command (`::warning title=…::message`), escaped as the
 * runner reads it: in a property `%`, CR, LF, `:` and `,` (an unescaped
 * comma ends the title); in the message `%`, CR and LF (a message of
 * several lines stays one annotation).
 */
const escapeData = (text: string) =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
const escapeProperty = (text: string) =>
  escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");

export function workflowCommand(
  command: "warning" | "error" | "notice",
  properties: Record<string, string>,
  message: string,
): string {
  const props = Object.entries(properties)
    .map(([key, value]) => `${key}=${escapeProperty(value)}`)
    .join(",");
  return `::${command}${props ? ` ${props}` : ""}::${escapeData(message)}`;
}

/** The line the trial is counted by; `extra` is appended as `key=value`. */
export function resultLine(
  result: Result,
  outcome: Outcome,
  extra: Record<string, string> = {},
): string {
  const value = (n: number | null) => (n === null ? "unknown" : String(n));
  return [
    `dev-journeys: result=${result}`,
    `stage=${outcome.stage}`,
    `recompiles=${value(outcome.recompiles())}`,
    `failed_journeys=${value(outcome.failedJourneys)}`,
    `document_loads=${value(outcome.documents)}`,
    `writes_outside_next=${value(outcome.outsideWrites)}`,
    ...Object.entries(extra).map(([key, val]) => `${key}=${val}`),
  ].join(" ");
}

export const DEADLINE_MS =
  Number(process.env.NETRICS_DEV_JOURNEYS_DEADLINE_MS) || 5 * 60_000;

export type Trial = {
  outcome: Outcome;
  /** Whether the deadline has passed. */
  expired(): boolean;
  /**
   * Prints the annotation (when the run is not clean, in GitHub Actions)
   * and the result line, once; later calls do nothing. A signal makes
   * the result `aborted`, the deadline turns `clean` into `failed`.
   */
  finish(result: Result, message?: string): void;
};

export function startTrial({
  deadlineMs = DEADLINE_MS,
  graceMs = 30_000,
}: { deadlineMs?: number; graceMs?: number } = {}): Trial {
  const outcome: Outcome = {
    stage: "setup",
    recompiles: () => null,
    failedJourneys: null,
    documents: null,
    outsideWrites: null,
  };
  let signalled: string | null = null;
  let expired = false;
  let printed = false;
  let backstop: NodeJS.Timeout | undefined;
  const minutes = `${Math.round(deadlineMs / 6_000) / 10} min`;

  function finish(wanted: Result, message?: string) {
    if (printed) return;
    printed = true;
    clearTimeout(deadline);
    clearTimeout(backstop);
    // Stopped from outside: whatever the journeys did after that is no run.
    const result: Result = signalled
      ? "aborted"
      : expired && wanted === "clean"
        ? "failed"
        : wanted;
    if (signalled) outcome.failedJourneys = null; // Killed, not judged.
    const extra: Record<string, string> = {};
    if (signalled) extra.signal = signalled;
    else if (expired) extra.reason = "deadline";
    const why = signalled
      ? `Stopped by ${signalled} at stage ${outcome.stage}; this run does not count.`
      : expired
        ? `Stopped at its own deadline of ${minutes} (stage ${outcome.stage}).`
        : "";
    const text = [why, message ?? ""].filter(Boolean).join(" ");
    // Synchronous: also from the exit handler.
    if (result !== "clean" && process.env.GITHUB_ACTIONS)
      writeSync(
        1,
        `${workflowCommand(
          "warning",
          {
            title:
              result === "aborted"
                ? "Dev-mode journeys stopped (trial, #1260)"
                : "Dev-mode journeys failed (trial, #1260)",
          },
          text || `The run ended at stage ${outcome.stage}.`,
        )}\n`,
      );
    writeSync(1, `${resultLine(result, outcome, extra)}\n`);
  }

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => (signalled ??= signal));
  // dev-server's handlers stop the groups and exit; installed now, so a
  // signal before the first server starts ends the run too.
  installHandlers();
  // `exit` runs on every way out, signals included (their handlers end
  // with process.exit), and an early crash.
  process.on("exit", () => finish("aborted"));

  const deadline = setTimeout(() => {
    expired = true;
    console.error(
      `dev-journeys: its deadline of ${minutes} passed at stage ${outcome.stage}: stopping every process group.`,
    );
    void stopAllGroups();
    backstop = setTimeout(() => {
      finish("failed", "The runner did not finish after its servers stopped.");
      killAllGroups();
      process.exit(1);
    }, graceMs);
  }, deadlineMs);
  // A run that ends sooner is not held open by its deadline.
  deadline.unref();

  return { outcome, expired: () => expired, finish };
}
