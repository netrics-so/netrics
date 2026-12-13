import type { SyncRun } from "@netrics/contracts";

/*
 * What needs attention on a connection's page (spec "Detail page": a
 * problem is one Banner under the header with its fix button, never a
 * card among cards). When several hold, the one to deal with first wins,
 * so the page never stacks alerts.
 */

export type ConnectionProblem =
  | "setup"
  | "reconnect"
  | "auth-failed"
  | "outage"
  | "update-available"
  | "history";

/**
 * The first that holds, in this order: a setup never finished, an OAuth
 * grant to reconnect, credentials the provider refused, syncs failing
 * with the sign-in fine (one failed sync or an outage, one banner worded
 * by the server's state, #1193), a newer custom API version
 * waiting, a note about the history (still loading, failed or
 * incomplete); null when none does.
 */
export function connectionProblem(input: {
  setupPending: boolean;
  authState: string;
  /**
   * The connection's health: "sync_failed" after one failed sync,
   * "outage" from two in a row.
   */
  health?: string;
  customApiUpdate: boolean;
  historyNote: string | null;
}): ConnectionProblem | null {
  if (input.setupPending) return "setup";
  if (input.authState === "needs_reauthorization") return "reconnect";
  if (input.authState === "auth_failed") return "auth-failed";
  if (input.health === "outage" || input.health === "sync_failed")
    return "outage";
  if (input.customApiUpdate) return "update-available";
  if (input.historyNote !== null) return "history";
  return null;
}

type OutageRun = Pick<
  SyncRun,
  "startedAt" | "status" | "errorClass" | "errorMessage" | "errorCode"
>;

/**
 * What the outage banner says: how many syncs failed in a row (the
 * connection's count), since when, the newest failed run (its error),
 * and whether no sync has ever succeeded. Rate-limited runs are not
 * failures (the provider's limit, syncing continues after its reset):
 * they neither end the streak nor count in it. "Since" is the oldest
 * failure of the streak when the listed runs hold all of it, else the
 * last success; with neither, it is not known (no later failure stands
 * in for the first) and `neverSucceeded` says why.
 */
export function outageFacts<Run extends OutageRun>(
  runs: readonly Run[],
  state: { consecutiveFailures: number; lastSuccessAt: string | null },
): {
  failures: number;
  since: string | null;
  lastError: Run | null;
  neverSucceeded: boolean;
} {
  // Newest first; a run still going and a rate limit are not part of it.
  const settled = runs.filter(
    (run) => run.status !== "running" && run.errorClass !== "rate_limited",
  );
  const streak: Run[] = [];
  for (const run of settled) {
    if (run.status !== "failed") break;
    streak.push(run);
  }
  const oldest = streak[streak.length - 1]?.startedAt ?? null;
  // The streak ends inside the list (a success after it), or the list
  // holds as many failures as the connection counts.
  const whole =
    streak.length < settled.length ||
    streak.length >= state.consecutiveFailures;
  const since =
    streak.length === 0 ? null : whole ? oldest : state.lastSuccessAt;
  return {
    failures: state.consecutiveFailures,
    since,
    lastError: streak[0] ?? null,
    neverSucceeded: streak.length > 0 && since === null,
  };
}
