import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SetupStatusResponse } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The sign-in page's server render: the three redirects of today (signed
 * in: the safe `next` or `/`; setup pending: `/setup`), the link to
 * create an account only while sign-up is open, and an API that cannot be
 * reached as the error state with "Try again".
 */

const setupStatus = vi.fn<() => Promise<SetupStatusResponse>>();
const sessionUser = vi.fn<() => Promise<object | null>>();
vi.mock("@/lib/api", () => ({ getSetupStatus: () => setupStatus() }));
vi.mock("@/lib/session", () => ({ getSessionUser: () => sessionUser() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: LoginPage } = await import("./page");

async function render(next?: string | string[]) {
  return renderI18n(
    await LoginPage({
      searchParams: Promise.resolve(next === undefined ? {} : { next }),
    }),
  );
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
  sessionUser.mockReset();
  sessionUser.mockResolvedValue(null);
});

describe("LoginPage", () => {
  it("signed in already: on to the safe next, or /", async () => {
    sessionUser.mockResolvedValue({ id: "u", email: "a@example.org" });
    await expect(render("/workspaces/w1/team")).rejects.toThrow(
      "redirect /workspaces/w1/team",
    );
    await expect(render("//example.org")).rejects.toThrow("redirect /");
    await expect(render()).rejects.toThrow("redirect /");
  });

  it("setup pending goes to /setup", async () => {
    setupStatus.mockResolvedValue(status({ setupRequired: true }));
    await expect(render()).rejects.toThrow("redirect /setup");
  });

  it("links to create an account only while sign-up is open", async () => {
    setupStatus.mockResolvedValue(status({ signup: "open" }));
    expect(await render()).toContain('href="/signup"');
    setupStatus.mockResolvedValue(status({ signup: "closed" }));
    const closed = await render();
    expect(closed).toContain("<form");
    expect(closed).not.toContain('href="/signup"');
  });

  it("an API that cannot be reached is the error state; Try again keeps only a safe next", async () => {
    setupStatus.mockRejectedValue(new TypeError("fetch failed: ECONNREFUSED"));
    const html = await render("/workspaces/w1/team");
    expect(html).not.toContain("<form");
    expect(html).not.toContain("ECONNREFUSED");
    expect(html).toMatch(
      /<a[^>]*href="\/login\?next=%2Fworkspaces%2Fw1%2Fteam"[^>]*>.*Try again/,
    );
    expect(await render("//example.org")).toMatch(
      /<a[^>]*href="\/login"[^>]*>.*Try again/,
    );
  });
});
