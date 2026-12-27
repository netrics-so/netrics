import { randomUUID } from "node:crypto";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as authSchema from "./auth-schema.js";
import * as schema from "./schema.js";
import {
  AUDIT_EVENT_RETENTION_MONTHS,
  pruneRevokedDevices,
  pruneSecurityRecords,
  REVOKED_DEVICE_RETENTION_DAYS,
  SECURITY_RETENTION,
  type SecurityRetentionPolicy,
} from "./security-retention.js";
import {
  createTestDatabase,
  type TestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// #163: the privacy policy keeps security events (sign-ins with IP address
// and browser) for 12 months. Every case runs against a fixed clock, far from
// the wall clock, so the cutoffs come from `now` and not from the database.
const NOW = new Date("2031-03-15T12:00:00.000Z");

function roleUrl(base: string, role: string): string {
  const url = new URL(base);
  url.username = role;
  url.password = role;
  return url.toString();
}

/** `NOW` shifted by whole months (negative: earlier) plus milliseconds. */
function at(months: number, ms = 0): Date {
  const date = new Date(NOW);
  date.setUTCMonth(date.getUTCMonth() + months);
  return new Date(date.getTime() + ms);
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let testDb: TestDatabase;
let admin: postgres.Sql;
let schedulerClient: postgres.Sql;
let appClient: postgres.Sql;
let schedulerDb: PostgresJsDatabase<typeof schema & typeof authSchema>;
let workspaceId: string;
let authUserId: string;
let domainUserId: string;

async function auditEvent(
  createdAt: Date,
  workspace: string | null = workspaceId,
): Promise<string> {
  const [row] = await admin`
    insert into audit_events (workspace_id, action, metadata, created_at)
    values (${workspace}, 'auth.login',
            ${admin.json({ ipAddress: "203.0.113.7", userAgent: "Safari" })},
            ${createdAt.toISOString()}::timestamptz)
    returning id`;
  return row!.id as string;
}

async function auditEventIds(): Promise<string[]> {
  const rows = await admin`select id from audit_events order by created_at`;
  return rows.map((row) => row.id as string);
}

// better-auth stores auth.* timestamps as UTC wall-clock values.
function utc(date: Date): string {
  return date.toISOString().slice(0, -1);
}

async function session(createdAt: Date, expiresAt: Date): Promise<string> {
  const id = randomUUID();
  await admin`
    insert into auth.session
      (id, expires_at, token, created_at, updated_at, ip_address, user_agent,
       user_id)
    values (${id}, ${utc(expiresAt)}::timestamp, ${randomUUID()},
            ${utc(createdAt)}::timestamp, ${utc(createdAt)}::timestamp,
            '203.0.113.7', 'Safari', ${authUserId})`;
  return id;
}

async function rateLimit(lastRequest: Date): Promise<string> {
  const id = randomUUID();
  await admin`
    insert into auth.rate_limit (id, key, count, last_request)
    values (${id}, ${`203.0.113.7/sign-in/${id}`}, 1,
            ${lastRequest.getTime()})`;
  return id;
}

async function pairing(expiresAt: Date): Promise<string> {
  const [row] = await admin`
    insert into device_pairings
      (code_hash, poll_secret_hash, client_key, expires_at)
    values (${randomUUID()}, 'p', 'hashed-ip',
            ${expiresAt.toISOString()}::timestamptz)
    returning id`;
  return row!.id as string;
}

/** A confirmation mail record (client IP) written at `createdAt`. */
async function emailSend(createdAt: Date): Promise<string> {
  const [row] = await admin`
    insert into email_confirmation_sends
      (user_id, kind, client_address, created_at)
    values (${domainUserId}, 'send', '203.0.113.7',
            ${createdAt.toISOString()}::timestamptz)
    returning id`;
  return row!.id as string;
}

async function ids(
  table:
    | "auth.session"
    | "auth.rate_limit"
    | "device_pairings"
    | "email_confirmation_sends",
): Promise<string[]> {
  const rows = await admin.unsafe(`select id from ${table} order by id`);
  return rows.map((row) => row.id as string);
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  admin = postgres(testDb.adminUrl, { max: 1 });
  schedulerClient = postgres(roleUrl(testDb.adminUrl, "netrics_scheduler"), {
    max: 1,
  });
  appClient = postgres(testDb.appUrl, { max: 1 });
  schedulerDb = drizzle(schedulerClient, {
    schema: { ...schema, ...authSchema },
  });

  const [workspace] =
    await admin`insert into workspaces (name) values ('W') returning id`;
  workspaceId = workspace!.id as string;
  authUserId = randomUUID();
  await admin`
    insert into auth.user (id, name, email, updated_at)
    values (${authUserId}, 'U', 'u@example.com', now())`;
  const [user] = await admin`
    insert into users (auth_user_id, email, display_name)
    values (${authUserId}, 'u@example.com', 'U')
    returning id`;
  domainUserId = user!.id as string;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await admin.end({ timeout: 5 }).catch(() => undefined);
  await schedulerClient.end({ timeout: 5 }).catch(() => undefined);
  await appClient.end({ timeout: 5 }).catch(() => undefined);
});

beforeEach(async () => {
  await admin`delete from audit_events`;
  await admin`delete from auth.session`;
  await admin`delete from auth.rate_limit`;
  await admin`delete from device_pairings`;
  await admin`delete from devices`;
  await admin`delete from email_confirmation_sends`;
});

describe("pruneSecurityRecords", () => {
  it("keeps audit events for 12 months", () => {
    expect(AUDIT_EVENT_RETENTION_MONTHS).toBe(12);
    expect(SECURITY_RETENTION.auditEventsMonths).toBe(12);
  });

  it("deletes audit events older than 12 months and keeps recent ones", async () => {
    const yearAndADay = await auditEvent(at(-12, -DAY));
    const justPast = await auditEvent(at(-12, -1000));
    const installation = await auditEvent(at(-14), null);
    const justInside = await auditEvent(at(-12, 1000));
    const lastMonth = await auditEvent(at(-1));
    const today = await auditEvent(at(0, -HOUR));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.auditEventsDeleted).toBe(3);
    expect(await auditEventIds()).toEqual([justInside, lastMonth, today]);
    expect(await auditEventIds()).not.toContain(yearAndADay);
    expect(await auditEventIds()).not.toContain(justPast);
    expect(await auditEventIds()).not.toContain(installation);
  });

  it("cuts off by the clock it is given, not the database's", async () => {
    // A year-old event by the wall clock is recent by a clock in 2020.
    await admin`
      insert into audit_events (workspace_id, action, created_at)
      values (${workspaceId}, 'auth.login', now() - interval '13 months')`;
    const result = await pruneSecurityRecords(
      schedulerDb,
      new Date("2020-01-01T00:00:00.000Z"),
    );
    expect(result.auditEventsDeleted).toBe(0);
    expect(await auditEventIds()).toHaveLength(1);
  });

  it("deletes at most one batch per table per call", async () => {
    for (let i = 0; i < 5; i++) {
      await auditEvent(at(-13, -i * HOUR));
      await rateLimit(new Date(NOW.getTime() - 2 * DAY - i));
    }
    const recent = await auditEvent(at(-1));
    const policy: SecurityRetentionPolicy = { ...SECURITY_RETENTION, batch: 2 };

    const counts = [];
    for (let call = 0; call < 4; call++) {
      const result = await pruneSecurityRecords(schedulerDb, NOW, policy);
      counts.push([result.auditEventsDeleted, result.rateLimitsDeleted]);
    }

    expect(counts).toEqual([
      [2, 2],
      [2, 2],
      [1, 1],
      [0, 0],
    ]);
    expect(await auditEventIds()).toEqual([recent]);
    expect(await ids("auth.rate_limit")).toEqual([]);
  });

  it("deletes sessions a day after they expire and keeps live ones", async () => {
    const longExpired = await session(
      at(-1),
      new Date(NOW.getTime() - 2 * DAY),
    );
    const justExpired = await session(at(-1), new Date(NOW.getTime() - HOUR));
    const live = await session(at(0, -DAY), new Date(NOW.getTime() + 6 * DAY));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.sessionsDeleted).toBe(1);
    expect(await ids("auth.session")).toEqual([justExpired, live].sort());
    expect(await ids("auth.session")).not.toContain(longExpired);
  });

  it("clears the sign-in IP and browser of sessions older than 12 months", async () => {
    const yearOld = await session(at(-13), new Date(NOW.getTime() + 6 * DAY));
    const recent = await session(at(-11), new Date(NOW.getTime() + 6 * DAY));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.sessionAddressesCleared).toBe(1);
    const rows = await admin`
      select id, ip_address, user_agent from auth.session order by id`;
    const byId = new Map(rows.map((row) => [row.id as string, row]));
    // Still signed in; only the sign-in IP and browser are gone.
    expect(byId.get(yearOld)).toMatchObject({
      ip_address: null,
      user_agent: null,
    });
    expect(byId.get(recent)).toMatchObject({
      ip_address: "203.0.113.7",
      user_agent: "Safari",
    });
    // Already cleared rows are not counted again.
    const again = await pruneSecurityRecords(schedulerDb, NOW);
    expect(again.sessionAddressesCleared).toBe(0);
  });

  it("deletes rate-limit counters idle for a day and keeps active ones", async () => {
    await rateLimit(new Date(NOW.getTime() - DAY - 1000));
    const active = await rateLimit(new Date(NOW.getTime() - 60_000));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.rateLimitsDeleted).toBe(1);
    expect(await ids("auth.rate_limit")).toEqual([active]);
  });

  it("deletes device pairings a day after they expire", async () => {
    await pairing(new Date(NOW.getTime() - 2 * DAY));
    const pending = await pairing(new Date(NOW.getTime() + 5 * 60_000));
    const justExpired = await pairing(new Date(NOW.getTime() - HOUR));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.devicePairingsDeleted).toBe(1);
    expect(await ids("device_pairings")).toEqual([pending, justExpired].sort());
  });

  it("deletes email sends older than 24 hours and counts them; keeps younger ones", async () => {
    await emailSend(new Date(NOW.getTime() - 2 * DAY));
    await emailSend(new Date(NOW.getTime() - DAY - 1000));
    const young = await emailSend(new Date(NOW.getTime() - DAY + 60_000));
    const recent = await emailSend(new Date(NOW.getTime() - 60_000));

    const result = await pruneSecurityRecords(schedulerDb, NOW);

    expect(result.emailSendsDeleted).toBe(2);
    expect(await ids("email_confirmation_sends")).toEqual(
      [young, recent].sort(),
    );
  });

  it("is callable by the scheduler role only", async () => {
    await expect(
      appClient`select * from prune_security_records(now(), '1 day', '1 day', 1)`,
    ).rejects.toThrow(/permission denied/);
  });

  it("leaves audit events append-only for the app role", async () => {
    await auditEvent(at(-13));
    await appClient`delete from audit_events`.catch(() => undefined);
    expect(await auditEventIds()).toHaveLength(1);
  });
});

/** A screen, revoked at `revokedAt` (null: still paired), with a pairing. */
async function device(revokedAt: Date | null): Promise<string> {
  const [row] = await admin`
    insert into devices (workspace_id, name, platform, app_version, revoked_at)
    values (${workspaceId}, 'Lobby TV', 'tvos', '1.0.0',
            ${revokedAt?.toISOString() ?? null}::timestamptz)
    returning id`;
  const id = row!.id as string;
  await admin`
    insert into device_pairings
      (code_hash, poll_secret_hash, client_key, expires_at, device_id, approved_at)
    values (${randomUUID()}, 'p', 'hashed-ip', ${NOW.toISOString()}::timestamptz,
            ${id}, ${NOW.toISOString()}::timestamptz)`;
  return id;
}

async function deviceIds(): Promise<string[]> {
  const rows = await admin`select id from devices order by id`;
  return rows.map((row) => row.id as string);
}

describe("pruneRevokedDevices (removed screens, owner decision 2026-11-08)", () => {
  it("keeps removed screens for 90 days", () => {
    expect(REVOKED_DEVICE_RETENTION_DAYS).toBe(90);
  });

  it("deletes screens revoked more than 90 days ago with their pairings, and keeps the rest", async () => {
    const old = await device(new Date(NOW.getTime() - 90 * DAY - 1000));
    const recent = await device(new Date(NOW.getTime() - 89 * DAY));
    const paired = await device(null);

    expect(await pruneRevokedDevices(schedulerDb, NOW)).toBe(1);

    expect(await deviceIds()).toEqual([recent, paired].sort());
    const pairings = await admin`
      select device_id from device_pairings where device_id = ${old}`;
    expect(pairings).toHaveLength(0);
  });

  it("cuts off by the clock it is given and deletes one batch per call", async () => {
    for (let i = 0; i < 3; i++)
      await device(new Date(NOW.getTime() - 100 * DAY));
    // A year earlier, nothing is old enough yet.
    expect(
      await pruneRevokedDevices(
        schedulerDb,
        new Date(NOW.getTime() - 365 * DAY),
      ),
    ).toBe(0);
    expect(await pruneRevokedDevices(schedulerDb, NOW, 90, 2)).toBe(2);
    expect(await pruneRevokedDevices(schedulerDb, NOW, 90, 2)).toBe(1);
    expect(await deviceIds()).toEqual([]);
  });

  it("is callable by the scheduler role only", async () => {
    await expect(
      appClient`select prune_revoked_devices(now(), '1 day', 1)`,
    ).rejects.toThrow(/permission denied/);
  });
});
