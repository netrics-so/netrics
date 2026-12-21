import { describe, expect, it } from "vitest";

import { CLOSED_AUTH_PATHS, isClosedAuthPath } from "./closed-paths.js";

// The bridge refuses the library's resend, verify and change-of-address
// routes in every spelling (Review Focus 1).

describe("isClosedAuthPath", () => {
  it.each(CLOSED_AUTH_PATHS)("%s is closed in every spelling", (path) => {
    const name = path.slice(1);
    const spellings = [
      `/api/auth${path}`,
      `/api/auth${path}/`,
      `/api/auth/${path}`,
      `//api//auth//${name}//`,
      `/api/auth/${name.toUpperCase()}`,
      `/API/Auth/${name[0]!.toUpperCase()}${name.slice(1)}`,
      `/api/auth/%${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
      `/api/auth/%25${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
      `/api/auth/${name.replace("-", "%2D")}`,
      `/api/auth${path}/sub`,
      `/api/auth${path}?token=x`,
      `/api/auth/x/..${path}`,
      `/api/auth/.${path}`,
      `/api/auth\\${name}`,
      `/api/auth${path}%3Fx=1`,
      `/api/auth${path}%23x`,
    ];
    for (const spelling of spellings) {
      expect(isClosedAuthPath(spelling), spelling).toBe(true);
    }
  });

  it("closes the spellings named in the review focus", () => {
    for (const spelling of [
      "/api/auth/verify-email/",
      "/api/auth//verify-email",
      "/api/auth/Verify-Email",
      "/api/auth/%76erify-email",
    ]) {
      expect(isClosedAuthPath(spelling), spelling).toBe(true);
    }
  });

  it("closes a path that does not decode", () => {
    expect(isClosedAuthPath("/api/auth/%zz")).toBe(true);
    expect(isClosedAuthPath("/api/auth/verify%zz-email")).toBe(true);
  });

  it("closes a path that leaves /api/auth", () => {
    expect(isClosedAuthPath("/api/auth/../verify-email")).toBe(true);
  });

  it("leaves every other library path open", () => {
    for (const path of [
      "/api/auth/sign-in/email",
      "/api/auth/sign-up/email",
      "/api/auth/get-session",
      "/api/auth/sign-out",
      "/api/auth/change-password",
      "/api/auth/request-password-reset",
      "/api/auth/reset-password",
      "/api/auth/verify-emailx",
      "/api/auth/change-emails",
      "/api/auth/sign-in/email?verify-email",
    ]) {
      expect(isClosedAuthPath(path), path).toBe(false);
    }
  });
});
