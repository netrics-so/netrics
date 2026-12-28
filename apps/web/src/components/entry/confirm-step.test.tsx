// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

import { ConfirmStep } from "./confirm-step";

/*
 * The confirm step on `/` (spec "Confirm your address"): the sentence
 * names the server's address, the two buttons, the cooldown as the
 * resend button's reason, "Wrong address?" with the address selected and
 * its error on the field, and one Banner for the step's failures.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => notify,
}));

const resendConfirmation = vi.fn();
const changeUnconfirmedEmail = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  resendConfirmation: (...args: unknown[]) =>
    resendConfirmation(...args) as unknown,
  changeUnconfirmedEmail: (...args: unknown[]) =>
    changeUnconfirmedEmail(...args) as unknown,
}));

const { ApiError } = await import("@/lib/api");

const EMAIL = "robin@example.org";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  refresh.mockReset();
  notify.mockReset();
  resendConfirmation.mockReset();
  resendConfirmation.mockResolvedValue(undefined);
  changeUnconfirmedEmail.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function open(locale: Locale = "en") {
  ({ unmount } = await mountI18n(<ConfirmStep email={EMAIL} />, locale));
}
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
const text = () => document.body.textContent ?? "";
/** Waits until the change form and the resend button are no longer busy. */
const settle = () =>
  vi.waitFor(() =>
    expect(document.querySelector('[aria-busy="true"]')).toBeNull(),
  );
/** What the page said politely last (a busy button's announcement). */
const announced = () =>
  [...document.querySelectorAll('[aria-live="polite"]')]
    .map((region) => region.textContent)
    .join("");

/** Opens "Wrong address?" and returns its address field. */
async function openChange() {
  await act(async () => document.querySelector("summary")!.click());
  const input = document.querySelector<HTMLInputElement>(
    'input[name="email"]',
  )!;
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  return input;
}

describe("ConfirmStep", () => {
  it("names the address and offers the two buttons, the disclosure and the help line", async () => {
    await open();
    const t = authEn.confirmAddress;
    expect(document.querySelector("h1")?.textContent).toBe(t.title);
    expect(text()).toContain(
      `We sent a link to ${EMAIL}. Open it to go on. It works for 24 hours.`,
    );
    // The address in the sentence is a Verbatim: never hyphenated.
    expect(
      document.querySelector('h1 + p [data-slot="verbatim"]')?.textContent,
    ).toBe(EMAIL);
    expect(button(t.check)).toBeDefined();
    expect(button(t.resend)).toBeDefined();
    expect(document.querySelector("summary")?.textContent).toBe(t.wrongAddress);
    expect(text()).toContain(t.help);
  });

  it("after a resend the button waits with the seconds as its reason", async () => {
    await open();
    const t = authEn.confirmAddress;
    await act(async () => button(t.resend).click());
    await settle();
    const resend = button(t.resend);
    expect(resend.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(
      resend.getAttribute("aria-describedby") ?? "",
    );
    expect(reason?.textContent).toBe("You can send it again in 60 s.");
    // Pressed while it waits: nothing more is sent.
    await act(async () => resend.click());
    expect(resendConfirmation).toHaveBeenCalledOnce();
  });

  it("too many mails is the one Banner, with the focus", async () => {
    resendConfirmation.mockRejectedValue(new ApiError(429, "email_send_limit"));
    await open();
    await act(async () => button(authEn.confirmAddress.resend).click());
    await settle();
    const banner = document.querySelector('[data-testid="entry-banner"]');
    expect(banner?.textContent).toBe(authEn.confirmAddress.tooMany);
    expect(document.activeElement).toBe(banner);
  });

  it("a change whose mail failed, then a resend that is sent: no Banner beside the notice", async () => {
    await open();
    const t = authEn.confirmAddress;
    await act(async () => document.querySelector("summary")!.click());
    await settle();
    const input = document.querySelector<HTMLInputElement>(
      'input[name="email"]',
    )!;
    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(502, "email_delivery_failed"),
    );
    input.value = "new@example.org";
    await act(async () => input.closest("form")!.requestSubmit());
    await settle();
    const banner = () => document.querySelector('[data-testid="entry-banner"]');
    expect(banner()?.textContent).toBe(t.sendFailed);

    await act(async () => button(t.resend).click());
    await settle();
    expect(resendConfirmation).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "success" }),
    );
    expect(banner()).toBeNull();
  });

  it("Wrong address? selects the address; a refusal is the field's error; a change names the new one", async () => {
    await open();
    const t = authEn.confirmAddress;
    await act(async () => document.querySelector("summary")!.click());
    await settle();
    const input = document.querySelector<HTMLInputElement>(
      'input[name="email"]',
    )!;
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe(EMAIL);
    // (An email input has no selection range to read; the journey and
    // the picture show it selected.)

    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(400, "email_unusable"),
    );
    input.value = "taken@example.org";
    await act(async () => input.closest("form")!.requestSubmit());
    await settle();
    expect(text()).toContain(t.unusable);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");

    changeUnconfirmedEmail.mockResolvedValueOnce({
      user: {
        id: "00000000-0000-4000-8000-0000000000a1",
        email: "new@example.org",
        displayName: "Robin",
        locale: null,
        emailConfirmed: false,
      },
      memberships: [],
    });
    input.value = "New@Example.org";
    await act(async () => input.closest("form")!.requestSubmit());
    await settle();
    expect(text()).toContain("We sent a link to new@example.org.");
    expect(text()).not.toContain(t.unusable);
    expect(document.querySelector("details")?.open).toBe(false);
  });

  it("a session that ended meanwhile is the Banner: the typed address stays, the page is not read again", async () => {
    await open();
    const input = await openChange();
    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(401, "unauthorized"),
    );
    input.value = "typed@example.org";
    await act(async () => input.closest("form")!.requestSubmit());
    await settle();
    const banner = document.querySelector('[data-testid="entry-banner"]');
    expect(banner?.textContent).toBe(authEn.authErrors.sessionExpired);
    expect(document.activeElement).toBe(banner);
    expect(input.value).toBe("typed@example.org");
    expect(refresh).not.toHaveBeenCalled();
    expect(changeUnconfirmedEmail).toHaveBeenCalledOnce();
  });

  it("a resend refused because the session ended is the Banner; the page is not read again", async () => {
    await open();
    expect(document.querySelector('[data-testid="entry-banner"]')).toBeNull();
    resendConfirmation.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    await act(async () => button(authEn.confirmAddress.resend).click());
    await settle();
    expect(resendConfirmation).toHaveBeenCalledOnce();
    const banner = document.querySelector('[data-testid="entry-banner"]');
    expect(banner?.textContent).toBe(authEn.authErrors.sessionExpired);
    expect(document.activeElement).toBe(banner);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("while a change is sent its button keeps its name, is busy and says Sending the link…", async () => {
    await open();
    const input = await openChange();
    let answer!: (value: unknown) => void;
    changeUnconfirmedEmail.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    const change = () => button(authEn.confirmAddress.change);
    expect(change().getAttribute("aria-busy")).toBeNull();
    expect(announced()).toBe("");
    input.value = "new@example.org";
    await act(async () => input.closest("form")!.requestSubmit());
    expect(change().getAttribute("aria-busy")).toBe("true");
    expect(announced()).toBe(authEn.confirmAddress.changing);
    await act(async () => answer(null));
  });

  it("in German", async () => {
    await open("de");
    const t = authDe.confirmAddress;
    expect(document.querySelector("h1")?.textContent).toBe(t.title);
    expect(text()).toContain(
      `Wir haben einen Link an ${EMAIL} geschickt. Öffne ihn, um weiterzumachen. Er gilt 24 Stunden.`,
    );
    await act(async () => button(t.check).click());
    await settle();
    expect(text()).toContain(t.notYet);
  });
});
