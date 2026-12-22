import { describe, expect, it } from "vitest";

import {
  accountHref,
  confirmEmailHref,
  forgotPasswordHref,
  homeHref,
  inviteHref,
  loginHref,
  resetPasswordHref,
  setupHref,
  signupHref,
  statusHref,
} from "./entry-links";

describe("entry-links", () => {
  it("homeHref: / , or the form for another workspace", () => {
    expect(homeHref()).toBe("/");
    expect(homeHref({})).toBe("/");
    expect(homeHref({ new: false })).toBe("/");
    expect(homeHref({ new: true })).toBe("/?new=1");
  });

  it("loginHref: /login, with a safe next only", () => {
    expect(loginHref()).toBe("/login");
    expect(loginHref({})).toBe("/login");
    expect(loginHref({ next: "/workspaces/w1/team" })).toBe(
      "/login?next=%2Fworkspaces%2Fw1%2Fteam",
    );
    expect(loginHref({ next: "/invite/a%20b?x=1" })).toBe(
      "/login?next=%2Finvite%2Fa%2520b%3Fx%3D1",
    );
  });

  it.each([
    "//example.org",
    "/\\host",
    "https://example.org",
    "example.org",
    "",
    "/\t/example.org",
    "/%09/example.org",
    "/invite/a b",
  ])("loginHref: next %j is dropped (Review Focus 5)", (next) => {
    expect(loginHref({ next })).toBe("/login");
  });

  it("the pages outside a workspace", () => {
    expect(signupHref()).toBe("/signup");
    expect(setupHref()).toBe("/setup");
    expect(forgotPasswordHref()).toBe("/forgot-password");
    expect(resetPasswordHref()).toBe("/reset-password");
    expect(confirmEmailHref()).toBe("/confirm-email");
    expect(accountHref()).toBe("/settings/account");
    expect(statusHref()).toBe("/status");
  });

  it("inviteHref: the token as one path segment", () => {
    expect(inviteHref("abc")).toBe("/invite/abc");
    expect(inviteHref("a/b?c")).toBe("/invite/a%2Fb%3Fc");
  });
});
