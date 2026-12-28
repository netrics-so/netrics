import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { netscapeJar, readToken, scrub } from "./setup-walk.ts";

/*
 * The parts of the self-host walk (#1373) that run without a stack: the
 * token is read from a file and never shown, and the session the browser
 * ends with is handed to curl in its cookie file format.
 */

const dir = mkdtempSync(path.join(tmpdir(), "setup-walk-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const token = "0123456789abcdef".repeat(3);

describe("readToken", () => {
  it("reads install.sh's token (48 hex characters) from its file", () => {
    const file = path.join(dir, "token");
    writeFileSync(file, `${token}\n`);
    expect(readToken(file)).toBe(token);
  });

  it("refuses anything else without repeating what it read", () => {
    const file = path.join(dir, "not-a-token");
    writeFileSync(file, "secret-looking-thing");
    expect(() => readToken(file)).toThrow(/no setup token/);
    try {
      readToken(file);
    } catch (error) {
      expect(String(error)).not.toContain("secret-looking-thing");
    }
  });
});

describe("scrub", () => {
  it("removes the token and its first characters from a text", () => {
    const text = `page.goto: net::ERR at https://localhost/setup?token=${token}\nprefix ${token.slice(0, 8)} and end`;
    const clean = scrub(text, token);
    expect(clean).not.toContain(token.slice(0, 8));
    expect(clean).toContain("https://localhost/setup?token=[setup token]");
  });

  it("leaves a text without the token as it is", () => {
    expect(scrub("nothing to hide", token)).toBe("nothing to hide");
  });
});

describe("netscapeJar", () => {
  it("writes the browser's cookies as curl reads them", () => {
    const jar = netscapeJar([
      {
        name: "__Secure-better-auth.session_token",
        value: "abc.def",
        domain: "localhost",
        path: "/",
        expires: 1_900_000_000.5,
        httpOnly: true,
        secure: true,
      },
      {
        name: "plain",
        value: "1",
        domain: ".example.com",
        path: "/x",
        expires: -1,
        httpOnly: false,
        secure: false,
      },
    ]);
    expect(jar.split("\n")).toEqual([
      "# Netscape HTTP Cookie File",
      "#HttpOnly_localhost\tFALSE\t/\tTRUE\t1900000000\t__Secure-better-auth.session_token\tabc.def",
      ".example.com\tTRUE\t/x\tFALSE\t0\tplain\t1",
      "",
    ]);
  });
});
