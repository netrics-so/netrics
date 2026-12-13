import { describe, expect, it } from "vitest";

import {
  customApiCredentialHeader,
  customApiUrlHasCredentials,
} from "./definition.js";

describe("customApiUrlHasCredentials (#1188, #1197)", () => {
  it.each([
    "https://me:sk_live@api.example.test",
    "https://me@api.example.test/v1",
    "https://:sk_live@api.example.test",
    " https://me:sk_live@api.example.test ",
    // Typed without the scheme, as the builder's field takes it (#1197).
    "me:sk_live@api.example.test",
    "me:sk_live@api.example.test/v1",
    "me@api.example.test",
    "//me:sk_live@api.example.test",
    "http://me:sk_live@api.example.test",
    "https:/me:sk_live@api.example.test",
  ])("finds the login in %s", (url) => {
    expect(customApiUrlHasCredentials(url)).toBe(true);
  });

  it.each([
    "https://api.example.test",
    "api.example.test/v1",
    "api.example.test:8443/v1",
    "https://api.example.test/v1?mail=me@example.test",
    "https://api.example.test/@me",
    "",
    "not a url",
  ])("finds none in %s", (url) => {
    expect(customApiUrlHasCredentials(url)).toBe(false);
  });
});

describe("customApiCredentialHeader", () => {
  it("names the login headers in any case, trimmed", () => {
    expect(customApiCredentialHeader(" Authorization ")).toBe(true);
    expect(customApiCredentialHeader("COOKIE")).toBe(true);
    expect(customApiCredentialHeader("X-Authorization-Hint")).toBe(false);
  });
});
