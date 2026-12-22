import { overviewHref } from "./admin-links";
import { withQuery } from "./build-links";
import { parseOAuthOutcome } from "./oauth-connection";

/*
 * What `/` does for a signed-in person (spec "Name your workspace"):
 *
 * - with workspaces and no `?new`: on to the first one's Overview,
 *   carrying a known `?oauth=` outcome (an OAuth flow that could not name
 *   its workspace returns here; the workspace's page tells it);
 * - with `?new`, or without a workspace: the form ("name"), for one more
 *   (`again`, with the way back to the first) or the first one, with an
 *   OAuth outcome that arrived without a workspace for the block's Banner.
 *
 * Pure. Only the person's own workspaces (the API's list) are read; no
 * value of the query is ever a target, so `/` is no open redirect and
 * names no workspace of someone else.
 *
 * - "confirm" (spec "Confirm your address"): an account whose address is
 *   not confirmed on an installation that asks for it (`/v1/me`'s
 *   `emailConfirmed` false, the setup status's `emailConfirmation`
 *   "required") sees the confirm step instead of the form, also with
 *   `?new`. Checked after "redirect": an account with workspaces goes on
 *   to them (the server gates only creating one), and before "name".
 */

export type HomeStep =
  | { kind: "redirect"; to: string }
  | {
      kind: "confirm";
      /** The address the link went to: the account's, as the server holds it. */
      email: string;
    }
  | {
      kind: "name";
      /** There are workspaces already: "New workspace". */
      again: boolean;
      /** The first workspace, for "Back to …" (only with `again`). */
      back: { id: string; name: string } | null;
      /** An OAuth outcome that arrived here, as the block's Banner. */
      oauth: "failed" | "connected" | null;
    };

export function homeStep(input: {
  workspaces: readonly { id: string; name: string }[];
  query: Record<string, string | string[] | undefined>;
  /** The signed-in account's address (`/v1/me`). */
  email: string;
  /** `/v1/me`'s `user.emailConfirmed`. */
  emailConfirmed: boolean;
  /** The setup status's `emailConfirmation`. */
  emailConfirmation: "required" | "off";
}): HomeStep {
  const { workspaces, query } = input;
  const outcome = parseOAuthOutcome(query.oauth);
  // `?new` in any spelling (`?new`, `?new=1`, `?new=0`): as today, the
  // parameter's presence asks for the form.
  const creating = query.new !== undefined;
  const first = workspaces[0];
  if (first && !creating) {
    return {
      kind: "redirect",
      to: withQuery(overviewHref(first.id), { oauth: outcome }),
    };
  }
  if (!input.emailConfirmed && input.emailConfirmation === "required") {
    return { kind: "confirm", email: input.email };
  }
  return {
    kind: "name",
    again: first !== undefined,
    back: first ? { id: first.id, name: first.name } : null,
    oauth:
      outcome === null
        ? null
        : outcome === "connected" || outcome === "reauthorized"
          ? "connected"
          : "failed",
  };
}
