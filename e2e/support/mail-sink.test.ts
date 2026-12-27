import { format } from "node:util";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EmailDeliveryError } from "../../apps/server/src/auth/email-confirmation.ts";
// The server's own mailer: it resolves nodemailer from apps/server (the
// repository's root has none), so the sink is tested against what the API
// sends.
import { createSmtpMailer } from "../../apps/server/src/mail/mailer.ts";
import { SINK_REFUSES, startMailSink, type MailSink } from "./mail-sink.ts";

let sink: MailSink;
const logged: string[] = [];

/** A logger that keeps every line the mailer writes, as text. */
const logger = {
  error: (object: unknown, message: string) =>
    logged.push(format("%j %s", object, message)),
} as unknown as Parameters<typeof createSmtpMailer>[0]["logger"];

const mailer = () =>
  createSmtpMailer({
    from: "netrics <no-reply@example.org>",
    transport: `smtp://127.0.0.1:${sink.smtp.port}`,
    logger,
  });

const sinkUrl = (path: string) => `http://127.0.0.1:${sink.http.port}${path}`;

async function mailsTo(to: string) {
  const response = await fetch(sinkUrl(`/mails?to=${encodeURIComponent(to)}`));
  expect(response.status).toBe(200);
  return (await response.json()) as {
    to: string;
    subject: string;
    text: string;
  }[];
}

beforeAll(async () => {
  sink = await startMailSink();
});
afterAll(async () => {
  await sink.close();
});
beforeEach(async () => {
  logged.length = 0;
  await fetch(sinkUrl("/mails"), { method: "DELETE" });
});

describe("the mail sink", () => {
  it("a mail sent through the server's mailer is listed for its recipient with subject and text", async () => {
    const url = "http://localhost:3220/reset-password?token=abc.def";
    await mailer().sendPasswordResetEmail({
      to: "Robin@Example.org",
      url,
      locale: "en",
    });
    const mails = await mailsTo("robin@example.org");
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toBe("robin@example.org");
    expect(mails[0]!.subject).toBe("Reset your password");
    expect(mails[0]!.text).toContain("Reset your netrics password:");
    expect(mails[0]!.text).toContain(url);
    expect(await mailsTo("someone-else@example.org")).toEqual([]);
  });

  it("decodes a German subject and text", async () => {
    await mailer().sendInvitationEmail({
      to: "kim@example.org",
      url: "http://localhost:3220/invite/token-1",
      locale: "de",
      workspaceName: "Müller & Söhne",
      inviterName: "Jörg Weiß",
    });
    const [mail] = await mailsTo("kim@example.org");
    expect(mail!.subject).toContain("Jörg Weiß");
    expect(mail!.subject).toContain("Müller & Söhne");
    expect(mail!.text).toContain("„Müller & Söhne“");
    expect(mail!.text).toContain("http://localhost:3220/invite/token-1");
  });

  it("it listens on 127.0.0.1 only", () => {
    expect(sink.smtp.address).toBe("127.0.0.1");
    expect(sink.http.address).toBe("127.0.0.1");
  });

  it("DELETE empties it", async () => {
    await mailer().sendVerificationEmail({
      to: "lee@example.org",
      url: "http://localhost:3220/confirm-email?token=x",
      locale: "en",
    });
    expect(await mailsTo("lee@example.org")).toHaveLength(1);
    const deleted = await fetch(sinkUrl("/mails"), { method: "DELETE" });
    expect(deleted.status).toBe(204);
    expect(await mailsTo("lee@example.org")).toEqual([]);
  });

  it("two mails to one address come back oldest first", async () => {
    const send = mailer();
    await send.sendVerificationEmail({
      to: "dana@example.org",
      url: "http://localhost:3220/confirm-email?token=first",
      locale: "en",
    });
    await send.sendPasswordResetEmail({
      to: "dana@example.org",
      url: "http://localhost:3220/reset-password?token=second",
      locale: "en",
    });
    const mails = await mailsTo("dana@example.org");
    expect(mails.map((mail) => mail.subject)).toEqual([
      "Verify your email address",
      "Reset your password",
    ]);
  });

  it("answers health, refuses a list without an address and unknown paths", async () => {
    expect((await fetch(sinkUrl("/health"))).status).toBe(200);
    expect((await fetch(sinkUrl("/mails"))).status).toBe(400);
    expect((await fetch(sinkUrl("/elsewhere"))).status).toBe(404);
  });
});

describe("a failed send", () => {
  /**
   * The confirmation mail of a sign-up that SMTP refuses, as far as the
   * API logs it: the mailer's own line, and the library's. better-auth
   * 1.7.25 awaits the sign-up's send in runInBackgroundOrAwait, which
   * writes console.error("… [Better Auth]: Failed to run background
   * task:", error) for the EmailDeliveryError the sign-up hook throws
   * (auth/index.ts); its "Failed to send the sign-up verification email"
   * is not reached, as that wrapper does not throw. Checked against the
   * real API too (s4 Task 7 report).
   */
  for (const [stage, local] of [
    ["at RCPT TO", SINK_REFUSES.refusedAtRecipient],
    ["after DATA", SINK_REFUSES.refusedAfterData],
  ] as const) {
    it(`refused ${stage}: no log line holds the token, the link, a password or the body`, async () => {
      const to = `${local}.robin@example.org`;
      const token = "eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6InJvYmluIn0.c2lnbmF0dXJl";
      const url = `http://localhost:3220/confirm-email?token=${token}`;
      let failure: unknown;
      try {
        await mailer().sendVerificationEmail({ to, url, locale: "en" });
      } catch (error) {
        failure = error;
      }
      expect(failure).toBeInstanceOf(Error);
      expect(await mailsTo(to)).toEqual([]);

      const library = format(
        "%s",
        "ERROR [Better Auth]: Failed to run background task:",
        new EmailDeliveryError({ cause: failure }),
      );
      const lines = [...logged, library];
      expect(logged).toHaveLength(1);
      for (const line of lines) {
        expect(line).not.toContain(token.split(".")[2]);
        expect(line).not.toContain("confirm-email");
        expect(line).not.toContain("token=");
        expect(line).not.toContain("Confirm your email address");
        expect(line).not.toContain("password");
      }
      // The mailer's line names the kind of mail and the SMTP codes, not
      // the recipient; the library's holds the server's answer.
      expect(logged[0]).not.toContain(to);
      expect(logged[0]).not.toContain("@example.org");
      expect(logged[0]).toContain('"kind":"verification"');
      expect(logged[0]).toContain("email delivery failed (verification)");
      expect(library).toContain("confirmation mail not delivered");
      expect(library).toMatch(stage === "at RCPT TO" ? /550/ : /554/);
    });
  }
});
