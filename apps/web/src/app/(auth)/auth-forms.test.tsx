import { describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { InvitationActions } from "./invite/[token]/invitation-actions";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

function invitation(locale: Locale, signedInEmail: string | null) {
  return renderI18n(
    <InvitationActions
      token="t"
      invitedEmail="ada@example.com"
      signedInEmail={signedInEmail}
    />,
    locale,
  );
}

describe("auth forms", () => {
  it("word the invitation in both languages", () => {
    expect(invitation("en", null)).toContain("Create account and join");
    expect(invitation("de", null)).toContain("Konto erstellen und beitreten");
    expect(invitation("de", "ada@example.com")).toContain("Einladung annehmen");
    expect(invitation("de", "bob@example.com")).toContain(
      "Du bist als bob@example.com angemeldet, aber diese Einladung gilt für ada@example.com.",
    );
    expect(invitation("en", "bob@example.com")).toContain(
      "You are signed in as bob@example.com, but this invitation is for ada@example.com.",
    );
  });
});
