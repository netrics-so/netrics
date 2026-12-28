import { describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The new-password page's server render: `?token=` gives the form,
 * `?error=` (the API's redirect for a used, expired or made-up link) and
 * a page without a token give the error state with the sentence of their
 * case, "Request a new link" and "Back to sign in".
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/current-user", () => ({ getCurrentMe: async () => null }));

const { default: ResetPasswordPage } = await import("./page");

async function render(
  query: { token?: string | string[]; error?: string | string[] },
  locale: "en" | "de" = "en",
) {
  return renderI18n(
    await ResetPasswordPage({ searchParams: Promise.resolve(query) }),
    locale,
  );
}

describe("ResetPasswordPage", () => {
  it("a token gives the form, without the token in the markup", async () => {
    const html = await render({ token: "token-marker-5e1d" });
    expect(html).toContain("<form");
    expect(html).toMatch(/<h1[^>]*>Choose a new password<\/h1>/);
    expect(html).not.toContain("token-marker");
  });

  it("?error= and a missing token show the error state with the sentence of their case", async () => {
    const invalid = await render({ error: "INVALID_TOKEN", token: "t" });
    const missing = await render({});
    for (const html of [invalid, missing]) {
      expect(html).not.toContain("<form");
      expect(html).toMatch(/<h1[^>]*>This link no longer works<\/h1>/);
      expect(html).toMatch(
        /<a[^>]*href="\/forgot-password"[^>]*>(<[^>]*>)*Request a new link</,
      );
      expect(html).toMatch(
        /<a[^>]*href="\/login"[^>]*>(<[^>]*>)*Back to sign in</,
      );
    }
    expect(invalid).toContain("This reset link is invalid or has expired.");
    expect(invalid).not.toContain("This page needs the link");
    expect(missing).toContain("This page needs the link from the reset email.");
    expect(missing).not.toContain("invalid or has expired");
    expect(await render({ token: "  " })).toContain(
      "This page needs the link from the reset email.",
    );
  });

  it("words the error state in German", async () => {
    const html = await render({ error: "INVALID_TOKEN" }, "de");
    expect(html).toMatch(/<h1[^>]*>Dieser Link funktioniert nicht mehr<\/h1>/);
    expect(html).toContain(
      "Dieser Link zum Zurücksetzen ist ungültig oder abgelaufen.",
    );
    expect(html).toContain("Neuen Link anfordern");
  });
});
