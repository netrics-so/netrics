import nodemailer from "nodemailer";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";

import {
  EmailNotConfiguredError,
  createSmtpMailer,
  createUnavailableMailer,
} from "./mailer.js";

const SECRET_URL = "https://app.example.com/reset?token=super-secret-token";

function captureLogger() {
  const lines: string[] = [];
  const logger = pino(
    { level: "trace" },
    { write: (line: string) => lines.push(line) },
  );
  return { logger, lines };
}

describe("createSmtpMailer", () => {
  it("sends the link by email", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = vi.spyOn(transport, "sendMail");
    const { logger } = captureLogger();

    await createSmtpMailer({
      from: "netrics <no-reply@example.com>",
      transport,
      logger,
    }).sendPasswordResetEmail({
      to: "user@example.com",
      url: SECRET_URL,
      locale: "en",
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const [mail] = sendMail.mock.calls[0]!;
    expect(mail).toMatchObject({
      from: "netrics <no-reply@example.com>",
      to: "user@example.com",
      subject: "Reset your password",
    });
    expect(String(mail.text)).toContain(SECRET_URL);
    expect(String(mail.html)).toContain(`href="${SECRET_URL}"`);
  });

  it("sends each email in the recipient's language", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const sendMail = vi.spyOn(transport, "sendMail");
    const { logger } = captureLogger();
    const mailer = createSmtpMailer({
      from: "x@example.com",
      transport,
      logger,
    });

    await mailer.sendVerificationEmail({
      to: "a@example.com",
      url: SECRET_URL,
      locale: "de",
    });
    await mailer.sendInvitationEmail({
      to: "b@example.com",
      url: SECRET_URL,
      locale: "de",
      workspaceName: "Acme",
      inviterName: "Ada",
    });

    expect(sendMail.mock.calls.map(([mail]) => mail.subject)).toEqual([
      "Bestätige deine E-Mail-Adresse",
      "Ada hat dich zu Acme auf netrics eingeladen",
    ]);
  });

  it("logs a failed delivery without the link", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    vi.spyOn(transport, "sendMail").mockRejectedValue(new Error("refused"));
    const { logger, lines } = captureLogger();

    await expect(
      createSmtpMailer({
        from: "x@example.com",
        transport,
        logger,
      }).sendPasswordResetEmail({
        to: "user@example.com",
        url: SECRET_URL,
        locale: "de",
      }),
    ).rejects.toThrow("refused");

    expect(lines.join("\n")).toContain("email delivery failed");
    expect(lines.join("\n")).not.toContain("super-secret-token");
  });

  it("a delivery failure logs no recipient", async () => {
    const transport = nodemailer.createTransport({ jsonTransport: true });
    // An SMTP server's reply quotes the recipient; nodemailer copies it
    // into the message and the response.
    const refused = Object.assign(
      new Error(
        "Can't send mail - all recipients were rejected: 550 5.1.1 <person@example.org>: Recipient address rejected",
      ),
      {
        code: "EENVELOPE",
        responseCode: 550,
        command: "RCPT TO",
        response: "550 5.1.1 <person@example.org>: Recipient address rejected",
        rejected: ["person@example.org"],
      },
    );
    vi.spyOn(transport, "sendMail").mockRejectedValue(refused);
    const { logger, lines } = captureLogger();

    await expect(
      createSmtpMailer({
        from: "x@example.com",
        transport,
        logger,
      }).sendVerificationEmail({
        to: "person@example.org",
        url: SECRET_URL,
        locale: "en",
      }),
    ).rejects.toBe(refused);

    expect(lines).toHaveLength(1);
    const text = lines.join("\n");
    expect(text).not.toContain("person@example.org");
    expect(text).not.toContain("@example.org");
    expect(text).not.toContain("super-secret-token");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      msg: "email delivery failed (verification)",
      kind: "verification",
      code: "EENVELOPE",
      responseCode: 550,
      command: "RCPT TO",
    });
  });
});

describe("createUnavailableMailer", () => {
  it("refuses to send and never logs the secret link", async () => {
    const { logger, lines } = captureLogger();
    const mailer = createUnavailableMailer(logger);

    await expect(
      mailer.sendPasswordResetEmail({
        to: "user@example.com",
        url: SECRET_URL,
        locale: "en",
      }),
    ).rejects.toThrow(EmailNotConfiguredError);
    await expect(
      mailer.sendVerificationEmail({
        to: "user@example.com",
        url: SECRET_URL,
        locale: "de",
      }),
    ).rejects.toThrow(EmailNotConfiguredError);

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toContain("super-secret-token");
  });

  it("SMTP not configured logs no recipient", async () => {
    const { logger, lines } = captureLogger();
    const mailer = createUnavailableMailer(logger);

    await expect(
      mailer.sendInvitationEmail({
        to: "person@example.org",
        url: SECRET_URL,
        locale: "en",
        workspaceName: "Acme",
        inviterName: "Ada",
      }),
    ).rejects.toThrow(EmailNotConfiguredError);

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("person@example.org");
    expect(lines[0]).not.toContain("@example.org");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      msg: "email not sent (invitation): SMTP not configured",
      kind: "invitation",
    });
  });
});
