import { randomBytes } from "node:crypto";

/**
 * The header in which the `mail` stack's web server reads the client
 * address (NETRICS_CLIENT_IP_HEADER=x-real-ip, the documented setting for
 * a platform whose proxy states the client address in one header). The
 * test's browser plays that proxy (e2e/mail/fixtures.ts).
 */
export const CLIENT_ADDRESS_HEADER = "x-real-ip";

/**
 * A random address in 2001:db8::/32, the documentation range: one client
 * address per test, so no two tests share a send budget. For journeys
 * only, never for a visual seed (which must be the same in every run).
 */
export function freshClientAddress(): string {
  const groups = randomBytes(12)
    .toString("hex")
    .match(/.{4}/g)!
    .map((group) => group.replace(/^0+(?=.)/, ""));
  return `2001:db8:${groups.join(":")}`;
}
