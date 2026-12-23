// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Invitation, WorkspaceRole } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { settle } from "@/test/interact";
import { commonEn } from "@/messages/common/en";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { INVITATIONS_TABLE, TeamInvitations } from "./invitations-table";

const revokeInvitation = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  revokeInvitation: (...args: unknown[]) =>
    revokeInvitation(...args) as unknown,
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const team = workspaceEn.workspace.team;
const t = team.invitations;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function invitation(
  n: number,
  email: string,
  role: WorkspaceRole,
  delivery: "email" | "manual" = "email",
): Invitation {
  return {
    id: ID(n),
    email,
    role,
    delivery,
    invitedByName: "Robin Schmidt",
    createdAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2026-12-08T10:00:00.000Z",
  };
}

const owner = invitation(1, "olive@example.org", "owner");
const editor = invitation(2, "eli@example.org", "editor", "manual");
const viewer = invitation(3, "vic@example.org", "viewer");
const ALL = [owner, editor, viewer];

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  revokeInvitation.mockReset();
  refresh.mockReset();
  notify.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The list as the server page passes it; read again by setList. */
let setList: (invitations: Invitation[] | null) => void = () => {};
function Harness({
  role,
  initial,
  members,
}: {
  role: WorkspaceRole;
  initial: Invitation[] | null;
  members: number;
}) {
  const [list, set] = useState(initial);
  setList = set;
  return (
    <TeamInvitations
      workspaceId={WORKSPACE}
      workspaceName="Acme"
      role={role}
      invitations={list}
      members={members}
    />
  );
}

async function mount(
  role: WorkspaceRole,
  invitations: Invitation[] | null = ALL,
  options: { members?: number; search?: string; locale?: Locale } = {},
) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/${WORKSPACE}/team${options.search ?? ""}`,
  );
  ({ unmount } = await mountI18n(
    <Harness
      role={role}
      initial={invitations}
      members={options.members ?? 4}
    />,
    options.locale ?? "en",
  ));
  await settle();
}

const table = () =>
  document.querySelector<HTMLElement>(`[data-testid="${INVITATIONS_TABLE}"]`);
const rows = () => [
  ...(table()?.querySelectorAll<HTMLElement>('tbody [role="row"]') ?? []),
];
const revokeOf = (email: string) =>
  document.querySelector<HTMLElement>(
    `[aria-label="${t.revokeLabel.replace("{email}", email)}"]`,
  );
const question = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');
const buttonIn = (scope: ParentNode, text: string) =>
  [...scope.querySelectorAll<HTMLElement>("button")].find(
    (button) => button.textContent === text,
  )!;

describe("invitations table", () => {
  it("lists every open invitation with its role, inviter and expiry", async () => {
    await mount("owner");
    expect(rows()).toHaveLength(3);
    const text = rows().map((row) => row.textContent ?? "");
    expect(text[1]).toContain("eli@example.org");
    expect(text[1]).toContain(team.roleNames.editor);
    expect(text[1]).toContain("Robin Schmidt");
  });

  it("Revoke is shown only where the actor may grant that role", async () => {
    await mount("admin");
    expect(revokeOf(owner.email)).toBeNull();
    expect(revokeOf(editor.email)).not.toBeNull();
    expect(revokeOf(viewer.email)).not.toBeNull();
    await unmount?.();
    unmount = null;
    await mount("owner");
    for (const each of ALL) expect(revokeOf(each.email)).not.toBeNull();
  });

  it("the chip only for a manual invitation", async () => {
    await mount("owner");
    const [first, second, third] = rows();
    expect(first!.textContent).not.toContain(t.manual);
    expect(second!.textContent).toContain(t.manual);
    expect(third!.textContent).not.toContain(t.manual);
    // Revoke's name is the short one, without the chip.
    expect(revokeOf(editor.email)!.textContent).toBe(t.revoke);
  });

  it("renders in German", async () => {
    const de = workspaceDe.workspace.team.invitations;
    await mount("owner", ALL, { locale: "de" });
    expect(document.body.textContent).toContain(de.title);
    expect(document.body.textContent).toContain(de.manual);
    expect(
      document.querySelector(
        `[aria-label="${de.revokeLabel.replace("{email}", viewer.email)}"]`,
      ),
    ).not.toBeNull();
  });

  it("revoking asks; Cancel sends nothing; confirming revokes, tells it and puts the focus on the next row", async () => {
    revokeInvitation.mockResolvedValue(undefined);
    await mount("owner");
    await act(async () => revokeOf(editor.email)!.click());
    await settle();
    expect(question()!.textContent).toContain(
      t.questions.revokeTitle.replace("{email}", editor.email),
    );
    expect(question()!.textContent).toContain(t.questions.revokeText);
    await act(async () =>
      buttonIn(question()!, commonEn.common.cancel).click(),
    );
    await settle(300);
    expect(revokeInvitation).not.toHaveBeenCalled();

    await act(async () => revokeOf(editor.email)!.click());
    await settle();
    await act(async () =>
      buttonIn(question()!, t.questions.revokeConfirm).click(),
    );
    await settle(300);
    expect(revokeInvitation).toHaveBeenCalledWith(WORKSPACE, editor.id);
    expect(revokeInvitation).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: t.done.revoked,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    // The list read again: the focus goes to the next row's Revoke.
    await act(async () => setList([owner, viewer]));
    await settle(300);
    expect(document.activeElement).toBe(revokeOf(viewer.email));
  });

  it("404: the invitation changed elsewhere, told and read again; the focus moves on once its row has left", async () => {
    revokeInvitation.mockRejectedValue(
      new ApiError(404, "invitation_not_found"),
    );
    await mount("owner");
    await act(async () => revokeOf(editor.email)!.click());
    await settle();
    await act(async () =>
      buttonIn(question()!, t.questions.revokeConfirm).click(),
    );
    await settle(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    // Not left on the page's body: the next row's Revoke.
    await act(async () => setList([owner, viewer]));
    await settle(300);
    expect(document.activeElement).toBe(revokeOf(viewer.email));
  });

  it("404 on the last row: told and read again", async () => {
    revokeInvitation.mockRejectedValue(
      new ApiError(404, "invitation_not_found"),
    );
    await mount("owner");
    await act(async () => revokeOf(viewer.email)!.click());
    await settle();
    await act(async () =>
      buttonIn(question()!, t.questions.revokeConfirm).click(),
    );
    await settle(300);
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.failed.gone.replace("{email}", viewer.email),
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("403: the role changed, told and read again", async () => {
    revokeInvitation.mockRejectedValue(new ApiError(403, "forbidden"));
    await mount("admin");
    await act(async () => revokeOf(viewer.email)!.click());
    await settle();
    await act(async () =>
      buttonIn(question()!, t.questions.revokeConfirm).click(),
    );
    await settle(300);
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: team.failed.forbidden,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("no open invitations: one line; a workspace of one member: the empty state with Invite member", async () => {
    await mount("owner", []);
    expect(document.body.textContent).toContain(t.none);
    await unmount?.();
    unmount = null;
    await mount("owner", [], { members: 1 });
    expect(table()).toBeNull();
    expect(document.body.textContent).toContain(t.emptyDescription);
    const invite = [...document.querySelectorAll("a")].find(
      (anchor) => anchor.textContent === team.invite,
    );
    expect(invite?.getAttribute("href")).toBe(
      `/workspaces/${WORKSPACE}/team?invite=1`,
    );
  });

  it("a role that may not invite sees no section", async () => {
    await mount("editor", null);
    expect(document.body.textContent).not.toContain(t.title);
  });

  it("a viewer who opens ?invite=1 gets no flyout, a notice, and no parameter", async () => {
    await mount("viewer", null, { search: "?invite=1" });
    await settle();
    expect(document.querySelector('[data-testid="invite-flyout"]')).toBeNull();
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: team.inviteReason,
    });
    expect(window.location.search).toBe("");
  });

  it("?invite=1 opens the flyout for a role that may invite", async () => {
    await mount("admin", ALL, { search: "?invite=1" });
    expect(
      document.querySelector('[data-testid="invite-flyout"]'),
    ).not.toBeNull();
  });
});
