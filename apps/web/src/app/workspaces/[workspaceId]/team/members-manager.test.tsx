import { describe, expect, it, vi } from "vitest";

import type { Invitation, Member } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { MembersManager } from "./members-manager";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const members: Member[] = [
  {
    id: ID(1),
    userId: ID(11),
    email: "ada@example.com",
    displayName: "Ada",
    role: "owner",
    createdAt: "2026-10-01T00:00:00.000Z",
  },
  {
    id: ID(2),
    userId: ID(12),
    email: "bob@example.com",
    displayName: "Bob",
    role: "viewer",
    createdAt: "2026-10-01T00:00:00.000Z",
  },
];

const invitations: Invitation[] = [
  {
    id: ID(3),
    email: "cy@example.com",
    role: "editor",
    delivery: "email",
    invitedByName: "Ada",
    createdAt: "2026-10-01T00:00:00.000Z",
    expiresAt: "2026-10-08T12:00:00.000Z",
  },
];

/** The expiry is a date for the viewer, in the viewer's zone (#745). */
function membersHtml(locale: Locale, viewerTimeZone = "UTC") {
  return renderI18n(
    <MembersManager
      workspaceId={ID(9)}
      members={members}
      actorRole="owner"
      currentUserId={ID(11)}
      canAdd
      invitations={invitations}
    />,
    locale,
    viewerTimeZone,
  );
}

describe("members manager", () => {
  it("renders in English", () => {
    const html = membersHtml("en");
    expect(html).toContain("Members");
    expect(html).toContain("(you)");
    expect(html).toContain("Pending invitations");
    expect(html).toContain("invited as editor by Ada, expires Oct 8, 2026");
    expect(html).toContain("Invite by email");
    expect(html).toContain('aria-label="Role of Bob"');
  });

  it("renders in German with German role names and dates", () => {
    const html = membersHtml("de");
    expect(html).toContain("Mitglieder");
    expect(html).toContain("(du)");
    expect(html).toContain("Offene Einladungen");
    expect(html).toContain(
      "von Ada eingeladen als Bearbeiter, läuft am 08.10.2026 ab",
    );
    expect(html).toContain("Per E-Mail einladen");
    expect(html).toContain(">Betrachter<");
    expect(html).toContain("Zurückziehen");
    expect(html).not.toContain("Pending invitations");
  });

  it("dates the expiry in the viewer's zone, whatever the machine's", () => {
    // 12:00 UTC on Oct 8 is already Oct 9 in Auckland.
    expect(membersHtml("en", "Pacific/Auckland")).toContain(
      "expires Oct 9, 2026",
    );
    expect(membersHtml("en", "America/Los_Angeles")).toContain(
      "expires Oct 8, 2026",
    );
  });
});
