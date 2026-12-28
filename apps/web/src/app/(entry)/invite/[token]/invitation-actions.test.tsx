// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Terms } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";
import { commonDe } from "@/messages/common/de";
import { commonEn } from "@/messages/common/en";

import {
  InvitationActions,
  type InvitationPreview,
} from "./invitation-actions";

/*
 * An invitation's open blocks (spec "Invitation"): signed out (the
 * account form), signed in as the invited address (accept), signed in as
 * someone else (sign out in place); the headers the sign-up carries; an
 * accept that fails after the account was made; 410 to the closed state;
 * and the token in no text, notice, storage or link but the sign-in
 * link's `next`, which is the invitation's own path.
 */

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
}));

const signUpEmail = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/auth", () => ({
  signUp: { email: (...args: unknown[]) => signUpEmail(...args) as unknown },
  signOut: () => signOut() as unknown,
}));

const accept = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  acceptInvitation: (token: string) => accept(token) as unknown,
}));

const endNoticeSession = vi.fn();
vi.mock("@/lib/notify/notify-provider", () => ({
  endNoticeSession: () => endNoticeSession() as unknown,
}));

const { ApiError } = await import("@/lib/api");

/* A token as the API makes them, and invented addresses. */
const TOKEN = "Zk3rT0kenOnlyInTheUrl_9Qx";
const TERMS: Terms = {
  termsUrl: "https://example.org/terms",
  privacyUrl: "https://example.org/privacy",
};
const INVITATION: InvitationPreview = {
  workspace: "Acme",
  email: "dana@example.org",
  role: "editor",
};
const WORKSPACE_ID = "8d6c1f3e-4b2a-4c1d-9e0f-123456789abc";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  for (const mock of [replace, refresh, signUpEmail, signOut, accept])
    mock.mockReset();
  endNoticeSession.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});
/** Unmounts what `open` mounted. */
async function close() {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
}
afterEach(close);

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`);
const box = () => document.querySelector<HTMLElement>('[role="checkbox"]');
const banner = () => document.querySelector('[data-testid="entry-banner"]');
const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  );
const errorOf = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
const text = () => document.body.textContent ?? "";
const links = () =>
  [...document.querySelectorAll("a")].map((a) => ({
    name: a.textContent,
    href: a.getAttribute("href"),
  }));
/** What the page said politely last (a busy button's announcement). */
const announced = () =>
  [...document.querySelectorAll('[aria-live="polite"]')]
    .map((region) => region.textContent)
    .join("");

async function open(
  signedIn: string | null,
  options: { terms?: Terms | null; locale?: Locale } = {},
) {
  ({ unmount } = await mountI18n(
    <InvitationActions
      token={TOKEN}
      invitation={INVITATION}
      signedIn={signedIn}
      terms={options.terms ?? null}
    />,
    options.locale ?? "en",
  ));
}

/**
 * Sends the block's form and waits until it was answered: no form of the
 * page busy any more, or on the way to the workspace (the form stays busy
 * while the page goes).
 */
async function send() {
  await act(async () => document.querySelector("form")!.requestSubmit());
  await vi.waitFor(() => {
    if (replace.mock.calls.length > 0) return;
    expect(document.querySelector('form[aria-busy="true"]')).toBeNull();
  });
}

function fill() {
  input("name")!.value = "Dana Müller";
  input("password")!.value = "long-enough-0000";
}

describe("InvitationActions", () => {
  it("every block opens with the title, the role and the invited address, and the role's sentence", async () => {
    for (const signedIn of [null, "dana@example.org", "bo@example.org"]) {
      await open(signedIn);
      expect(document.querySelector("h1")?.textContent).toBe("Join Acme");
      expect(text()).toContain(
        "You were invited as editor with dana@example.org.",
      );
      expect(text()).toContain(commonEn.common.roleSentences.editor);
      await close();
    }
  });

  it("signed out: the account form, the email field read-only with autocomplete email, the password new-password", async () => {
    await open(null);
    const email = input("email")!;
    expect(email.readOnly).toBe(true);
    expect(email.value).toBe("dana@example.org");
    expect(email.getAttribute("autocomplete")).toBe("email");
    expect(errorOf(email)).toContain("The invitation is for this address.");
    expect(input("name")!.getAttribute("autocomplete")).toBe("name");
    expect(input("password")!.getAttribute("autocomplete")).toBe(
      "new-password",
    );
    expect(errorOf(input("password")!)).toContain("At least 8 characters.");
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
    expect(button("Create account and join")).toBeDefined();
    expect(text()).toContain(
      "Already have an account for dana@example.org? Sign in",
    );
    expect(box()).toBeNull();
  });

  it("signed in as the invited address: Accept invitation and Not now", async () => {
    await open("Dana@Example.org");
    expect(input("password")).toBeNull();
    expect(button("Accept invitation")).toBeDefined();
    const notNow = [...document.querySelectorAll("a")].find(
      (a) => a.textContent === "Not now",
    );
    expect(notNow?.getAttribute("href")).toBe("/");
    accept.mockResolvedValue({ workspaceId: WORKSPACE_ID });
    await send();
    expect(accept).toHaveBeenCalledWith(TOKEN);
    expect(replace).toHaveBeenCalledWith(`/workspaces/${WORKSPACE_ID}`);
  });

  it("signed in as someone else: a warning names both addresses on their own lines; one button signs out and shows the account form in place", async () => {
    await open("bo@example.org");
    const warning = document.querySelector(
      '[data-testid="invite-other-account"]',
    )!;
    expect(warning.textContent).toContain(
      "You are signed in as bo@example.org.",
    );
    expect(warning.textContent).toContain(
      "This invitation is for dana@example.org.",
    );
    expect(warning.querySelector("br")).not.toBeNull();
    expect(button("Accept invitation")).toBeUndefined();
    expect(input("password")).toBeNull();
    signOut.mockResolvedValue({ data: { success: true } });
    await send();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(endNoticeSession).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalled();
    // The next step is here, not "Creating account…" stuck on a button.
    expect(button("Create account and join")).toBeDefined();
    expect(button("Create account and join")!.disabled).toBe(false);
    expect(document.activeElement).toBe(input("name"));
    expect(replace).not.toHaveBeenCalled();
  });

  it("a failed sign-out says so and keeps the block", async () => {
    await open("bo@example.org");
    signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    await send();
    expect(text()).toContain(authEn.entryFrame.signOutFailed);
    expect(button("Sign out and continue")).toBeDefined();
    expect(endNoticeSession).not.toHaveBeenCalled();
  });

  it("the sign-up carries the invitation header, and the terms header only with terms", async () => {
    await open(null);
    fill();
    signUpEmail.mockResolvedValue({ error: null });
    accept.mockResolvedValue({ workspaceId: WORKSPACE_ID });
    await send();
    expect(signUpEmail).toHaveBeenCalledWith(
      {
        name: "Dana Müller",
        email: "dana@example.org",
        password: "long-enough-0000",
      },
      { headers: { "x-netrics-invitation-token": TOKEN } },
    );
    expect(accept).toHaveBeenCalledWith(TOKEN);
    expect(replace).toHaveBeenCalledWith(`/workspaces/${WORKSPACE_ID}`);
    await close();

    signUpEmail.mockClear();
    await open(null, { terms: TERMS });
    fill();
    await act(async () => box()!.click());
    await send();
    expect(signUpEmail.mock.calls[0]![1]).toEqual({
      headers: {
        "x-netrics-invitation-token": TOKEN,
        "x-netrics-terms-accepted":
          "https://example.org/terms https://example.org/privacy",
      },
    });
  });

  it("the invited address is sent, never what the field was changed to", async () => {
    await open(null);
    fill();
    input("email")!.value = "mallory@example.org";
    signUpEmail.mockResolvedValue({ error: null });
    accept.mockResolvedValue({ workspaceId: WORKSPACE_ID });
    await send();
    expect(signUpEmail.mock.calls[0]![0]).toMatchObject({
      email: "dana@example.org",
    });
  });

  it("an unticked box sends nothing and takes the focus", async () => {
    await open(null, { terms: TERMS });
    expect(box()!.getAttribute("aria-checked")).toBe("false");
    fill();
    await send();
    expect(signUpEmail).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box());
    expect(errorOf(box()!)).toContain("Tick the box to create your account.");
  });

  it("the refusals of the sign-up: a taken address on the email field, 429 the Banner", async () => {
    await open(null);
    fill();
    signUpEmail.mockResolvedValueOnce({
      error: { status: 422, code: "USER_ALREADY_EXISTS", message: "LIBRARY" },
    });
    await send();
    expect(errorOf(input("email")!)).toContain(authEn.authErrors.userExists);
    expect(document.activeElement).toBe(input("email"));
    expect(text()).not.toContain("LIBRARY");
    fill();
    signUpEmail.mockResolvedValueOnce({ error: { status: 429 } });
    await send();
    expect(banner()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(input("password")!.value).toBe("");
    expect(accept).not.toHaveBeenCalled();
  });

  it("sign-up succeeds and accept fails: the signed-in block with the Banner, the name and password not asked again", async () => {
    await open(null);
    fill();
    signUpEmail.mockResolvedValue({ error: null });
    accept.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await send();
    expect(input("name")).toBeNull();
    expect(input("password")).toBeNull();
    expect(button("Accept invitation")).toBeDefined();
    expect(banner()).not.toBeNull();
    expect(document.activeElement).toBe(banner());
    expect(replace).not.toHaveBeenCalled();
    // Accept again from there: on to the workspace.
    accept.mockResolvedValueOnce({ workspaceId: WORKSPACE_ID });
    await send();
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(`/workspaces/${WORKSPACE_ID}`);
  });

  it("403 invitation_email_mismatch is the Banner in the catalog's words", async () => {
    await open("dana@example.org");
    accept.mockRejectedValue(new ApiError(403, "invitation_email_mismatch"));
    await send();
    expect(banner()?.textContent).toBe(
      apiErrorsEn.apiErrors.invitation_email_mismatch,
    );
  });

  it("410 on accept switches to the used state, seen signed in: whom as, and Continue to the start; 404 to not found", async () => {
    await open("dana@example.org");
    accept.mockRejectedValue(new ApiError(410, "invitation_used"));
    await send();
    expect(document.querySelector("h1")?.textContent).toBe("Acme");
    expect(document.querySelector("h1 + p")?.textContent).toBe(
      `${authEn.invite.accepted}You are signed in as dana@example.org.`,
    );
    expect(button("Accept invitation")).toBeUndefined();
    // "Sign in" would lead this account to its own start: never offered.
    expect(links()).toEqual([{ name: authEn.invite.continue, href: "/" }]);
    expect(document.activeElement).toBe(document.querySelector("a"));
    await close();

    await open("dana@example.org");
    accept.mockRejectedValue(new ApiError(404, "invitation_not_found"));
    await send();
    expect(document.querySelector("h1")?.textContent).toBe(
      "Invitation not found",
    );
  });

  it("an invitation that closes right after the sign-up: signed in as the new account, Continue to its start", async () => {
    await open(null);
    fill();
    signUpEmail.mockResolvedValue({ error: null });
    accept.mockRejectedValue(new ApiError(410, "invitation_revoked"));
    await send();
    expect(document.querySelector("h1")?.textContent).toBe("Acme");
    expect(document.querySelector("h1 + p")?.textContent).toBe(
      `${authEn.invite.revoked}You are signed in as dana@example.org.`,
    );
    expect(links()).toEqual([{ name: authEn.invite.continue, href: "/" }]);
    // The footer names the new account.
    expect(refresh).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("while signing out the button keeps its name, is busy and says Signing out…", async () => {
    await open("bo@example.org");
    let answer!: (value: unknown) => void;
    signOut.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const signOutButton = () => button(authEn.invite.signOutAndContinue)!;
    expect(signOutButton().getAttribute("aria-busy")).toBeNull();
    expect(announced()).toBe("");
    await act(async () => document.querySelector("form")!.requestSubmit());
    expect(signOutButton().getAttribute("aria-busy")).toBe("true");
    expect(announced()).toBe(authEn.invite.signingOut);
    await act(async () => answer({ data: { success: true } }));
  });

  it("the token is in no text, notice or storage; the sign-in link's next is the invitation's own path", async () => {
    await open(null, { terms: TERMS });
    fill();
    signUpEmail.mockResolvedValue({ error: { status: 500 } });
    await send();
    const links = [...document.querySelectorAll("a")].map(
      (a) => a.getAttribute("href") ?? "",
    );
    const withToken = links.filter((href) => href.includes(TOKEN));
    expect(withToken).toEqual([
      `/login?next=${encodeURIComponent(`/invite/${TOKEN}`)}`,
    ]);
    const markup = document.body.innerHTML.replace(withToken[0]!, "");
    expect(markup).not.toContain(TOKEN);
    expect(endNoticeSession).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
  });

  it("speaks German", async () => {
    await open("bo@example.org", { locale: "de" });
    expect(document.querySelector("h1")?.textContent).toBe("Acme beitreten");
    expect(text()).toContain(
      `Du wurdest als ${commonDe.common.roles.editor} mit dana@example.org eingeladen.`,
    );
    expect(text()).toContain("Du bist als bo@example.org angemeldet.");
    expect(button(authDe.invite.signOutAndContinue)).toBeDefined();
  });
});
