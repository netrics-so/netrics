// @vitest-environment jsdom
import { act, useEffect, useState, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { InvitationResponse, WorkspaceRole } from "@netrics/contracts";

import { holdRouteRefresh } from "@/components/page/use-route-refresh";
import { mountI18n } from "@/lib/i18n/test-render";
import { subscribePageState } from "@/lib/leave-guard";
import { settle, typeInto } from "@/test/interact";
import { workspaceEn } from "@/messages/workspace/en";

import { InviteFlyout } from "./invite-flyout";

const createInvitation = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createInvitation: (...args: unknown[]) =>
    createInvitation(...args) as unknown,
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
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => () => {},
}));

const team = workspaceEn.workspace.team;
const t = team.inviteFlyout;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const LINK = "https://app.example.org/invite/secret-token-for-the-test-0042";

const answer: InvitationResponse = {
  invitation: {
    id: "00000000-0000-4000-8000-000000000003",
    email: "sam@example.org",
    role: "viewer",
    delivery: "manual",
    invitedByName: "Robin",
    createdAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2026-12-08T10:00:00.000Z",
  },
  inviteUrl: LINK,
};

let setOpen: (open: boolean) => void = () => {};
function Harness({ role }: { role: WorkspaceRole }) {
  const [open, set] = useState(true);
  setOpen = set;
  // URL state on the Team page (useFlyoutParam): while it is open, the
  // route's refreshes wait (useRouteRefresh).
  useEffect(() => (open ? holdRouteRefresh() : undefined), [open]);
  return (
    <InviteFlyout
      workspaceId={WORKSPACE}
      workspaceName="Acme"
      actorRole={role}
      openInvitations={[]}
      open={open}
      onOpenChange={set}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
const writeText = vi.fn(async () => {});
beforeEach(() => {
  createInvitation.mockReset();
  createInvitation.mockResolvedValue(answer);
  writeText.mockClear();
  refresh.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  window.history.replaceState(null, "", `/workspaces/${WORKSPACE}/team`);
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(role: WorkspaceRole = "owner") {
  ({ unmount } = await mountI18n(<Harness role={role} />));
  await settle();
}

const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="invite-flyout"]');
const buttons = (scope: ParentNode | null = flyout()) =>
  [...(scope?.querySelectorAll<HTMLElement>("button") ?? [])].map(
    (button) => button.textContent,
  );
const button = (text: string, scope: ParentNode | null = flyout()) =>
  [...(scope?.querySelectorAll<HTMLElement>("button") ?? [])].find(
    (candidate) => candidate.textContent === text,
  )!;
const radios = () => [
  ...flyout()!.querySelectorAll<HTMLElement>('[role="radio"]'),
];
const radioTitle = (radio: HTMLElement) =>
  document.getElementById(
    (radio.getAttribute("aria-labelledby") ?? "").split(" ").pop()!,
  )?.textContent;
const question = () =>
  [...document.querySelectorAll<HTMLElement>('[role="alertdialog"]')].at(-1) ??
  null;

async function showLink() {
  await mount();
  const email = flyout()!.querySelector<HTMLInputElement>(
    'input[type="email"]',
  )!;
  await typeInto(email, "Sam@example.org");
  await act(async () =>
    flyout()!.querySelector<HTMLFormElement>("form")!.requestSubmit(),
  );
  await settle();
}

async function reopen() {
  await act(async () => setOpen(false));
  await settle(400);
  await act(async () => setOpen(true));
  await settle();
}

describe("invite flyout", () => {
  it("only rolesGrantableBy's roles are offered and Viewer is chosen", async () => {
    await mount("admin");
    expect(radios().map(radioTitle)).toEqual([
      team.roleNames.admin,
      team.roleNames.editor,
      team.roleNames.viewer,
    ]);
    const chosen = radios().filter(
      (radio) => radio.getAttribute("aria-checked") === "true",
    );
    expect(chosen.map(radioTitle)).toEqual([team.roleNames.viewer]);
    await unmount?.();
    unmount = null;
    document.body.innerHTML = "";
    await mount("owner");
    expect(radios().map(radioTitle)).toEqual([
      team.roleNames.owner,
      team.roleNames.admin,
      team.roleNames.editor,
      team.roleNames.viewer,
    ]);
  });

  it("the email field has the focus", async () => {
    await mount();
    expect(document.activeElement).toBe(
      flyout()!.querySelector('input[type="email"]'),
    );
  });

  it('the done state shows the link once with Copy and "Done"', async () => {
    await showLink();
    const text = flyout()!.textContent ?? "";
    expect(text).toContain(
      t.linkSentence.replace("{email}", "sam@example.org"),
    );
    expect(text.split(LINK)).toHaveLength(2);
    // The address in the sentence is a Verbatim: never hyphenated.
    expect(
      flyout()!.querySelector('p [data-slot="verbatim"]')?.textContent,
    ).toBe("sam@example.org");
    expect(buttons()).toEqual(expect.arrayContaining([t.copy, t.done]));
    expect(buttons()).not.toContain(team.invite);
    expect(flyout()!.querySelector("form")).toBeNull();
    // Nowhere as an attribute (only the CodeBlock's text holds it).
    expect(document.body.outerHTML.split(LINK)).toHaveLength(2);
  });

  it("closing before Copy asks; after Copy it closes without a question; either way the link is gone when the flyout opens again", async () => {
    await showLink();
    // The list is read again only once the flyout has closed.
    expect(refresh).not.toHaveBeenCalled();
    // Done before Copy: the question.
    await act(async () => button(t.done).click());
    await settle();
    expect(question()?.textContent).toContain(t.uncopiedTitle);
    await act(async () => button(t.uncopiedCancel, question()).click());
    await settle(300);
    expect(flyout()!.textContent).toContain(LINK);
    // Close anyway.
    await act(async () => button(t.done).click());
    await settle();
    await act(async () => button(t.uncopiedConfirm, question()).click());
    await settle(400);
    expect(document.body.textContent).not.toContain(LINK);
    expect(refresh).toHaveBeenCalledTimes(1);
    await reopen();
    expect(document.body.textContent).not.toContain(LINK);
    expect(flyout()!.querySelector("form")).not.toBeNull();
    expect(
      flyout()!.querySelector<HTMLInputElement>('input[type="email"]')!.value,
    ).toBe("");

    // Again, copied this time: Done closes without a question.
    const email = flyout()!.querySelector<HTMLInputElement>(
      'input[type="email"]',
    )!;
    await typeInto(email, "sam@example.org");
    await act(async () =>
      flyout()!.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle();
    await act(async () => button(t.copy).click());
    await settle();
    expect(writeText).toHaveBeenCalledWith(LINK);
    await act(async () => button(t.done).click());
    await settle(400);
    expect(question()).toBeNull();
    expect(document.body.textContent).not.toContain(LINK);
    await reopen();
    expect(document.body.textContent).not.toContain(LINK);
  });

  it("with mail it closes after the answer and shows no link", async () => {
    createInvitation.mockResolvedValue({ ...answer, inviteUrl: null });
    await mount();
    const email = flyout()!.querySelector<HTMLInputElement>(
      'input[type="email"]',
    )!;
    await typeInto(email, "sam@example.org");
    await act(async () =>
      flyout()!.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle(400);
    expect(question()).toBeNull();
    expect(flyout()).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
