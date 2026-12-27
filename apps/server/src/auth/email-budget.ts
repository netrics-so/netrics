/**
 * The one budget for mails to an address nobody has proven yet (milestone
 * 18, address confirmation): sign-up's confirmation mail, a resend
 * (POST /v1/me/email-confirmation) and an address change (PATCH
 * /v1/me/email) all draw on it. The reason is the sender's reputation:
 * every one of these mails goes to an unproven address.
 *
 * Counted in `email_confirmation_sends` (packages/database
 * `takeEmailSend`), per account and per client address (`request.clientIp`,
 * never a header the client controls). It has no off switch and no test
 * path; NETRICS_AUTH_RATE_LIMIT (the library's limiter) does not touch it.
 *
 * Sign-up's own mail is recorded, never refused: it counts against the
 * resends and changes that follow, but how many sign-ups (and so their
 * mails) one client address makes is bounded only by the sign-up rate
 * limit (auth/rate-limit.ts, 20 in 10 minutes).
 */

import type { DeviceRateLimit } from "../routes/device-rate-limit.js";

/** 5 sends in 15 minutes, per account and per client address. */
export const EMAIL_SEND_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 } as const;

/** At most 3 address changes per account in 24 hours. */
export const EMAIL_CHANGE_LIMIT = {
  max: 3,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

/** Rows older than the longest window are deleted on the next write. */
export const EMAIL_SENDS_KEPT_MS = 24 * 60 * 60 * 1000;

/**
 * POST /v1/email-confirmation (the mailed link's token), per client address
 * (`request.clientIp`): a token bucket in this process, as the device API's
 * (routes/device-rate-limit.ts). The token is signed, so guessing gains
 * nothing; the limit bounds how much work one address can make the route
 * do. A person presses the confirm button once or twice: 60 at once, then
 * one more every 15 seconds (240 an hour), so a shared address (a school or
 * an office behind one NAT, signing up together) does not meet it either.
 * Per process: with several API replicas an address may get up to the
 * limit at each.
 */
export const EMAIL_CONFIRMATION_RATE_LIMIT: DeviceRateLimit = {
  capacity: 60,
  refillPerSecond: 1 / 15,
};
