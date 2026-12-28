// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  Invitation,
  InvitationResponse,
  WorkspaceRole,
} from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { workspaceEn } from "@/messages/workspace/en";

import { useInvite, type Invite } from "./use-invite";

const createInvitation = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createInvitation: (...args: unknown[]) =>
    createInvitation(...args) as unknown,
}));
/** The list may have changed: read again once the flyout closed. */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = workspaceEn.workspace.team.inviteFlyout;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const LINK = "https://app.example.org/invite/secret-token-for-the-test-0042";
const TOKEN = "secret-token-for-the-test-0042";

function created(inviteUrl: string | null): InvitationResponse {
  return {
    invitation: {
      id: "00000000-0000-4000-8000-000000000003",
      email: "sam@example.org",
      role: "viewer",
      delivery: inviteUrl === null ? "email" : "manual",
      invitedByName: "Robin",
      createdAt: "2026-12-01T10:00:00.000Z",
      expiresAt: "2026-12-08T10:00:00.000Z",
    },
    inviteUrl,
  };
}

let hook: Invite;
/** What the page passes: the reader's role and the open invitations. */
let actorRole: WorkspaceRole = "owner";
let open: Invitation[] = [];
function Harness() {
  const invite = useInvite(WORKSPACE, { actorRole, open, onChanged: refresh });
  hook = invite;
  return <>{invite.dialog}</>;
}

/** An open invitation for `email` as `role`. */
function openInvitation(email: string, role: WorkspaceRole): Invitation {
  return {
    id: "00000000-0000-4000-8000-000000000009",
    email,
    role,
    delivery: "manual",
    invitedByName: "Robin",
    createdAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2026-12-08T10:00:00.000Z",
  };
}

async function remount(role: WorkspaceRole, invitations: Invitation[]) {
  await unmount?.();
  actorRole = role;
  open = invitations;
  ({ unmount } = await mountI18n(<Harness />));
}

const question = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');
const answer = async (text: string) => {
  const button = [
    ...(question()?.querySelectorAll<HTMLElement>("button") ?? []),
  ].find((candidate) => candidate.textContent === text)!;
  await act(async () => button.click());
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(async () => {
  actorRole = "owner";
  open = [];
  createInvitation.mockReset();
  refresh.mockReset();
  notify.mockReset();
  window.history.replaceState(null, "", `/workspaces/${WORKSPACE}/team`);
  ({ unmount } = await mountI18n(<Harness />));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
});

async function type(email: string) {
  await act(async () => hook.setEmail(email));
}

async function submit() {
  let outcome: Awaited<ReturnType<Invite["submit"]>> = null;
  await act(async () => {
    outcome = await hook.submit();
  });
  return outcome;
}

describe("useInvite", () => {
  it("starts on Viewer, with nothing typed and not dirty", () => {
    expect(hook.role).toBe("viewer");
    expect(hook.email).toBe("");
    expect(hook.dirty).toBe(false);
    expect(hook.link).toBeNull();
  });

  it("the link is in component state only: after submit it is in no URL, no notice, neither storage and no console call", async () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const replaceState = vi.spyOn(window.history, "replaceState");
    const setSession = vi.spyOn(Storage.prototype, "setItem");
    const consoleCalls = (
      ["log", "info", "warn", "error", "debug"] as const
    ).map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    createInvitation.mockResolvedValue(created(LINK));
    await type("Sam@example.org");

    expect(await submit()).toBe("link");
    expect(hook.link).toBe(LINK);
    expect(hook.email).toBe("sam@example.org");

    expect(window.location.href).not.toContain(TOKEN);
    expect(JSON.stringify(window.history.state ?? null)).not.toContain(TOKEN);
    for (const call of [...pushState.mock.calls, ...replaceState.mock.calls])
      expect(JSON.stringify(call)).not.toContain(TOKEN);
    expect(notify).not.toHaveBeenCalled();
    expect(setSession).not.toHaveBeenCalled();
    for (let index = 0; index < sessionStorage.length; index += 1)
      expect(sessionStorage.getItem(sessionStorage.key(index)!)).not.toContain(
        TOKEN,
      );
    for (let index = 0; index < localStorage.length; index += 1)
      expect(localStorage.getItem(localStorage.key(index)!)).not.toContain(
        TOKEN,
      );
    for (const spy of consoleCalls)
      for (const call of spy.mock.calls)
        expect(JSON.stringify(call)).not.toContain(TOKEN);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("with mail: a notice naming the address, no link", async () => {
    createInvitation.mockResolvedValue(created(null));
    await type("sam@example.org");
    expect(await submit()).toBe("sent");
    expect(hook.link).toBeNull();
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: t.sent.replace("{email}", "sam@example.org"),
    });
  });

  it("reset drops it", async () => {
    createInvitation.mockResolvedValue(created(LINK));
    await type("sam@example.org");
    await submit();
    await act(async () => hook.markCopied());
    expect(hook.copied).toBe(true);
    await act(async () => hook.reset());
    expect(hook.link).toBeNull();
    expect(hook.copied).toBe(false);
    expect(hook.email).toBe("");
    expect(hook.role).toBe("viewer");
  });

  it("an empty or malformed address is the field's error and sends nothing", async () => {
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBe(t.emailEmpty);
    await type("not an address");
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBe(t.emailInvalid);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("409 is the email error, 502 and 403 the form error", async () => {
    await type("dana@example.org");
    createInvitation.mockRejectedValueOnce(
      new ApiError(409, "membership_exists"),
    );
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBe(
      t.memberExists.replace("{email}", "dana@example.org"),
    );
    expect(hook.error).toBeNull();
    expect(refresh).not.toHaveBeenCalled();

    createInvitation.mockRejectedValueOnce(
      new ApiError(502, "email_delivery_failed"),
    );
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBeNull();
    expect(hook.error).toBe(t.deliveryFailed);
    // The invitation was made: the list is read again.
    expect(refresh).toHaveBeenCalledTimes(1);

    createInvitation.mockRejectedValueOnce(new ApiError(403, "forbidden"));
    expect(await submit()).toBeNull();
    expect(hook.error).toBe(t.forbidden);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(hook.link).toBeNull();
  });

  it("404 (the workspace gone meanwhile) is the form error in the shared words, and the list is read again", async () => {
    await type("dana@example.org");
    createInvitation.mockRejectedValueOnce(
      new ApiError(404, "workspace_not_found"),
    );
    expect(await submit()).toBeNull();
    expect(hook.error).toBe(commonEn.common.refused.workspaceGone);
    expect(hook.emailError).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("429 and a dropped connection are the form error too", async () => {
    await type("sam@example.org");
    createInvitation.mockRejectedValueOnce(new ApiError(429, "rate_limited"));
    expect(await submit()).toBeNull();
    expect(hook.error).not.toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    createInvitation.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await submit()).toBeNull();
    expect(hook.error).not.toBeNull();
    // No answer: it may have been made, the list is read again.
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a double submit sends one request", async () => {
    let resolve: (value: InvitationResponse) => void = () => {};
    createInvitation.mockReturnValue(
      new Promise<InvitationResponse>((r) => {
        resolve = r;
      }),
    );
    await type("sam@example.org");
    let first: Promise<unknown> = Promise.resolve();
    let second: Promise<unknown> = Promise.resolve();
    await act(async () => {
      first = hook.submit();
      second = hook.submit();
    });
    expect(await second).toBeNull();
    await act(async () => {
      resolve(created(null));
      await first;
    });
    expect(createInvitation).toHaveBeenCalledTimes(1);
  });

  it("an open invitation the reader may not revoke is the field's error and sends nothing", async () => {
    await remount("admin", [openInvitation("olive@example.org", "owner")]);
    await type("Olive@example.org");
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBe(
      t.notReplaceable.replace("{email}", "Olive@example.org"),
    );
    expect(question()).toBeNull();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it("an open invitation the reader may revoke: asks; Cancel sends nothing; confirming replaces it", async () => {
    await remount("admin", [openInvitation("eli@example.org", "editor")]);
    createInvitation.mockResolvedValue(created(LINK));
    await type("eli@example.org");
    let outcome: Promise<unknown> = Promise.resolve();
    await act(async () => {
      outcome = hook.submit();
    });
    expect(question()!.textContent).toContain(
      t.replaceTitle.replace("{email}", "eli@example.org"),
    );
    expect(question()!.textContent).toContain(
      t.replaceText
        .replace("{email}", "eli@example.org")
        .replace("{role}", workspaceEn.workspace.team.roleNames.editor),
    );
    // The address in the question's text is a Verbatim.
    expect(
      question()!.querySelector('[data-slot="verbatim"]')?.textContent,
    ).toBe("eli@example.org");
    await answer(commonEn.common.cancel);
    expect(await outcome).toBeNull();
    expect(createInvitation).not.toHaveBeenCalled();
    expect(hook.link).toBeNull();

    await act(async () => {
      outcome = hook.submit();
    });
    await answer(t.replaceConfirm);
    expect(await outcome).toBe("link");
    expect(createInvitation).toHaveBeenCalledTimes(1);
  });

  it("an owner is asked before replacing an owner invitation, too", async () => {
    await remount("owner", [openInvitation("olive@example.org", "owner")]);
    await type("olive@example.org");
    let outcome: Promise<unknown> = Promise.resolve();
    await act(async () => {
      outcome = hook.submit();
    });
    expect(question()).not.toBeNull();
    await answer(commonEn.common.cancel);
    expect(await outcome).toBeNull();
  });

  it("403 invitation_not_replaceable (the list was older) is the field's error and the list is read again", async () => {
    await type("olive@example.org");
    createInvitation.mockRejectedValueOnce(
      new ApiError(403, "invitation_not_replaceable"),
    );
    expect(await submit()).toBeNull();
    expect(hook.emailError).toBe(
      t.notReplaceable.replace("{email}", "olive@example.org"),
    );
    expect(hook.error).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
