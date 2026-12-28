import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  InvitationPreviewResponse,
  SetupStatusResponse,
} from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The invitation page's server render (spec "Invitation"): an unknown
 * link, a used, withdrawn or expired one, an API that cannot be reached,
 * and what the preview may show of a pending one (the workspace's name,
 * the invited address, the role: no inviter, no expiry).
 */

const preview = vi.fn<() => Promise<InvitationPreviewResponse | null>>();
const setupStatus = vi.fn<() => Promise<SetupStatusResponse>>();
const sessionUser = vi.fn<() => Promise<{ email: string } | null>>();
vi.mock("@/lib/api", () => ({
  getInvitationPreview: () => preview(),
  getSetupStatus: () => setupStatus(),
}));
vi.mock("@/lib/session", () => ({ getSessionUser: () => sessionUser() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: InvitePage } = await import("./page");

const TOKEN = "Zk3rT0kenOnlyInTheUrl_9Qx";

async function render() {
  return renderI18n(
    await InvitePage({ params: Promise.resolve({ token: TOKEN }) }),
  );
}

const pending = (
  over: Partial<InvitationPreviewResponse> = {},
): InvitationPreviewResponse => ({
  workspaceName: "Acme",
  email: "dana@example.org",
  role: "admin",
  status: "pending",
  expiresAt: "2026-12-29T10:00:00.000Z",
  ...over,
});

beforeEach(() => {
  preview.mockReset();
  setupStatus.mockReset();
  sessionUser.mockReset();
  sessionUser.mockResolvedValue(null);
  setupStatus.mockResolvedValue({
    setupRequired: false,
    signup: "closed",
    emailConfirmation: "required",
    terms: null,
  });
});

describe("InvitePage", () => {
  it("an unknown link: Invitation not found, no form, no token", async () => {
    preview.mockResolvedValue(null);
    const html = await render();
    expect(html).toMatch(/<h1[^>]*>Invitation not found<\/h1>/);
    expect(html).toContain(
      "This link is not valid. Check that you copied it completely.",
    );
    expect(html).not.toContain("<form");
    expect(html).not.toContain(TOKEN);
  });

  it.each([
    ["accepted", "This invitation has already been used."],
    ["revoked", "This invitation was withdrawn. Ask for a new one."],
    ["expired", "This invitation has expired. Ask for a new one."],
  ] as const)(
    "%s: the workspace's name, the sentence and Sign in",
    async (status, sentence) => {
      preview.mockResolvedValue(pending({ status }));
      const html = await render();
      expect(html).toMatch(/<h1[^>]*>Acme<\/h1>/);
      expect(html).toContain(sentence);
      expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>(<[^>]*>)*Sign in</);
      expect(html).not.toContain("<form");
      expect(html).not.toContain("dana@example.org");
      expect(html).not.toContain(TOKEN);
    },
  );

  it("closed, seen signed in: whom this browser is signed in as, and Continue to its start instead of Sign in", async () => {
    preview.mockResolvedValue(pending({ status: "expired" }));
    sessionUser.mockResolvedValue({ email: "bo@example.org" });
    const html = await render();
    expect(html).toMatch(/<h1[^>]*>Acme<\/h1>/);
    expect(html).toContain("You are signed in as");
    // The address whole (a Verbatim, its break points as <wbr>).
    expect(html.replaceAll("<wbr/>", "")).toContain("bo@example.org");
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>(<[^>]*>)*Continue</);
    expect(html).not.toContain('href="/login"');
    // The invited address stays unnamed on a closed invitation.
    expect(html).not.toContain("dana@example.org");
    expect(html).not.toContain(TOKEN);
  });

  it("pending, signed out on a closed installation: the account form for the invited address, and the role's sentence", async () => {
    preview.mockResolvedValue(pending());
    const html = await render();
    expect(html).toMatch(/<h1[^>]*>Join Acme<\/h1>/);
    expect(html).toContain("Create account and join");
    expect(html).toContain('value="dana@example.org"');
    expect(html).toContain("Everything except deleting the workspace");
    // Nothing the preview leaves out: no expiry, no inviter.
    expect(html).not.toContain("2026-12-29");
    // The token only in the sign-in link's next.
    expect(html.split(TOKEN)).toHaveLength(2);
    expect(html).toContain(
      `href="/login?next=${encodeURIComponent(`/invite/${TOKEN}`)}"`,
    );
  });

  it("an API that cannot be reached is the error state with Try again", async () => {
    preview.mockRejectedValue(new TypeError("fetch failed: ECONNREFUSED"));
    const html = await render();
    expect(html).not.toContain("ECONNREFUSED");
    expect(html).not.toContain("<form");
    expect(html).toMatch(/Try again/);
  });
});
