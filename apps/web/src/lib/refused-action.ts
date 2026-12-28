import { ApiError } from "./api";

/** The two refusals an action meets when the page is older than the server. */
export type RefusedKind = "forbidden" | "gone";

/**
 * The words of a refusal in the area's catalog: "forbidden" (403: the
 * reader's role, or the other's, changed meanwhile and no longer allows
 * it) and "gone" (404: the thing, or the workspace, is no longer there),
 * each naming what the action was on.
 */
export type RefusedWords = (kind: RefusedKind) => string;

/**
 * One way for the Admin pages (Team, its invitations and invite flyout,
 * Projects and its flyout, Settings) to tell that the server refused an
 * action because the page was older than the server: a 403 or a 404,
 * worded by the area (`t`). The caller says it (a notice, or the form's
 * failure) and reads the page again, so what is shown is what is true.
 * Null for every other failure, which the caller words as before
 * (apiErrorMessage, its own codes). A 403 or 404 with a code the caller
 * handles itself (an open invitation that may not be replaced) is asked
 * about before this.
 */
export function refusedAction(error: unknown, t: RefusedWords): string | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 403) return t("forbidden");
  if (error.status === 404) return t("gone");
  return null;
}
