import type { Locale } from "@netrics/domain";

import {
  authErrorMessage,
  type AuthAction,
  type AuthErrorLike,
} from "@/lib/auth-errors";

import type { EntryFailure } from "./use-entry-form";

/** The fields an auth failure can belong to on the entry forms. */
export type AuthFailureField = "email" | "password" | "terms" | "token";

const FIELD_OF_CODE: Partial<Record<string, AuthFailureField>> = {
  USER_ALREADY_EXISTS: "email",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "email",
  INVALID_EMAIL: "email",
  PASSWORD_TOO_SHORT: "password",
  PASSWORD_TOO_LONG: "password",
  TERMS_NOT_ACCEPTED: "terms",
};

/**
 * A better-auth failure as an entry form shows it (useEntryForm): the
 * message is authErrorMessage's (the catalog's words, never the library's
 * own English and never what was typed), and the field is the control it
 * belongs to, whose `name` it is:
 *
 * - an address that has an account and a malformed address: `email`;
 * - a password too short or too long: `password`;
 * - terms the server no longer accepts: `terms`;
 * - 403 on the first setup (a wrong or used setup token): `token`;
 * - too many attempts (429) and everything else, a wrong email or
 *   password included: no field, the form's one Banner. A 429 is never a
 *   field's, whatever its code, and says nothing about which limit.
 *
 * Pure: no request, no state.
 */
export function authFailure(
  error: AuthErrorLike,
  locale: Locale,
  action: AuthAction,
): EntryFailure<AuthFailureField> {
  const message = authErrorMessage(error, locale, action);
  if (error.status === 429) return { message };
  if (error.status === 403 && action === "setup")
    return { field: "token", message };
  const field = error.code ? FIELD_OF_CODE[error.code] : undefined;
  return field ? { field, message } : { message };
}
