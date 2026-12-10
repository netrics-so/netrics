/*
 * What needs attention on a connection's page (spec "Detail page": a
 * problem is one Banner under the header with its fix button, never a
 * card among cards). When several hold, the one to deal with first wins,
 * so the page never stacks alerts.
 */

export type ConnectionProblem =
  "setup" | "reconnect" | "auth-failed" | "update-available" | "history";

/**
 * The first that holds, in this order: a setup never finished, an OAuth
 * grant to reconnect, credentials the provider refused, a newer custom
 * API version waiting, a note about the history (still loading, failed
 * or incomplete); null when none does.
 */
export function connectionProblem(input: {
  setupPending: boolean;
  authState: string;
  customApiUpdate: boolean;
  historyNote: string | null;
}): ConnectionProblem | null {
  if (input.setupPending) return "setup";
  if (input.authState === "needs_reauthorization") return "reconnect";
  if (input.authState === "auth_failed") return "auth-failed";
  if (input.customApiUpdate) return "update-available";
  if (input.historyNote !== null) return "history";
  return null;
}
