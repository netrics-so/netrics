import { ApiError } from "@/lib/api";

/**
 * Whether a refused request says the session ended meanwhile (401). An
 * entry or account form says so one way: the Banner's "Your session has
 * expired — sign in again." (authErrors.sessionExpired; a /v1 answer
 * worded by apiErrorMessage reads apiErrors.unauthorized, the same
 * sentence), the typed values kept, nothing sent again by itself, the
 * page not read again under the person's hands.
 */
export function sessionEnded(cause: unknown): boolean {
  return cause instanceof ApiError && cause.status === 401;
}
