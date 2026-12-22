// @vitest-environment jsdom
import { act, useState, useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Member, WorkspaceRole } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { subscribePageState } from "@/lib/leave-guard";
import { settle } from "@/test/interact";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { SEARCH_FROM, TeamMembers, TeamMembersSkeleton } from "./members-table";

const updateMemberRole = vi.fn();
const removeMember = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateMemberRole: (...args: unknown[]) =>
    updateMemberRole(...args) as unknown,
  removeMember: (...args: unknown[]) => removeMember(...args) as unknown,
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  // As Next has them: they follow the history's writes and traversals.
  usePathname: () =>
    useSyncExternalStore(
      subscribePageState,
      () => window.location.pathname,
      () => "/",
    ),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      ),
    ),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = workspaceEn.workspace.team;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function member(n: number, name: string, role: WorkspaceRole): Member {
  return {
    id: ID(n),
    userId: ID(100 + n),
    email: `${name.split(" ")[0]!.toLowerCase()}@example.org`,
    displayName: name,
    role,
    createdAt: "2026-12-01T10:00:00.000Z",
  };
}

const robin = member(1, "Robin Schmidt", "owner");
const kim = member(2, "Kim Becker", "admin");
const dana = member(3, "Dana Müller", "editor");
const lee = member(4, "Lee Wagner", "viewer");
const TEAM = [lee, dana, kim, robin];

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

let setMembers: (members: Member[]) => void = () => {};
function Harness({
  initial,
  actor,
}: {
  initial: Member[];
  actor: { userId: string; role: WorkspaceRole };
}) {
  const [members, set] = useState(initial);
  setMembers = set;
  return (
    <TeamMembers
      workspaceId={WORKSPACE}
      workspaceName="Acme"
      members={members}
      invitations={actor.role === "owner" || actor.role === "admin" ? 1 : null}
      actor={actor}
    />
  );
}

async function mount(
  actor: Member,
  members: Member[] = TEAM,
  locale: Locale = "en",
) {
  window.history.replaceState(null, "", `/workspaces/${WORKSPACE}/team`);
  ({ unmount } = await mountI18n(
    <Harness
      initial={members}
      actor={{ userId: actor.userId, role: actor.role }}
    />,
    locale,
  ));
}

const table = () =>
  document.querySelector<HTMLElement>('[data-testid="members-table"]')!;
const rows = () => [
  ...table().querySelectorAll<HTMLElement>('tbody [role="row"]'),
];
const menuButton = (name: string, words: { menuLabel: string } = t) =>
  table().querySelector<HTMLElement>(
    `[aria-label="${words.menuLabel.replace("{name}", name)}"]`,
  );
const linkOf = (person: Member) =>
  [...table().querySelectorAll<HTMLAnchorElement>("a[href]")].find(
    (anchor) =>
      !anchor.hasAttribute("aria-hidden") &&
      anchor.getAttribute("href")!.includes(`member=${person.userId}`),
  )!;

async function openMenu(name: string) {
  const button = menuButton(name)!;
  await act(async () => {
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    button.click();
  });
  await settle();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

describe("members table", () => {
  it("lists owners first, then by name, with the role, the email and You", async () => {
    await mount(kim);
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Robin Schmidt"),
      expect.stringContaining("Dana Müller"),
      expect.stringContaining("Kim Becker"),
      expect.stringContaining("Lee Wagner"),
    ]);
    const own = rows()[2]!;
    expect(own.textContent).toContain(t.you);
    expect(own.textContent).toContain("kim@example.org");
    expect(own.textContent).toContain(t.roleNames.admin);
    expect(rows()[0]!.textContent).not.toContain(t.you);
    // The header's line: members, invitations, the role.
    expect(document.body.textContent).toContain(
      "4 members, 1 invitation open. Your role: Admin.",
    );
    // A row link is a flyout of this page.
    expect(linkOf(dana).getAttribute("href")).toBe(
      `/workspaces/${WORKSPACE}/team?member=${dana.userId}`,
    );
  });

  it("renders in German", async () => {
    const de = workspaceDe.workspace.team;
    await mount(robin, TEAM, "de");
    expect(document.body.textContent).toContain(
      "4 Mitglieder, 1 offene Einladung. Deine Rolle: Inhaber.",
    );
    expect(rows()[0]!.textContent).toContain(de.you);
    expect(rows()[1]!.textContent).toContain(de.roleNames.editor);
    expect(menuButton("Dana Müller", de)).not.toBeNull();
  });

  it("the owner's menu on an editor: Change role and Remove; on the own row only Leave", async () => {
    await mount(robin, [...TEAM, member(5, "Sam Owner", "owner")]);
    let items = await openMenu("Dana Müller");
    expect(items.map((item) => item.textContent)).toEqual([
      t.changeRole,
      t.remove,
    ]);
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    items = await openMenu("Robin Schmidt");
    expect(items.map((item) => item.textContent)).toEqual([t.leave]);
    expect(items[0]!.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("the only owner's own row: Leave only, disabled with the reason", async () => {
    await mount(robin);
    const items = await openMenu("Robin Schmidt");
    expect(items.map((item) => item.textContent)).toEqual([t.leave]);
    expect(items[0]!.getAttribute("aria-disabled")).toBe("true");
    const reason = (items[0]!.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(reason).toContain(t.onlyOwner);
  });

  it("Leave after being removed elsewhere (404) is done: the full load of /, no notice", async () => {
    removeMember.mockReset();
    removeMember.mockRejectedValue(new ApiError(404, "member_not_found"));
    notify.mockReset();
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...location,
        assign,
        pathname: location.pathname,
        search: location.search,
      },
    });
    try {
      await mount(robin, [...TEAM, member(5, "Sam Owner", "owner")]);
      const items = await openMenu("Robin Schmidt");
      await act(async () => items[0]!.click());
      await settle();
      const confirm = [
        ...document
          .querySelector('[role="alertdialog"]')!
          .querySelectorAll<HTMLElement>("button"),
      ].find((button) => button.textContent === t.questions.leaveConfirm)!;
      await act(async () => confirm.click());
      await settle();
      expect(removeMember).toHaveBeenCalledOnce();
      expect(assign).toHaveBeenCalledWith("/");
      expect(notify).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: location,
      });
    }
  });

  it("an admin has no menu on an owner's row", async () => {
    await mount(kim);
    expect(menuButton("Robin Schmidt")).toBeNull();
    expect(menuButton("Dana Müller")).not.toBeNull();
  });

  it("a viewer sees no menu but their own, with Leave", async () => {
    await mount(lee);
    expect(menuButton("Robin Schmidt")).toBeNull();
    expect(menuButton("Kim Becker")).toBeNull();
    expect(menuButton("Dana Müller")).toBeNull();
    const items = await openMenu("Lee Wagner");
    expect(items.map((item) => item.textContent)).toEqual([t.leave]);
    // Invite member: disabled with the reason.
    const invite = [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.textContent === t.invite,
    )!;
    expect(invite.getAttribute("aria-disabled")).toBe("true");
  });

  it("the search shows from 8 members on", async () => {
    await mount(robin);
    expect(document.querySelector('input[type="search"]')).toBeNull();
    await unmount!();
    unmount = null;
    const many = Array.from({ length: SEARCH_FROM }, (_, at) =>
      member(10 + at, `Person ${at}`, at === 0 ? "owner" : "viewer"),
    );
    await mount(many[0]!, many);
    expect(document.querySelector('input[type="search"]')).not.toBeNull();
    expect(document.body.textContent).toContain(`${SEARCH_FROM} members`);
  });

  it("removing asks naming the workspace; the focus lands on the next row", async () => {
    removeMember.mockReset();
    removeMember.mockResolvedValue(undefined);
    await mount(robin);
    // Robin, Dana, Kim, Lee: remove Dana, the focus goes to Kim.
    const items = await openMenu("Dana Müller");
    await act(async () =>
      items.find((i) => i.textContent === t.remove)!.click(),
    );
    await settle();
    const question = document.querySelector<HTMLElement>(
      '[role="alertdialog"]',
    )!;
    expect(question.textContent).toContain("Remove Dana Müller from Acme?");
    expect(question.textContent).toContain(
      "dana@example.org loses access at once.",
    );
    const confirm = [...question.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.textContent === t.questions.removeConfirm,
    )!;
    await act(async () => confirm.click());
    await settle();
    expect(removeMember).toHaveBeenCalledTimes(1);
    expect(removeMember).toHaveBeenCalledWith(WORKSPACE, dana.userId);
    await act(async () => setMembers([lee, kim, robin]));
    await settle();
    expect(document.activeElement).toBe(linkOf(kim));
  });

  describe("the server says no (an ApiError as the API client throws it)", () => {
    const flyout = () =>
      document.querySelector<HTMLElement>('[data-testid="member-flyout"]');
    const buttonIn = (scope: ParentNode, text: string) =>
      [...scope.querySelectorAll<HTMLElement>("button")].find(
        (button) => button.textContent === text,
      );

    /** Opens Dana's flyout by URL, picks Viewer and confirms the question. */
    async function changeDanaToViewer() {
      window.history.replaceState(
        null,
        "",
        `/workspaces/${WORKSPACE}/team?member=${dana.userId}`,
      );
      ({ unmount } = await mountI18n(
        <Harness
          initial={TEAM}
          actor={{ userId: robin.userId, role: robin.role }}
        />,
      ));
      await settle();
      const viewer = [
        ...flyout()!.querySelectorAll<HTMLElement>('[role="radio"]'),
      ].at(-1)!;
      await act(async () => viewer.click());
      await settle();
      await act(async () =>
        flyout()!.querySelector<HTMLFormElement>("form")!.requestSubmit(),
      );
      await settle();
      const confirm = buttonIn(
        [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
          .filter((dialog) => dialog !== flyout())
          .at(-1)!,
        "Change to viewer",
      )!;
      await act(async () => confirm.click());
      await settle();
    }

    /** Removes Dana from the flyout's footer and confirms the question. */
    async function removeDanaFromFlyout() {
      window.history.replaceState(
        null,
        "",
        `/workspaces/${WORKSPACE}/team?member=${dana.userId}`,
      );
      ({ unmount } = await mountI18n(
        <Harness
          initial={TEAM}
          actor={{ userId: robin.userId, role: robin.role }}
        />,
      ));
      await settle();
      await act(async () => buttonIn(flyout()!, t.remove)!.click());
      await settle();
      const confirm = buttonIn(
        document.querySelector('[role="alertdialog"]')!,
        t.questions.removeConfirm,
      )!;
      await act(async () => confirm.click());
      await settle();
    }

    const reset = () => {
      updateMemberRole.mockReset();
      removeMember.mockReset();
      notify.mockReset();
      refresh.mockReset();
    };
    const memberParam = () =>
      new URLSearchParams(window.location.search).get("member");

    it("change role, 403: a notice that the permission changed, the list read again, the flyout closed", async () => {
      reset();
      updateMemberRole.mockRejectedValue(new ApiError(403, "forbidden"));
      await changeDanaToViewer();
      expect(updateMemberRole).toHaveBeenCalledWith(
        WORKSPACE,
        dana.userId,
        "viewer",
      );
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: t.failed.forbidden,
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(memberParam()).toBeNull();
      expect(flyout()?.querySelector('[role="alert"]') ?? null).toBeNull();
    });

    it("change role, 404: a notice that the member is gone, the list read again, the flyout closed", async () => {
      reset();
      updateMemberRole.mockRejectedValue(new ApiError(404, "member_not_found"));
      await changeDanaToViewer();
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: t.failed.gone.replace("{name}", "Dana Müller"),
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(memberParam()).toBeNull();
    });

    it("change role, 409 last_owner: the flyout's Banner, the choice kept, nothing read again", async () => {
      reset();
      updateMemberRole.mockRejectedValue(new ApiError(409, "last_owner"));
      await changeDanaToViewer();
      const alert = flyout()!.querySelector<HTMLElement>('[role="alert"]');
      expect(alert?.textContent).toContain(t.failed.lastOwner);
      expect(memberParam()).toBe(dana.userId);
      expect(
        [...flyout()!.querySelectorAll('[role="radio"]')]
          .at(-1)!
          .getAttribute("aria-checked"),
      ).toBe("true");
      expect(notify).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });

    it("change role, 500: the flyout's Banner, nothing read again", async () => {
      reset();
      updateMemberRole.mockRejectedValue(new ApiError(500, "internal"));
      await changeDanaToViewer();
      expect(flyout()!.querySelector('[role="alert"]')).not.toBeNull();
      expect(memberParam()).toBe(dana.userId);
      expect(refresh).not.toHaveBeenCalled();
    });

    it("remove, 403: a notice that the permission changed, the list read again, the flyout closed", async () => {
      reset();
      removeMember.mockRejectedValue(new ApiError(403, "forbidden"));
      await removeDanaFromFlyout();
      expect(removeMember).toHaveBeenCalledWith(WORKSPACE, dana.userId);
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: t.failed.forbidden,
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(memberParam()).toBeNull();
    });

    it("remove, 404: a notice that the member is gone, the list read again, the flyout closed", async () => {
      reset();
      removeMember.mockRejectedValue(new ApiError(404, "member_not_found"));
      await removeDanaFromFlyout();
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: t.failed.gone.replace("{name}", "Dana Müller"),
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(memberParam()).toBeNull();
    });

    it("remove from the row menu, 403: the notice and the list read again", async () => {
      reset();
      removeMember.mockRejectedValue(new ApiError(403, "forbidden"));
      await mount(robin);
      const items = await openMenu("Dana Müller");
      await act(async () =>
        items.find((item) => item.textContent === t.remove)!.click(),
      );
      await settle();
      await act(async () =>
        buttonIn(
          document.querySelector('[role="alertdialog"]')!,
          t.questions.removeConfirm,
        )!.click(),
      );
      await settle();
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: t.failed.forbidden,
      });
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("the skeleton keeps the table's shape", async () => {
    ({ unmount } = await mountI18n(<TeamMembersSkeleton />));
    expect(document.querySelector("table")?.getAttribute("aria-busy")).toBe(
      "true",
    );
  });
});
