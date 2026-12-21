import { withQuery } from "./build-links";
import { safeNextPath } from "./next-path";

/*
 * The URLs of the pages outside a workspace (stage 4 of milestone 18):
 * the entry pages (sign in, create account, setup, password reset,
 * invitation, confirm address, `/`) and the site pages (account, status).
 * The one place their hrefs are spelled. Pure; parameters without a value
 * are left out, never written empty.
 */

/** `/`: the person's workspace, or the form for a new one (`?new=1`). */
export function homeHref(options: { new?: boolean } = {}): string {
  return withQuery("/", { new: options.new ? "1" : null });
}

/**
 * Sign in. `next` is carried only when safeNextPath accepts it (a path
 * on this origin): `//host`, `/\host` and `https://…` give `/login`.
 */
export function loginHref(options: { next?: string } = {}): string {
  return withQuery("/login", { next: safeNextPath(options.next) });
}

/** Create account. */
export function signupHref(): string {
  return "/signup";
}

/** First setup (the first account of an installation). */
export function setupHref(): string {
  return "/setup";
}

/** Forgot password: the request for a reset link. */
export function forgotPasswordHref(): string {
  return "/forgot-password";
}

/** New password (the reset link's page, without its token). */
export function resetPasswordHref(): string {
  return "/reset-password";
}

/** An invitation's page. */
export function inviteHref(token: string): string {
  return `/invite/${encodeURIComponent(token)}`;
}

/** The confirmation link's page (without its token). */
export function confirmEmailHref(): string {
  return "/confirm-email";
}

/** The person's account. */
export function accountHref(): string {
  return "/settings/account";
}

/** The installation's status page. */
export function statusHref(): string {
  return "/status";
}
