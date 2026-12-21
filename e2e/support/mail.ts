import postgres from "postgres";

import { ORIGIN } from "./origin.ts";
import { ownerUrl } from "./owner-db.ts";
import { MAIL_SINK_PORT_VARIABLE } from "./stack.ts";

/**
 * The journeys' side of the mail sink (e2e/support/mail-sink.ts): read
 * what the stack mailed to an address. Reached with Node's fetch, not a
 * Playwright request, so no mail (and no link in one) enters a trace or a
 * report; an error names the address and counts, never a mail's text.
 */

type SinkMail = { to: string; subject: string; text: string };

const POLL_MS = 200;
const WAIT_MS = 20_000;

function sink(): string {
  const port = process.env[MAIL_SINK_PORT_VARIABLE];
  if (!port)
    throw new Error(
      `${MAIL_SINK_PORT_VARIABLE} is unset: the mail helpers need the stack with the sink (pnpm e2e:mail).`,
    );
  return `http://127.0.0.1:${port}`;
}

async function mailsTo(to: string): Promise<SinkMail[]> {
  const response = await fetch(`${sink()}/mails?to=${encodeURIComponent(to)}`);
  if (!response.ok)
    throw new Error(`The mail sink answered ${response.status}.`);
  return (await response.json()) as SinkMail[];
}

/** How many mails the sink holds for `to`. */
export async function mailCount(to: string): Promise<number> {
  return (await mailsTo(to)).length;
}

/**
 * The first URL in `text` on the web app's origin (the mails' button
 * links are the same URL in the HTML part).
 */
function webLink(text: string): string | null {
  for (const [candidate] of text.matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    try {
      if (new URL(candidate).origin === ORIGIN) return candidate;
    } catch {
      // Not a URL after all.
    }
  }
  return null;
}

/**
 * Waits for a mail to `to` (polling the sink, up to 20 s) and answers its
 * subject, text and link: the first URL of the text on the web app's
 * origin. `subject` takes the first matching mail; `after` skips that many
 * earlier mails to the address (a second mail of the same kind).
 */
export async function waitForMail(
  to: string,
  options: { subject?: RegExp; after?: number } = {},
): Promise<{ subject: string; text: string; link: string }> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const mails = (await mailsTo(to)).slice(options.after ?? 0);
    const mail = mails.find(
      (candidate) =>
        !options.subject || options.subject.test(candidate.subject),
    );
    if (mail) {
      const link = webLink(mail.text);
      if (!link)
        throw new Error(`The mail to ${to} holds no link on ${ORIGIN}.`);
      return { subject: mail.subject, text: mail.text, link };
    }
    if (Date.now() > deadline)
      throw new Error(
        `No mail to ${to}${options.subject ? ` with a subject like ${options.subject}` : ""} within ${WAIT_MS / 1000} s (${mails.length} other mail(s) after the first ${options.after ?? 0}).`,
      );
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/**
 * Marks the account of `email` confirmed straight in the database
 * (auth."user".email_verified), through the owner connection
 * (owner-db.ts): for a journey or seed whose subject is not the
 * confirmation itself.
 */
export async function confirmInDatabase(email: string): Promise<void> {
  const sql = postgres(ownerUrl(), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql`
      update auth."user" set email_verified = true
      where email = ${email.toLowerCase()}
      returning id`;
    if (rows.length !== 1)
      throw new Error(
        `confirmInDatabase: ${rows.length} accounts under ${email}, not one.`,
      );
  } finally {
    await sql.end({ timeout: 5 });
  }
}
