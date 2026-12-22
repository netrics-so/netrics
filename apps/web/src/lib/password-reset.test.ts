import { describe, expect, it } from "vitest";

import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  isInvalidTokenError,
  newPasswordProblem,
  readResetLink,
  resetPasswordRedirect,
} from "./password-reset";

describe("resetPasswordRedirect", () => {
  it("builds the page URL on the given origin", () => {
    expect(resetPasswordRedirect("https://app.example.com")).toBe(
      "https://app.example.com/reset-password",
    );
    expect(resetPasswordRedirect("http://localhost:3000")).toBe(
      "http://localhost:3000/reset-password",
    );
  });
});

describe("readResetLink", () => {
  it("reads the token of a valid link", () => {
    expect(readResetLink({ token: "abc123" })).toEqual({
      kind: "ready",
      token: "abc123",
    });
    expect(readResetLink({ token: ["abc123", "other"] })).toEqual({
      kind: "ready",
      token: "abc123",
    });
  });

  it("treats better-auth's error marker as an invalid link", () => {
    expect(readResetLink({ error: "INVALID_TOKEN" })).toEqual({
      kind: "invalid",
    });
    expect(readResetLink({ error: "INVALID_TOKEN", token: "abc" })).toEqual({
      kind: "invalid",
    });
  });

  it("reports a missing token", () => {
    expect(readResetLink({})).toEqual({ kind: "missing" });
    expect(readResetLink({ token: "  " })).toEqual({ kind: "missing" });
  });
});

describe("newPasswordProblem", () => {
  it("accepts a password from 8 to 128 characters, typed once", () => {
    expect(
      newPasswordProblem("x".repeat(PASSWORD_MIN_LENGTH), "en"),
    ).toBeNull();
    expect(
      newPasswordProblem("x".repeat(PASSWORD_MAX_LENGTH), "en"),
    ).toBeNull();
  });

  it("rejects a too short one, the empty one included", () => {
    expect(newPasswordProblem("x".repeat(PASSWORD_MIN_LENGTH - 1), "en")).toBe(
      "Use at least 8 characters.",
    );
    expect(newPasswordProblem("", "en")).toBe("Use at least 8 characters.");
  });

  it("rejects a too long one", () => {
    expect(newPasswordProblem("x".repeat(PASSWORD_MAX_LENGTH + 1), "en")).toBe(
      "Use at most 128 characters.",
    );
  });

  it("counts as the API does (String.length), spaces included", () => {
    expect(newPasswordProblem("        ", "en")).toBeNull();
    // Four emoji are eight UTF-16 units, as better-auth counts them.
    expect(newPasswordProblem("😀😀😀😀", "en")).toBeNull();
  });

  it("words problems in German", () => {
    expect(newPasswordProblem("kurz", "de")).toBe(
      "Verwende mindestens 8 Zeichen.",
    );
    expect(newPasswordProblem("x".repeat(129), "de")).toBe(
      "Verwende höchstens 128 Zeichen.",
    );
  });
});

describe("reset errors", () => {
  it("recognizes an unusable link", () => {
    expect(isInvalidTokenError({ status: 400, code: "INVALID_TOKEN" })).toBe(
      true,
    );
    expect(
      isInvalidTokenError({ status: 400, code: "PASSWORD_TOO_SHORT" }),
    ).toBe(false);
  });
});
