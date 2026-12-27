// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { shellEn } from "@/messages/shell/en";
import { workspaceEn } from "@/messages/workspace/en";
import { settle, typeInto } from "@/test/interact";

import {
  NewWorkspaceFlyoutProvider,
  useNewWorkspaceFlyout,
} from "./new-workspace-flyout";

/*
 * The shell's New workspace flyout (spec "New workspace"): opened by
 * useNewWorkspaceFlyout, a new form per opening, the discard question,
 * success and the address gate as full loads (Review Focus 2).
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const createWorkspace = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createWorkspace: (...args: unknown[]) => createWorkspace(...args) as unknown,
}));

const { ApiError } = await import("@/lib/api");

const t = shellEn.shell.newWorkspace;
const form = workspaceEn.workspace.newWorkspace;
const common = commonEn.common;
const ID = "00000000-0000-4000-8000-0000000000a1";

const assign = vi.fn();
const realLocation = window.location;

let opener: { open(): void };
function Opener() {
  opener = useNewWorkspaceFlyout();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
async function mount() {
  ({ unmount } = await mountI18n(
    <NewWorkspaceFlyoutProvider>
      <Opener />
    </NewWorkspaceFlyoutProvider>,
  ));
}
async function open() {
  await act(async () => opener.open());
  await settle(50);
}

const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="new-workspace-flyout"]');
const nameInput = () =>
  flyout()!.querySelector<HTMLInputElement>('input[name="name"]')!;
const button = (name: string, within: ParentNode = document) =>
  Array.from(within.querySelectorAll<HTMLButtonElement>("button")).find(
    (element) => element.textContent?.trim() === name,
  )!;
const question = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');
async function press(element: HTMLElement) {
  await act(async () => element.click());
  await settle(50);
}
async function submit() {
  await act(async () =>
    flyout()!
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  await settle(50);
}

beforeEach(() => {
  createWorkspace.mockReset();
  createWorkspace.mockResolvedValue({
    workspace: { id: ID, name: "Acme" },
    demoDashboardId: null,
  });
  assign.mockReset();
  push.mockReset();
  notify.mockReset();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...realLocation, assign, pathname: "/workspaces/w1", search: "" },
  });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  Object.defineProperty(window, "location", {
    configurable: true,
    value: realLocation,
  });
});

describe("NewWorkspaceFlyout", () => {
  it("renders nothing before it is opened; opens with the name and the box", async () => {
    await mount();
    expect(flyout()).toBeNull();
    await open();
    expect(flyout()!.textContent).toContain(t.title);
    expect(flyout()!.textContent).toContain(t.description);
    expect(nameInput().value).toBe("");
    expect(
      flyout()!
        .querySelector('[role="checkbox"]')!
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(button(form.create, flyout()!)).toBeDefined();
    expect(button(common.cancel, flyout()!)).toBeDefined();
  });

  it("each opening is a new form", async () => {
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await press(button(common.cancel, flyout()!));
    await press(button(common.discard, question()!));
    await open();
    expect(nameInput().value).toBe("");
  });

  it("Cancel with a typed name asks", async () => {
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await press(button(common.cancel, flyout()!));
    expect(question()!.textContent).toContain(t.discardTitle);
    expect(question()!.textContent).toContain(t.discardText);
    await press(button(common.keepEditing, question()!));
    expect(question()).toBeNull();
    expect(nameInput().value).toBe("Acme");
    await press(button(common.cancel, flyout()!));
    await press(button(common.discard, question()!));
    expect(flyout()?.getAttribute("data-open")).not.toBe("");
  });

  it("only the box unticked: the question is true for it too", async () => {
    await mount();
    await open();
    await press(flyout()!.querySelector<HTMLElement>('[role="checkbox"]')!);
    await press(button(common.cancel, flyout()!));
    // Nothing typed: it does not speak of a name.
    expect(t.discardText).not.toMatch(/name/i);
    expect(question()!.textContent).toContain(t.discardText);
  });

  it("a validation failure after a refused save: only the field's error, with the focus", async () => {
    createWorkspace.mockRejectedValueOnce(
      new ApiError(429, "too_many_requests"),
    );
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    expect(
      flyout()!.querySelector('[data-testid="form-failure"]'),
    ).not.toBeNull();
    await typeInto(nameInput(), " ");
    await submit();
    expect(flyout()!.querySelector('[data-testid="form-failure"]')).toBeNull();
    expect(document.activeElement).toBe(nameInput());
    // The same field failure again takes the focus again.
    (document.activeElement as HTMLElement).blur();
    await submit();
    expect(document.activeElement).toBe(nameInput());
  });

  it("Cancel with nothing typed closes without a question", async () => {
    await mount();
    await open();
    await press(button(common.cancel, flyout()!));
    expect(question()).toBeNull();
  });

  it("success navigates with a full load", async () => {
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    expect(createWorkspace).toHaveBeenCalledWith(
      "Acme",
      true,
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(assign).toHaveBeenCalledExactlyOnceWith(`/workspaces/${ID}`);
    // Clean by then: nothing asks on the way out.
    expect(question()).toBeNull();
  });

  it("a retry with another name adopts the workspace a lost request made: a notice names it", async () => {
    createWorkspace
      .mockRejectedValueOnce(new ApiError(502, "api_unreachable"))
      // The key was recorded with the first name (#1363) …
      .mockRejectedValueOnce(new ApiError(422, "idempotency_key_reused"))
      // … which the server answers with the workspace it made.
      .mockResolvedValueOnce({
        workspace: { id: ID, name: "Acme" },
        demoDashboardId: null,
      });
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    expect(assign).not.toHaveBeenCalled();
    await typeInto(nameInput(), "Beta");
    await submit();
    expect(createWorkspace.mock.calls.map((call) => call[0])).toEqual([
      "Acme",
      "Beta",
      "Acme",
    ]);
    // Inside the app, so the notice is seen on the Overview.
    expect(push).toHaveBeenCalledExactlyOnceWith(`/workspaces/${ID}`);
    expect(assign).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      kind: "info",
      title: form.adopted.replace("{name}", "Acme"),
    });
    expect(question()).toBeNull();
  });

  it("sends one key per opening: the same on a retry, a new one after reopening", async () => {
    createWorkspace
      .mockRejectedValueOnce(new ApiError(500, "internal_error"))
      .mockRejectedValueOnce(new ApiError(500, "internal_error"))
      .mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    await submit();
    await press(button(common.cancel, flyout()!));
    await press(button(common.discard, question()!));
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    const keys = createWorkspace.mock.calls.map((call) => call[2] as string);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("403 email_not_confirmed goes to /?new=1 with a full load", async () => {
    createWorkspace.mockRejectedValue(new ApiError(403, "email_not_confirmed"));
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    expect(assign).toHaveBeenCalledExactlyOnceWith("/?new=1");
    expect(flyout()!.querySelector('[data-testid="form-failure"]')).toBeNull();
    expect(question()).toBeNull();
  });

  it("another failure is told at the top with the focus, and the name stays", async () => {
    createWorkspace.mockRejectedValue(new ApiError(429, "too_many_requests"));
    await mount();
    await open();
    await typeInto(nameInput(), "Acme");
    await submit();
    const failure = flyout()!.querySelector<HTMLElement>(
      '[data-testid="form-failure"]',
    )!;
    expect(failure.textContent).toContain(form.tooMany);
    expect(document.activeElement).toBe(failure);
    expect(nameInput().value).toBe("Acme");
    expect(assign).not.toHaveBeenCalled();
  });

  it("a name of spaces is the field's error, with the focus, and sends nothing", async () => {
    await mount();
    await open();
    await typeInto(nameInput(), "   ");
    await submit();
    expect(flyout()!.textContent).toContain(form.nameRequired);
    expect(document.activeElement).toBe(nameInput());
    expect(createWorkspace).not.toHaveBeenCalled();
  });
});

describe("useNewWorkspaceFlyout outside the shell", () => {
  it("opens the page for a new workspace", async () => {
    ({ unmount } = await mountI18n(<Opener />));
    opener.open();
    expect(assign).toHaveBeenCalledWith("/?new=1");
  });
});
