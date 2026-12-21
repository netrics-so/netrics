/**
 * Address confirmation (milestone 18): the link mailed to a new account and
 * the untrusted first read of its token. The token is better-auth's signed,
 * stateless verification token (HS256 JWT, payload `{ email, userId }`);
 * the library checks its signature, expiry and account when the API's
 * confirm route hands it over (auth/index.ts, `confirmEmail`).
 */

/**
 * The mailed link: the web app's confirm page, never the library's verify
 * route on the API. Opening it confirms nothing; the page's button posts
 * the token to POST /v1/email-confirmation.
 */
export function confirmEmailUrl(webOrigin: string, token: string): string {
  const url = new URL("/confirm-email", webOrigin);
  url.searchParams.set("token", token);
  return url.toString();
}

/**
 * The shapes a claim must have before it may reach a query (or, through a
 * failed query's message, a log): what better-auth issues and stores, and
 * nothing an attacker could use to make the database refuse the value.
 * An address of at most 254 characters with one "@" and no whitespace or
 * control character; a user id of letters, digits, "-" and "_" (the
 * library's ids are 32 of them).
 */
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s\p{Cc}@]+@[^\s\p{Cc}@]+$/u;
const USER_ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

export interface ConfirmationClaims {
  email: string;
  userId: string;
}

/**
 * Reads a token's payload without trusting it: the middle of three
 * segments, base64url JSON with `email` and `userId` strings of the shapes
 * above (anything else never reaches the database). A token of a
 * change of address (`updateTo`, `requestType`) is never ours. Anything
 * else: null. Nothing read here is believed before the library has checked
 * the signature.
 */
export function readConfirmationClaims(
  token: string,
): ConfirmationClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const { email, userId, updateTo, requestType } = payload as Record<
    string,
    unknown
  >;
  if (
    typeof email !== "string" ||
    email.length > MAX_EMAIL_LENGTH ||
    !EMAIL_SHAPE.test(email) ||
    typeof userId !== "string" ||
    !USER_ID_SHAPE.test(userId) ||
    updateTo !== undefined ||
    requestType !== undefined
  ) {
    return null;
  }
  return { email, userId };
}
