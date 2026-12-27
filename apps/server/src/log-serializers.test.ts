import { DrizzleQueryError } from "drizzle-orm/errors";
import pino from "pino";
import { describe, expect, it } from "vitest";

import {
  errorSerializer,
  logSerializers,
  redactUrl,
} from "./log-serializers.js";

// Bound query values never reach a log line (#217 review, M1).

function driverError(): Error {
  const cause = Object.assign(
    new Error('new row violates check constraint "x"'),
    {
      code: "23514",
      parameters: ["Private Name.png", "\\x89504e47secret"],
    },
  );
  return new DrizzleQueryError(
    'insert into "workspace_images" ("name", "content") values ($1, $2)',
    ["Private Name.png", Buffer.from("\x89PNG secret bytes")],
    cause,
  );
}

describe("log serializers", () => {
  it("drop drizzle params and postgres parameters, keep the SQL", () => {
    const error = driverError();
    // drizzle-orm repeats the values in the message and the stack.
    expect(error.message).toContain("Private Name.png");
    const text = JSON.stringify(errorSerializer(error));
    expect(text).not.toContain("Private Name");
    expect(text).not.toContain("secret");
    expect(text).toContain('insert into \\"workspace_images\\"');
  });

  it("apply to a pino logger's err field", () => {
    const lines: string[] = [];
    const logger = pino(
      { serializers: logSerializers },
      { write: (line: string) => lines.push(line) },
    );
    logger.error({ err: driverError() }, "unhandled error");
    expect(lines.join("")).not.toContain("Private Name");
    expect(lines.join("")).not.toContain("secret");
    expect(lines.join("")).toContain("Failed query");
  });
});

// Tokens in a request URL never reach a log line (#1341): the request
// serializer keeps the path and the query's parameter names only.
describe("request serializer", () => {
  const TOKEN = "eyJhbGciOiJIUzI1NiJ9.c2VjcmV0LXBheWxvYWQ.s1gn4tur3-v4lue";

  function logged(url: string): string {
    const lines: string[] = [];
    const logger = pino(
      { serializers: logSerializers },
      { write: (line: string) => lines.push(line) },
    );
    logger.info(
      {
        req: {
          method: "GET",
          url,
          headers: {},
          host: "api.example.com",
          ip: "192.0.2.1",
          socket: { remotePort: 1234 },
        },
      },
      "incoming request",
    );
    return lines.join("");
  }

  /** Every substring of the token of 8 characters or more. */
  function pieces(secret: string): string[] {
    const out: string[] = [];
    for (let i = 0; i + 8 <= secret.length; i += 1) {
      out.push(secret.slice(i, i + 8));
    }
    return out;
  }

  it("a request with a token in its query logs no value", () => {
    const line = logged(
      `/api/auth/verify-email?token=${TOKEN}&next=%2Fw%2Fabc&callbackURL=https%3A%2F%2Fapp.example.com`,
    );
    for (const piece of pieces(TOKEN)) {
      expect(line).not.toContain(piece);
    }
    expect(line).not.toContain("app.example.com");
    expect(line).not.toContain("%2Fw%2Fabc");
    const { req } = JSON.parse(line) as { req: Record<string, unknown> };
    expect(req).toEqual({
      method: "GET",
      url: "/api/auth/verify-email?token=[redacted]&next=[redacted]&callbackURL=[redacted]",
      host: "api.example.com",
      remoteAddress: "192.0.2.1",
      remotePort: 1234,
    });
  });

  it("a token in the path of a reset link or an invitation is replaced", () => {
    for (const url of [
      `/api/auth/reset-password/${TOKEN}?callbackURL=x`,
      `/v1/invitations/${TOKEN}`,
      `/v1/invitations/${TOKEN}/accept`,
      `/x?${TOKEN}`,
    ]) {
      const line = logged(url);
      for (const piece of pieces(TOKEN)) {
        expect(line, url).not.toContain(piece);
      }
    }
    expect(redactUrl(`/api/auth/reset-password/${TOKEN}?callbackURL=x`)).toBe(
      "/api/auth/reset-password/[redacted]?callbackURL=[redacted]",
    );
    expect(redactUrl(`/v1/invitations/${TOKEN}/accept`)).toBe(
      "/v1/invitations/[redacted]/accept",
    );
    expect(redactUrl(`/x?${TOKEN}`)).toBe("/x?[redacted]");
  });

  it("an absolute-form URL logs no path token", () => {
    for (const url of [
      `http://api.example.com/v1/invitations/${TOKEN}`,
      `https://api.example.com:8443/api/auth/reset-password/${TOKEN}?callbackURL=x`,
    ]) {
      const line = logged(url);
      for (const piece of pieces(TOKEN)) {
        expect(line, url).not.toContain(piece);
      }
    }
    expect(redactUrl(`http://api.example.com/v1/invitations/${TOKEN}`)).toBe(
      "/v1/invitations/[redacted]",
    );
  });

  it("a doubled slash or an encoded one logs no path token", () => {
    for (const url of [
      `//v1/invitations/${TOKEN}`,
      `/v1//invitations/${TOKEN}/accept`,
      `/api/auth/reset-password//${TOKEN}`,
      `/v1/invitations%2F${TOKEN}`,
      `/v1/%69nvitations/${TOKEN}`,
    ]) {
      const line = logged(url);
      for (const piece of pieces(TOKEN)) {
        expect(line, url).not.toContain(piece);
      }
    }
    expect(redactUrl(`//v1/invitations/${TOKEN}/accept`)).toBe(
      "/v1/invitations/[redacted]/accept",
    );
  });

  it("a URL it cannot parse is not logged", () => {
    for (const url of [
      `/v1/invitations/%ZZ${TOKEN}`,
      `/v1/invitations/%E0%A4${TOKEN}`,
      `/v1/invitations/${TOKEN}%`,
      `${TOKEN}`,
      `*${TOKEN}`,
      `http://${TOKEN}`,
    ]) {
      const line = logged(url);
      for (const piece of pieces(TOKEN)) {
        expect(line, url).not.toContain(piece);
      }
      expect(redactUrl(url), url).toBe("[unparseable]");
    }
  });

  it("a URL without a secret keeps its path", () => {
    expect(redactUrl("/v1/workspaces/w1/invitations/i1")).toBe(
      "/v1/workspaces/w1/invitations/i1",
    );
    expect(redactUrl("/health/live")).toBe("/health/live");
    expect(redactUrl("/v1/me?")).toBe("/v1/me");
  });
});
