import { and, count, eq, gte, like, lt, sql } from "drizzle-orm";

import { hasSqlstate, type Db } from "./context.js";
import * as authSchema from "./auth-schema.js";
import * as schema from "./schema.js";
import { insertAuditEvent } from "./workspaces.js";

/**
 * Address confirmation (milestone 18): one budget for mails to an address
 * nobody has proven yet, and the change of a mistyped address.
 *
 * Every confirmation mail (sign-up's own, a resend) and every address
 * change is a row of `email_confirmation_sends`, counted per account and
 * per client address. Rows older than the longest window are deleted on
 * the next write.
 */

export type EmailSendRefusal = "email_send_limit" | "email_change_limit";

export interface EmailLimit {
  max: number;
  windowMs: number;
}

// Seeds of the two transaction advisory locks (hashtextextended): one per
// account, one per client address.
const ACCOUNT_LOCK_SEED = 1113;
const CLIENT_LOCK_SEED = 1114;

/**
 * Takes one send ("send": a confirmation mail; "change": an address change,
 * which mails the new address) from the budget, or names the limit that
 * refuses it. One transaction under advisory locks on the account and on
 * the client address (always in that order, so two takers cannot wait on
 * each other), so two requests at the same instant cannot both take the
 * last send:
 *
 * - rows older than `keepMs` are deleted;
 * - for "change": `email_change_limit` when the account's "change" rows in
 *   the change window number `changeLimit.max` or more (checked first);
 * - `email_send_limit` when the rows of any kind in the send window number
 *   `sendLimit.max` or more, for this account or for this client address;
 * - else the row is written and null returned.
 */
export async function takeEmailSend(
  db: Db,
  input: {
    userId: string;
    kind: "send" | "change";
    clientAddress: string;
    now: Date;
    sendLimit: EmailLimit;
    changeLimit: EmailLimit;
    keepMs: number;
  },
): Promise<EmailSendRefusal | null> {
  const sends = schema.emailConfirmationSends;
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${input.userId}::uuid::text, ${ACCOUNT_LOCK_SEED}))`,
    );
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${input.clientAddress}, ${CLIENT_LOCK_SEED}))`,
    );
    await tx
      .delete(sends)
      .where(lt(sends.createdAt, new Date(input.now.getTime() - input.keepMs)));

    const since = (windowMs: number) =>
      gte(sends.createdAt, new Date(input.now.getTime() - windowMs));
    const countWhere = async (where: ReturnType<typeof and>) => {
      const [row] = await tx.select({ n: count() }).from(sends).where(where);
      return row?.n ?? 0;
    };

    if (input.kind === "change") {
      const changes = await countWhere(
        and(
          eq(sends.userId, input.userId),
          eq(sends.kind, "change"),
          since(input.changeLimit.windowMs),
        ),
      );
      if (changes >= input.changeLimit.max) {
        return "email_change_limit";
      }
    }
    const byAccount = await countWhere(
      and(eq(sends.userId, input.userId), since(input.sendLimit.windowMs)),
    );
    const byClient = await countWhere(
      and(
        eq(sends.clientAddress, input.clientAddress),
        since(input.sendLimit.windowMs),
      ),
    );
    if (byAccount >= input.sendLimit.max || byClient >= input.sendLimit.max) {
      return "email_send_limit";
    }
    await tx.insert(sends).values({
      userId: input.userId,
      kind: input.kind,
      clientAddress: input.clientAddress,
      createdAt: input.now,
    });
    return null;
  });
}

/**
 * Records sign-up's own confirmation mail as the account's first send
 * (kind "send"). Never refuses: the account and its mail exist already.
 * Rows older than `keepMs` are deleted, as on every write.
 */
export async function recordEmailSend(
  db: Db,
  input: { userId: string; clientAddress: string; now: Date; keepMs: number },
): Promise<void> {
  const sends = schema.emailConfirmationSends;
  await db.transaction(async (tx) => {
    await tx
      .delete(sends)
      .where(lt(sends.createdAt, new Date(input.now.getTime() - input.keepMs)));
    await tx.insert(sends).values({
      userId: input.userId,
      kind: "send",
      clientAddress: input.clientAddress,
      createdAt: input.now,
    });
  });
}

export type EmailChangeOutcome = "changed" | "unusable" | "confirmed";

/** PostgreSQL's unique_violation. */
const UNIQUE_VIOLATION = "23505";

/**
 * Moves a not yet confirmed account to another address: the login record
 * (`auth."user".email`) and the domain user (`users.email`, which
 * invitations and the session identity read) in one transaction, with the
 * installation audit event `auth.email_changed` (`{ from, to }`).
 *
 * - "confirmed": the login record is confirmed (or gone); nothing changes.
 * - "unusable": either table already holds the address; everything is
 *   rolled back.
 * - "changed": both rows hold `email`, the event is written, and every
 *   outstanding password-reset token of the account is deleted: a reset
 *   link mailed to the old address must not outlive the address.
 *
 * `email` must be lower-cased and checked by the caller.
 */
export async function changeUnconfirmedEmail(
  db: Db,
  input: { userId: string; authUserId: string; email: string },
): Promise<EmailChangeOutcome> {
  try {
    return await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ email: schema.users.email })
        .from(schema.users)
        .where(
          and(
            eq(schema.users.id, input.userId),
            eq(schema.users.authUserId, input.authUserId),
          ),
        )
        .for("update");
      if (!before) {
        throw new Error("address change: no domain user for the login record");
      }
      const moved = await tx
        .update(authSchema.user)
        .set({ email: input.email, updatedAt: new Date() })
        .where(
          and(
            eq(authSchema.user.id, input.authUserId),
            eq(authSchema.user.emailVerified, false),
          ),
        )
        .returning({ id: authSchema.user.id });
      if (moved.length === 0) {
        // Nothing was written.
        return "confirmed";
      }
      await tx
        .update(schema.users)
        .set({ email: input.email })
        .where(eq(schema.users.id, input.userId));
      // better-auth stores a reset as identifier `reset-password:<token>`
      // with the login record's id as value, and resolves the account by
      // that id alone. Identifiers are stored plain (no storeIdentifier in
      // auth/index.ts).
      await tx
        .delete(authSchema.verification)
        .where(
          and(
            like(authSchema.verification.identifier, "reset-password:%"),
            eq(authSchema.verification.value, input.authUserId),
          ),
        );
      await insertAuditEvent(tx, {
        workspaceId: null,
        actorUserId: input.userId,
        action: "auth.email_changed",
        target: input.userId,
        metadata: { from: before.email, to: input.email },
      });
      return "changed";
    });
  } catch (error) {
    if (hasSqlstate(error, UNIQUE_VIOLATION)) {
      return "unusable";
    }
    throw error;
  }
}
