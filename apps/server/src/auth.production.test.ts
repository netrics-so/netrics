import { randomBytes } from "node:crypto";

import type { FastifyInstance } from "fastify";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDatabase, type Database } from "@netrics/database";

import { buildApp } from "./app.js";
import { createAuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";
import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
} from "./test-db.js";

// The API as configured for the hosted service: production mode, https
// public URLs, real secrets, open sign-up and no SMTP transport.

let app: FastifyInstance;
let db: Database;
const logLines: string[] = [];

beforeAll(async () => {
  const testDb = await createTestDatabase();
  const config = loadConfig({
    NODE_ENV: "production",
    NETRICS_SIGNUP: "open",
    DATABASE_URL: testDb.appUrl,
    BETTER_AUTH_URL: "https://netrics.example.com",
    WEB_ORIGIN: "https://netrics.example.com",
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    LOG_LEVEL: "silent",
  });
  db = createDatabase(testDb.appUrl);
  const logger = pino(
    { level: "info" },
    { write: (line: string) => logLines.push(line) },
  );
  app = await buildApp(config, {
    db,
    checkDb: async () => true,
    // No mailer override: production without SMTP must pick the refusing one.
    authService: createAuthService(config, db, { logger }),
  });
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

afterAll(async () => {
  await app.close();
  await db.$client.end({ timeout: 5 }).catch(() => undefined);
});

describe("production auth configuration", () => {
  it("issues a Secure session cookie", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: "https://netrics.example.com" },
      payload: {
        name: "Prod User",
        email: "prod-user@example.com",
        password: "password-12345",
      },
    });
    expect(response.statusCode).toBe(200);
    const header = response.headers["set-cookie"];
    const cookies = (Array.isArray(header) ? header : [header]).filter(
      (c): c is string => typeof c === "string",
    );
    const session = cookies.find((c) => c.includes("session_token="));
    expect(session).toBeDefined();
    expect(session).toMatch(/;\s*Secure/i);
  });

  it("does not send or log a password reset link without SMTP", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      headers: { origin: "https://netrics.example.com" },
      payload: {
        email: "prod-user@example.com",
        redirectTo: "https://netrics.example.com/reset",
      },
    });
    // The same answer as for an address without an account (no account
    // enumeration): the send runs after it (auth/index.ts
    // sendResetPassword), so its failure cannot change the answer. What
    // matters is that the refusing mailer ran and the link never reached
    // the logs.
    expect(response.statusCode).toBe(200);
    await vi.waitFor(() =>
      expect(logLines.join("\n")).toContain("password reset email not sent"),
    );
    const logs = logLines.join("\n");
    expect(logs).toContain("SMTP not configured");
    const failure = logLines.find((line) =>
      line.includes("password reset email not sent"),
    )!;
    expect(failure).not.toContain("prod-user@example.com");
    expect(logs).not.toMatch(/reset-password\/[A-Za-z0-9]/);
    expect(logs).not.toMatch(/token=/);
  });
});
