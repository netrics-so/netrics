import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SetupStatusResponse } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The sign-up page's server render: closed sign-up renders no form, only
 * the closed state with "Sign in"; an API that cannot be reached is the
 * error state with "Try again".
 */

const setupStatus = vi.fn<() => Promise<SetupStatusResponse>>();
vi.mock("@/lib/api", () => ({ getSetupStatus: () => setupStatus() }));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: SignupPage } = await import("./page");

async function render() {
  return renderI18n(await SignupPage());
}

const status = (over: Partial<SetupStatusResponse>): SetupStatusResponse => ({
  setupRequired: false,
  signup: "open",
  emailConfirmation: "off",
  terms: null,
  ...over,
});

// Braces: a function returned from beforeEach is run after the test.
beforeEach(() => {
  setupStatus.mockReset();
});

describe("SignupPage", () => {
  it("closed sign-up renders no form", async () => {
    setupStatus.mockResolvedValue(status({ signup: "closed" }));
    const html = await render();
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
    expect(html).toMatch(/<h1[^>]*>Sign-up is closed<\/h1>/);
    expect(html).toContain(
      "Accounts on this installation are created by invitation. Ask an administrator to invite you.",
    );
    expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>(<[^>]*>)*Sign in</);
  });

  it("open sign-up renders the form", async () => {
    setupStatus.mockResolvedValue(status({}));
    expect(await render()).toContain("<form");
  });

  it("an API that cannot be reached is the error state with Try again", async () => {
    setupStatus.mockRejectedValue(new TypeError("fetch failed: ECONNREFUSED"));
    const html = await render();
    expect(html).not.toContain("<form");
    expect(html).not.toContain("ECONNREFUSED");
    expect(html).toMatch(/<a[^>]*href="\/signup"[^>]*>.*Try again/);
  });

  it("setup pending goes to /setup", async () => {
    setupStatus.mockResolvedValue(status({ setupRequired: true }));
    await expect(render()).rejects.toThrow("redirect /setup");
  });
});
