// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Member, WorkspaceRole } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { workspaceEn } from "@/messages/workspace/en";

import { MemberFlyout } from "./member-flyout";
import type { RoleChangeOutcome } from "./use-member-actions";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const t = workspaceEn.workspace.team;
const sentences = commonEn.common.roleSentences;
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const dana: Member = {
  id: ID(1),
  userId: ID(11),
  email: "dana@example.org",
  displayName: "Dana Müller",
  role: "editor",
  createdAt: "2026-12-01T10:00:00.000Z",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function open(
  actorRole: WorkspaceRole,
  change: (
    member: Member,
    role: WorkspaceRole,
  ) => Promise<RoleChangeOutcome> = async () => ({
    kind: "changed",
  }),
  member: Member = dana,
  onlyOwner = false,
) {
  ({ unmount } = await mountI18n(
    <MemberFlyout
      member={member}
      actor={{ userId: ID(99), role: actorRole }}
      onlyOwner={onlyOwner}
      busy={false}
      onOpenChange={() => {}}
      onChangeRole={change}
      onRemove={async () => false}
    />,
  ));
}

const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="member-flyout"]')!;
const radios = () => [
  ...flyout().querySelectorAll<HTMLElement>('[role="radio"]'),
];
const radioTitles = () =>
  radios().map(
    (radio) =>
      document.getElementById(
        (radio.getAttribute("aria-labelledby") ?? "").split(" ").pop()!,
      )?.textContent,
  );
const button = (text: string) =>
  [...flyout().querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent === text,
  );
const disabled = (element: HTMLElement) =>
  element.getAttribute("aria-disabled") === "true" ||
  (element as HTMLButtonElement).disabled;
const describedBy = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

async function click(element: HTMLElement) {
  await act(async () => {
    element.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function submit() {
  await act(async () => {
    flyout().querySelector<HTMLFormElement>("form")!.requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("MemberFlyout", () => {
  it("titles the flyout with the name and the email", async () => {
    await open("owner");
    expect(flyout().textContent).toContain("Dana Müller");
    expect(flyout().textContent).toContain("dana@example.org");
  });

  it("a reader sees a KeyValueList and no option", async () => {
    await open("viewer");
    expect(radios()).toHaveLength(0);
    expect(flyout().querySelector("dl")).not.toBeNull();
    expect(flyout().textContent).toContain(t.flyout.joined);
    expect(flyout().textContent).toContain(t.roleNames.editor);
    expect(flyout().textContent).toContain(t.flyout.readOnly);
    expect(button(t.flyout.save)).toBeUndefined();
    expect(button(t.remove)).toBeUndefined();
    expect(button(commonEn.common.close)).toBeDefined();
  });

  it("an admin reading an owner is told only an owner changes it", async () => {
    await open("admin", undefined, { ...dana, role: "owner" });
    expect(radios()).toHaveLength(0);
    expect(flyout().textContent).toContain(t.flyout.readOnlyOwner);
  });

  it("the own row says who could change the role: another owner or admin, another owner, or for the only owner how to get one", async () => {
    const self = (role: WorkspaceRole): Member => ({
      ...dana,
      userId: ID(99),
      role,
    });
    for (const [role, onlyOwner, line] of [
      ["editor", false, t.flyout.readOnlySelf],
      ["admin", false, t.flyout.readOnlySelf],
      ["owner", false, t.flyout.readOnlySelfOwner],
      ["owner", true, t.onlyOwner],
    ] as const) {
      await open(role, undefined, self(role), onlyOwner);
      expect(flyout().textContent, `${role} ${onlyOwner}`).toContain(line);
      if (role === "owner")
        expect(flyout().textContent).not.toContain(t.flyout.readOnlySelf);
      await unmount?.();
      unmount = null;
      document.body.innerHTML = "";
    }
  });

  it("only roleOptionsForTarget's roles are offered, each with its sentence", async () => {
    await open("admin");
    expect(radioTitles()).toEqual([
      t.roleNames.admin,
      t.roleNames.editor,
      t.roleNames.viewer,
    ]);
    expect(flyout().textContent).toContain(sentences.admin);
    expect(flyout().textContent).not.toContain(sentences.owner);
    await unmount?.();
    document.body.innerHTML = "";
    await open("owner");
    expect(radioTitles()).toEqual([
      t.roleNames.owner,
      t.roleNames.admin,
      t.roleNames.editor,
      t.roleNames.viewer,
    ]);
    // The member's own role is the choice.
    expect(radios()[2]!.getAttribute("aria-checked")).toBe("true");
  });

  it('"Change role" is disabled with its reason until another role is picked', async () => {
    const change = vi.fn(async () => ({ kind: "cancelled" }) as const);
    await open("owner", change);
    const save = button(t.flyout.save)!;
    expect(disabled(save)).toBe(true);
    expect(describedBy(save)).toContain(commonEn.common.nothingToSave);
    await submit();
    expect(change).not.toHaveBeenCalled();

    await click(radios()[1]!);
    expect(disabled(button(t.flyout.save)!)).toBe(false);
    await submit();
    expect(change).toHaveBeenCalledWith(dana, "admin");
  });

  it("409 last_owner is the Banner and the flyout stays open with the choice kept", async () => {
    const change = vi.fn(async (): Promise<RoleChangeOutcome> => ({
      kind: "failed",
      message: t.failed.lastOwner,
    }));
    await open("owner", change);
    await click(radios()[3]!);
    await submit();
    const alert = flyout().querySelector<HTMLElement>('[role="alert"]');
    expect(alert?.textContent).toContain(t.failed.lastOwner);
    expect(document.activeElement).toBe(alert);
    expect(flyout().isConnected).toBe(true);
    expect(radios()[3]!.getAttribute("aria-checked")).toBe("true");
    expect(flyout().querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
});
