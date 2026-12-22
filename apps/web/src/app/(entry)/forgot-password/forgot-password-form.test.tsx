// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";
import { mountI18n } from "@/lib/i18n/test-render";

import { ForgotPasswordForm } from "./forgot-password-form";

/*
 * Forgot password (spec "Forgot password and new password", "Protections
 * that exist and are kept"): the same answer for every address, the way
 * back to an empty form, 429 and a failed request as the Banner with the
 * typed address kept, and nothing typed or of the library in an error.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const request = vi.fn();
vi.mock("@/lib/auth", () => ({
  requestPasswordReset: (...args: unknown[]) => request(...args) as unknown,
}));

const ADDRESS = "typed-marker-7a41@example.org";
const LIBRARY = "LIBRARY-MARKER-2f90: something";
/** better-auth's answer for every address it can read. */
const SENT = {
  data: {
    status: true,
    message:
      "If this email exists in our system, check your email for the reset link",
  },
  error: null,
};

let unmount: (() => Promise<void>) | null = null;
// Braces: a function returned from beforeEach is run after the test.
beforeEach(() => {
  request.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const email = () =>
  document.querySelector<HTMLInputElement>('input[name="email"]');
const banner = () => document.querySelector('[data-testid="entry-banner"]');
const sentState = () =>
  document.querySelector('[data-testid="forgot-password-sent"]');

async function open(locale: Locale = "en") {
  ({ unmount } = await mountI18n(<ForgotPasswordForm />, locale));
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

async function submit(address = ADDRESS) {
  email()!.value = address;
  await act(async () => document.querySelector("form")!.requestSubmit());
  await settle();
}

function button(name: string) {
  return [...document.querySelectorAll("button")].find(
    (element) => element.textContent === name,
  )!;
}

describe("ForgotPasswordForm", () => {
  it("posts, never gets; the field has autocomplete email", async () => {
    await open();
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
    expect(email()!.getAttribute("autocomplete")).toBe("email");
    expect(email()!.type).toBe("email");
  });

  it("sends the address and the page's own reset URL", async () => {
    request.mockResolvedValue(SENT);
    await open();
    await submit(`  ${ADDRESS} `);
    expect(request).toHaveBeenCalledWith({
      email: ADDRESS,
      redirectTo: `${window.location.origin}/reset-password`,
    });
  });

  for (const locale of ["en", "de"] as const) {
    it(`the answer is the same PageState for a request that succeeds and for one that the API answers 200 for an unknown address (${locale})`, async () => {
      const catalog = locale === "de" ? authDe : authEn;
      request.mockResolvedValue(SENT);
      await open(locale);
      await submit("has-an-account@example.org");
      const known = sentState()?.outerHTML;
      await unmount?.();
      document.body.innerHTML = "";
      await open(locale);
      await submit("nobody-has-this@example.org");
      const unknown = sentState()?.outerHTML;
      expect(known).toBeTruthy();
      expect(unknown).toBe(known);
      expect(document.querySelector("form")).toBeNull();
      expect(document.querySelector("h1")?.textContent).toBe(
        catalog.passwordReset.sentTitle,
      );
      expect(sentState()?.getAttribute("data-kind")).toBe("success");
      expect(document.querySelector('[role="status"]')?.textContent).toContain(
        catalog.passwordReset.sent
          .replace("{hours, plural, one {# hour} other {# hours}}", "1 hour")
          .replace(
            "{hours, plural, one {# Stunde} other {# Stunden}}",
            "1 Stunde",
          ),
      );
      // Neither the address nor the library's sentence is shown.
      expect(document.body.textContent).not.toContain("@example.org");
      expect(document.body.textContent).not.toContain("our system");
    });
  }

  it('the sent state focuses "Back to sign in", a link to /login', async () => {
    request.mockResolvedValue(SENT);
    await open();
    await submit();
    const back = document.activeElement as HTMLAnchorElement;
    expect(back.tagName).toBe("A");
    expect(back.getAttribute("href")).toBe("/login");
    expect(back.textContent).toBe("Back to sign in");
  });

  it('"Use another address" shows an empty form', async () => {
    request.mockResolvedValue(SENT);
    await open();
    await submit();
    await act(async () => button("Use another address").click());
    await settle();
    expect(sentState()).toBeNull();
    expect(email()!.value).toBe("");
    expect(document.activeElement).toBe(email());
    // And it sends again.
    await submit("second-address@example.org");
    expect(request).toHaveBeenCalledTimes(2);
    expect(sentState()).not.toBeNull();
  });

  it("429 keeps the form and the typed address", async () => {
    request.mockResolvedValue({
      data: null,
      error: { status: 429, message: LIBRARY },
    });
    await open();
    await submit();
    expect(sentState()).toBeNull();
    expect(email()!.value).toBe(ADDRESS);
    expect(banner()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(document.activeElement).toBe(banner());
  });

  it("a request the server fails (5xx) keeps the form and the typed address", async () => {
    request.mockResolvedValue({
      data: null,
      error: { status: 500, message: `${LIBRARY} ${ADDRESS}` },
    });
    await open();
    await submit();
    expect(email()!.value).toBe(ADDRESS);
    expect(banner()?.textContent).toBe(authEn.passwordReset.requestFailed);
  });

  it("a failed network is the Banner, not a throw", async () => {
    request.mockRejectedValue(new TypeError(`Failed to fetch ${LIBRARY}`));
    await open();
    await submit();
    expect(banner()?.textContent).toBe(authEn.authErrors.network);
    expect(email()!.value).toBe(ADDRESS);
  });

  it("an address the API cannot read is the field's error", async () => {
    request.mockResolvedValue({
      data: null,
      error: { status: 400, code: "VALIDATION_ERROR", message: LIBRARY },
    });
    await open();
    await submit("not-an-address");
    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(email());
    expect(email()!.getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).toContain(authEn.authErrors.invalidEmail);
  });

  it("an empty field says so and sends nothing", async () => {
    await open();
    await submit("   ");
    expect(request).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(email());
    expect(document.body.textContent).toContain(authEn.authErrors.emailMissing);
  });

  it("no typed value and no library message appears in any error", async () => {
    await open();
    for (const error of [
      { status: 429, message: LIBRARY },
      {
        status: 400,
        code: "VALIDATION_ERROR",
        message: `${LIBRARY} ${ADDRESS}`,
      },
      { status: 500, code: "INTERNAL", message: `${LIBRARY} ${ADDRESS}` },
    ]) {
      request.mockResolvedValueOnce({ data: null, error });
      await submit();
      const text = document.body.textContent ?? "";
      expect(text).not.toContain("typed-marker");
      expect(text).not.toContain("LIBRARY-MARKER");
    }
  });
});
