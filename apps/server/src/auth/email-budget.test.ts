import { describe, expect, it } from "vitest";

import { SECURITY_RETENTION } from "@netrics/database";

import {
  EMAIL_CHANGE_LIMIT,
  EMAIL_SEND_LIMIT,
  EMAIL_SENDS_KEPT_MS,
} from "./email-budget.js";

const HOUR = 60 * 60 * 1000;

// The hourly maintenance deletes rows of email_confirmation_sends older
// than SECURITY_RETENTION.expiredRecordsHours (prune_security_records); the
// budget counts them for EMAIL_SENDS_KEPT_MS. A shorter cutoff would delete
// rows a window still counts and so weaken the limits.
describe("the email budget and the security retention", () => {
  it("the prune's cutoff is the budget's EMAIL_SENDS_KEPT_MS", () => {
    expect(SECURITY_RETENTION.expiredRecordsHours * HOUR).toBe(
      EMAIL_SENDS_KEPT_MS,
    );
  });

  it("EMAIL_SENDS_KEPT_MS covers every window the budget counts in", () => {
    expect(EMAIL_SENDS_KEPT_MS).toBeGreaterThanOrEqual(
      EMAIL_SEND_LIMIT.windowMs,
    );
    expect(EMAIL_SENDS_KEPT_MS).toBeGreaterThanOrEqual(
      EMAIL_CHANGE_LIMIT.windowMs,
    );
  });
});
