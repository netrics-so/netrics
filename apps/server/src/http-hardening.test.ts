import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp } from "./app.js";
import type { AuthService } from "./auth/index.js";
import { loadConfig } from "./env.js";

// No database: a stub auth service and a lazy (never used) connection.
const noSession: AuthService = {
  handle: async (_request, reply) => {
    await reply.code(404).send();
  },
  getSessionIdentity: async () => null,
  emailConfirmation: "off",
  confirmEmail: async () => null,
  sendConfirmation: async () => "signed_out",
};

let app: FastifyInstance;

beforeAll(async () => {
  const config = loadConfig({
    LOG_LEVEL: "silent",
    BETTER_AUTH_URL: "http://localhost:3001",
    WEB_ORIGIN: "http://localhost:3000",
  });
  app = await buildApp(config, {
    authService: noSession,
    checkDb: async () => true,
  });
  app.get("/test/boom", async () => {
    throw new Error(
      'duplicate key value violates unique constraint "memberships_pkey" (workspace 5f1c)',
    );
  });
  // A lost database connection as postgres.js and PostgreSQL report it,
  // also wrapped the way drizzle wraps query errors (#538).
  app.get<{ Params: { code: string } }>("/test/lost/:code", async (request) => {
    const error = Object.assign(new Error("terminating connection"), {
      code: request.params.code,
    });
    throw request.params.code === "wrapped"
      ? new Error("Failed query: select 1", {
          cause: Object.assign(new Error("write CONNECTION_CLOSED"), {
            code: "CONNECTION_CLOSED",
          }),
        })
      : error;
  });
  app.get("/test/request-id", async (request) => ({ id: request.id }));
  app.post("/test/echo", async (request) => request.body);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("error responses", () => {
  it("never expose internal error messages", async () => {
    const response = await app.inject({ url: "/test/boom" });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "internal_error" });
    expect(response.body).not.toContain("memberships_pkey");
  });

  it("answer 503 with Retry-After when the database connection was lost (#538)", async () => {
    for (const code of [
      "CONNECTION_CLOSED",
      "CONNECTION_DESTROYED",
      "57P01",
      "57P02",
      "57P03",
      "wrapped",
    ]) {
      const response = await app.inject({ url: `/test/lost/${code}` });
      expect(response.statusCode, code).toBe(503);
      expect(response.headers["retry-after"]).toBe("5");
      expect(response.json()).toEqual({ error: "database_unavailable" });
      expect(response.body).not.toContain("terminating");
    }
    // Other database errors stay internal errors.
    for (const code of ["23505", "40001", "CONNECT_TIMEOUT"]) {
      const response = await app.inject({ url: `/test/lost/${code}` });
      expect(response.statusCode, code).toBe(500);
      expect(response.headers["retry-after"]).toBeUndefined();
      expect(response.json()).toEqual({ error: "internal_error" });
    }
  });

  it("map client errors to stable codes", async () => {
    const malformed = await app.inject({
      method: "POST",
      url: "/test/echo",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toEqual({ error: "invalid_request" });

    const missing = await app.inject({ url: "/nope" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "not_found" });
  });
});

describe("security headers", () => {
  it("are set on every response", async () => {
    const response = await app.inject({ url: "/health/live" });
    expect(response.headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    });
    // Plain-http development URL: no HSTS.
    expect(response.headers["strict-transport-security"]).toBeUndefined();
  });
});

describe("cross-origin mutations", () => {
  it("rejects a foreign Origin or cross-site fetch before any handler", async () => {
    for (const headers of [
      { origin: "https://evil.example.com" },
      { "sec-fetch-site": "cross-site" },
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/workspaces",
        headers,
        payload: { name: "x" },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: "forbidden_origin" });
    }
  });

  it("authenticates before parsing or validating the body", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/v1/workspaces",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    expect(response.statusCode).toBe(401);
  });

  it("lets the web origin and non-browser clients through to auth", async () => {
    for (const headers of [
      { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" },
      {},
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/v1/workspaces",
        headers,
        payload: { name: "x" },
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it("does not affect safe methods", async () => {
    const response = await app.inject({
      url: "/v1/setup-status",
      headers: { origin: "https://evil.example.com" },
    });
    expect(response.statusCode).not.toBe(403);
  });
});

// ADR 0013 (#158): credentialed CORS for WEB_ORIGIN only; no CORS at all for
// other origins (token clients are server-side, and a separate API host
// offers no browser access).
describe("CORS", () => {
  const WEB = "http://localhost:3000";
  const FOREIGN = "https://evil.example.com";
  const CORS_HEADERS = [
    "access-control-allow-origin",
    "access-control-allow-credentials",
    "access-control-allow-methods",
    "access-control-allow-headers",
  ];

  function preflight(origin: string) {
    return app.inject({
      method: "OPTIONS",
      url: "/v1/workspaces",
      headers: {
        origin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type, authorization",
      },
    });
  }

  it("answers a preflight from the web origin with credentials", async () => {
    const response = await preflight(WEB);
    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(WEB);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers.vary).toContain("Origin");
  });

  it("gives a preflight from another origin no CORS headers", async () => {
    for (const origin of [
      FOREIGN,
      "http://localhost:3000.evil.example",
      "null",
    ]) {
      const response = await preflight(origin);
      expect(response.statusCode).toBe(404);
      for (const name of CORS_HEADERS) {
        expect(response.headers[name]).toBeUndefined();
      }
    }
  });

  it("allows credentials on simple requests from the web origin only", async () => {
    const web = await app.inject({
      url: "/v1/setup-status",
      headers: { origin: WEB },
    });
    expect(web.headers["access-control-allow-origin"]).toBe(WEB);
    expect(web.headers["access-control-allow-credentials"]).toBe("true");

    for (const headers of [
      { origin: FOREIGN },
      { origin: FOREIGN, authorization: "Bearer nt_not-a-real-token" },
      {},
    ]) {
      for (const url of ["/v1/setup-status", "/v1/me", "/health/live"]) {
        const response = await app.inject({ url, headers });
        for (const name of CORS_HEADERS) {
          expect(response.headers[name]).toBeUndefined();
        }
      }
    }
  });
});

describe("request ids", () => {
  it("keep log-safe client ids and replace anything else", async () => {
    const kept = await app.inject({
      url: "/test/request-id",
      headers: { "x-request-id": "trace-abc_123.4" },
    });
    expect(kept.json()).toEqual({ id: "trace-abc_123.4" });

    for (const bad of ['evil"}\n{"level":60', "x".repeat(500)]) {
      const replaced = await app.inject({
        url: "/test/request-id",
        headers: { "x-request-id": bad },
      });
      expect(replaced.json<{ id: string }>().id).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});
