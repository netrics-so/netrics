import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SetupStatusResponse } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The first setup's server render: signed in goes to `/`; an installation
 * that is set up already (or has open sign-up) goes to `/login` and never
 * shows the form; an API that cannot be reached is the error state with
 * "Try again", whose link does not repeat the token.
 */

const setupStatus = vi.fn<() => Promise<SetupStatusResponse>>();
const sessionUser = vi.fn<() => Promise<{ id: string } | null>>();
vi.mock("@/lib/api", () => ({ getSetupStatus: () => setupStatus() }));
vi.mock("@/lib/session", () => ({ getSessionUser: () => sessionUser() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: SetupPage } = await import("./page");

const TOKEN = "token-marker-91aa";

async function render(
  query: { token?: string | string[] } = { token: TOKEN },
  locale: "en" | "de" = "en",
) {
  return renderI18n(
    await SetupPage({ searchParams: Promise.resolve(query) }),
    locale,
  );
}

const status = (over: Partial<SetupStatusResponse>): SetupStatusResponse => ({
  setupRequired: true,
  signup: "closed",
  emailConfirmation: "off",
  terms: null,
  ...over,
});

beforeEach(() => {
  setupStatus.mockReset();
  sessionUser.mockReset();
  sessionUser.mockResolvedValue(null);
});

describe("SetupPage", () => {
  it("setup pending renders the form, the token prefilled", async () => {
    setupStatus.mockResolvedValue(status({}));
    const html = await render();
    expect(html).toContain('data-testid="setup-form"');
    expect(html).toMatch(/<h1[^>]*>Set up netrics<\/h1>/);
    expect(html).toMatch(new RegExp(`name="token"[^>]*value="${TOKEN}"`));
    // Only there: no link or other attribute repeats it.
    expect(html.split(TOKEN)).toHaveLength(2);
  });

  it("without ?token= the field is empty", async () => {
    setupStatus.mockResolvedValue(status({}));
    for (const query of [{}, { token: ["a", "b"] }]) {
      const html = await render(query);
      expect(html).toContain('data-testid="setup-form"');
      expect(html).not.toMatch(/name="token"[^>]*value="[^"]/);
    }
  });

  it("set up already (or open sign-up) goes to /login before any form", async () => {
    for (const over of [
      { setupRequired: false },
      { setupRequired: false, signup: "open" as const },
    ]) {
      setupStatus.mockResolvedValue(status(over));
      await expect(render()).rejects.toThrow(/^redirect \/login$/);
    }
  });

  it("signed in goes to /", async () => {
    sessionUser.mockResolvedValue({ id: "u" });
    setupStatus.mockResolvedValue(status({}));
    await expect(render()).rejects.toThrow(/^redirect \/$/);
  });

  it("an API that cannot be reached is the error state; Try again drops the token", async () => {
    setupStatus.mockRejectedValue(new TypeError("fetch failed: ECONNREFUSED"));
    for (const locale of ["en", "de"] as const) {
      const html = await render({ token: TOKEN }, locale);
      expect(html).not.toContain("<form");
      expect(html).not.toContain("ECONNREFUSED");
      expect(html).not.toContain(TOKEN);
      expect(html).toMatch(/<a[^>]*href="\/setup"[^>]*>/);
    }
  });
});
