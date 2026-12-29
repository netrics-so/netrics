/**
 * Focused tests for the web-side session guard. The milestone requires that
 * expired/revoked sessions fail consistently in web and API clients; the API
 * side is covered by the server suites, and getSessionUser is the web side's
 * single decision point: an answer without a valid session means "signed
 * out"; no answer or a failing server (5xx) means "unknown", which
 * requireSession never treats as signed out (#1500). next/headers and next/navigation
 * are mocked so this runs as a plain node test.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

/** The request's headers: its cookie, and the address the proxy names. */
const request = vi.hoisted(() => ({ path: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Map([
      ["cookie", "better-auth.session_token=abc"],
      ...(request.path === null
        ? []
        : [["x-netrics-path", request.path] as [string, string]]),
    ]),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { ApiUnreachableError, getSessionUser, requireSession } from "./session";

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);

afterEach(() => {
  fetchMock.mockReset();
  request.path = null;
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const sessionBody = {
  user: { id: "u1", email: "a@example.com", name: "A" },
  session: { id: "s1" },
};

describe("getSessionUser", () => {
  it("returns the user for a valid session", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, sessionBody));
    const user = await getSessionUser(
      new Headers({ cookie: "better-auth.session_token=abc" }),
    );
    expect(user).toEqual(sessionBody.user);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3001/api/auth/get-session",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("returns null when the API rejects the session (401, e.g. revoked)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, null));
    expect(await getSessionUser(new Headers({ cookie: "cookie" }))).toBeNull();
  });

  it("returns null when the API reports no session (200 with null body, e.g. expired)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, null));
    expect(await getSessionUser(new Headers({ cookie: "cookie" }))).toBeNull();
  });

  it("returns null on malformed or unexpected payloads", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { user: { id: 42 } }));
    expect(await getSessionUser(new Headers({ cookie: "cookie" }))).toBeNull();

    fetchMock.mockResolvedValue(new Response("not json", { status: 200 }));
    expect(await getSessionUser(new Headers({ cookie: "cookie" }))).toBeNull();
  });

  it("returns null when the API is unreachable", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await getSessionUser(new Headers({ cookie: "cookie" }))).toBeNull();
  });
});

describe("requireSession", () => {
  it("returns the headers to forward and the user when authenticated", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, sessionBody));
    const result = await requireSession();
    expect(result.user).toEqual(sessionBody.user);
    expect(result.forwarded.get("cookie")).toBe(
      "better-auth.session_token=abc",
    );
    // The incoming cookie header is forwarded verbatim to the API.
    expect(
      Object.fromEntries(new Headers(fetchMock.mock.calls[0]![1]?.headers)),
    ).toEqual({ cookie: "better-auth.session_token=abc" });
  });

  it("an API that cannot be reached is no reason to sign in: it throws, it does not redirect (#1500)", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed: ECONNREFUSED"));
    const failure = await requireSession().catch((error: Error) => error);
    // Its own kind, so a layout can tell it from any other failure and
    // say "netrics cannot be reached"; the message names no address.
    expect(failure).toBeInstanceOf(ApiUnreachableError);
    expect((failure as Error).message).not.toMatch(/^REDIRECT/);
    expect((failure as Error).message).not.toMatch(/localhost|http|ECONN/);

    fetchMock.mockResolvedValue(jsonResponse(502, { error: "bad_gateway" }));
    const failing = await requireSession().catch((error: Error) => error);
    expect((failing as Error).message).not.toMatch(/^REDIRECT/);
  });

  it("a refusal that is not about the session (429, 403) is no sign-out either", async () => {
    for (const status of [429, 403]) {
      fetchMock.mockResolvedValue(jsonResponse(status, { code: "x" }));
      const failure = await requireSession().catch((error: Error) => error);
      expect((failure as Error).message, `status ${status}`).not.toMatch(
        /^REDIRECT/,
      );
    }
  });

  it("redirects to /login when the session is expired or revoked", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, null));
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");

    fetchMock.mockResolvedValue(jsonResponse(401, null));
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });

  it("a real no session signs in with the page as next, so the person returns to it (#1500)", async () => {
    request.path = "/workspaces/w1/data?tab=fields";
    fetchMock.mockResolvedValue(jsonResponse(401, null));
    await expect(requireSession()).rejects.toThrow(
      "REDIRECT:/login?next=%2Fworkspaces%2Fw1%2Fdata%3Ftab%3Dfields",
    );
  });

  it("an address that is no page of this origin is never a next", async () => {
    for (const path of [
      "//evil.example/x",
      "https://evil.example/",
      "/api/v1",
    ]) {
      request.path = path;
      fetchMock.mockResolvedValue(jsonResponse(401, null));
      await expect(requireSession(), path).rejects.toThrow(
        /^REDIRECT:\/login$/,
      );
    }
  });
});
