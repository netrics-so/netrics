// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";
import { mountI18n } from "@/lib/i18n/test-render";

import { ResetPasswordForm } from "./reset-password-form";

/*
 * New password (spec "Forgot password and new password"): one field with
 * autocomplete new-password, the API's rule before any request, a token
 * the API refuses on submit turning the block into "This link no longer
 * works", success with "Sign in" replacing the history entry, and the
 * token in the request body only.
 */

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn() }),
}));

// A plain anchor that shows whether Next's Link replaces the history entry.
vi.mock("next/link", () => ({
  default: ({
    href,
    replace: replaceEntry,
    prefetch: _prefetch,
    ...props
  }: ComponentProps<"a"> & { replace?: boolean; prefetch?: boolean }) => (
    <a
      href={href}
      data-replace={replaceEntry ? "true" : undefined}
      {...props}
    />
  ),
}));

const reset = vi.fn();
const getSession = vi.fn();
vi.mock("@/lib/auth", () => ({
  resetPassword: (...args: unknown[]) => reset(...args) as unknown,
  getSession: () => getSession() as unknown,
}));

const signOut = vi.fn();
vi.mock("@/lib/use-sign-out", () => ({
  useSignOut: () => ({ pending: false, failed: false, signOut }),
}));

const TOKEN = "token-marker-c0ffee";
const SECRET = "typed-secret-marker-4d1a";
const LIBRARY = "LIBRARY-MARKER-81be: Invalid token";

let unmount: (() => Promise<void>) | null = null;
// Braces: a function returned from beforeEach is run after the test.
beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  reset.mockReset();
  getSession.mockReset();
  signOut.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const passwords = () =>
  document.querySelectorAll<HTMLInputElement>(
    'input[type="password"], input[autocomplete="new-password"]',
  );
const password = () =>
  document.querySelector<HTMLInputElement>('input[name="password"]')!;
const banner = () => document.querySelector('[data-testid="entry-banner"]');
const h1 = () => document.querySelector("h1")?.textContent;

async function open(locale: Locale = "en", signedIn: string | null = null) {
  ({ unmount } = await mountI18n(
    <ResetPasswordForm token={TOKEN} signedIn={signedIn} />,
    locale,
  ));
}

/** Submits `value` and waits until the form was answered (busy no more, or gone). */
async function submit(value = SECRET) {
  password().value = value;
  await act(async () => document.querySelector("form")!.requestSubmit());
  await vi.waitFor(() =>
    expect(document.querySelector('form[aria-busy="true"]')).toBeNull(),
  );
}

const OTHER = "bo@example.org";

describe("ResetPasswordForm", () => {
  it("autocomplete is new-password and there is one password field", async () => {
    await open();
    expect(passwords()).toHaveLength(1);
    expect(password().getAttribute("autocomplete")).toBe("new-password");
    expect(password().type).toBe("password");
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
    expect(h1()).toBe("Choose a new password");
    // The rule from the start, as the field's description.
    expect(document.body.textContent).toContain("At least 8 characters.");
  });

  it("the token is in the request body and nowhere on the page", async () => {
    reset.mockResolvedValue({ data: { status: true }, error: null });
    await open();
    expect(document.documentElement.outerHTML).not.toContain(TOKEN);
    await submit();
    expect(reset).toHaveBeenCalledWith({ newPassword: SECRET, token: TOKEN });
    expect(document.documentElement.outerHTML).not.toContain(TOKEN);
  });

  it("a password the API would refuse is the field's error and sends nothing", async () => {
    await open();
    await submit("short");
    expect(reset).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(password());
    expect(password().getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).toContain("Use at least 8 characters.");
    await submit("");
    expect(reset).not.toHaveBeenCalled();
    await submit("x".repeat(129));
    expect(reset).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Use at most 128 characters.");
  });

  for (const locale of ["en", "de"] as const) {
    it(`INVALID_TOKEN on submit turns the block into "This link no longer works" (${locale})`, async () => {
      const t = (locale === "de" ? authDe : authEn).passwordReset;
      reset.mockResolvedValue({
        data: null,
        error: { status: 400, code: "INVALID_TOKEN", message: LIBRARY },
      });
      await open(locale);
      await submit();
      expect(document.querySelector("form")).toBeNull();
      expect(h1()).toBe(t.invalidTitle);
      expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        t.invalidLink,
      );
      const links = [...document.querySelectorAll("a")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
      ]);
      expect(links).toEqual([
        [t.requestNew, "/forgot-password"],
        [t.backToSignIn, "/login"],
      ]);
      expect(document.activeElement?.getAttribute("href")).toBe(
        "/forgot-password",
      );
      expect(document.body.textContent).not.toContain("LIBRARY-MARKER");
    });
  }

  it("USER_NOT_FOUND on submit is the same unusable link", async () => {
    reset.mockResolvedValue({
      data: null,
      error: { status: 400, code: "USER_NOT_FOUND", message: LIBRARY },
    });
    await open();
    await submit();
    expect(h1()).toBe("This link no longer works");
  });

  for (const locale of ["en", "de"] as const) {
    it(`success shows "Password changed" and Sign in replaces (${locale})`, async () => {
      const t = (locale === "de" ? authDe : authEn).passwordReset;
      reset.mockResolvedValue({ data: { status: true }, error: null });
      await open(locale);
      await submit();
      expect(document.querySelector("form")).toBeNull();
      expect(h1()).toBe(t.doneTitle);
      expect(document.querySelector('[role="status"]')?.textContent).toBe(
        `${t.doneTitle}${t.doneText}`,
      );
      const signIn = document.activeElement as HTMLButtonElement;
      expect(signIn.tagName).toBe("BUTTON");
      expect(signIn.textContent).toBe(t.signIn);
      expect(replace).not.toHaveBeenCalled();
      await act(async () => signIn.click());
      expect(replace).toHaveBeenCalledWith("/login");
      expect(push).not.toHaveBeenCalled();
    });
  }

  for (const locale of ["en", "de"] as const) {
    it(`success while signed in as another account: whom as, and the two ways on; nothing goes on by itself (${locale})`, async () => {
      const t = (locale === "de" ? authDe : authEn).passwordReset;
      reset.mockResolvedValue({ data: { status: true }, error: null });
      // The reset signed out the reset account's sessions; this one stays.
      getSession.mockResolvedValue({
        data: { user: { email: OTHER } },
        error: null,
      });
      await open(locale, OTHER);
      await submit();
      expect(h1()).toBe(t.doneTitle);
      expect(document.querySelector("h1 + p")?.textContent).toBe(
        `${t.doneText}${t.signedInHere.replace("{signedIn}", OTHER)}`,
      );
      // No plain "Sign in": it would lead to the other account's start.
      expect(
        [...document.querySelectorAll("button, a")].map((e) => e.textContent),
      ).toEqual([t.switchAccount, t.stay]);
      expect(replace).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();

      const switchAccount = document.activeElement as HTMLButtonElement;
      expect(switchAccount.textContent).toBe(t.switchAccount);
      signOut.mockResolvedValue("signed-out");
      await act(async () => switchAccount.click());
      expect(signOut).toHaveBeenCalledWith({ stay: true });
      expect(replace).toHaveBeenCalledWith("/login");
    });
  }

  it("Continue with this account is a link to the start that replaces the used link's history entry, as Sign in does", async () => {
    reset.mockResolvedValue({ data: { status: true }, error: null });
    getSession.mockResolvedValue({
      data: { user: { email: OTHER } },
      error: null,
    });
    await open("en", OTHER);
    await submit();
    const stay = [...document.querySelectorAll<HTMLElement>("button, a")].find(
      (element) => element.textContent === authEn.passwordReset.stay,
    )!;
    // A link (open in a new tab, the address on hover), not a button.
    expect(stay.tagName).toBe("A");
    expect(stay.getAttribute("href")).toBe("/");
    expect(stay.dataset.replace).toBe("true");
    expect(push).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("a session that cannot be read after the reset counts as still signed in", async () => {
    reset.mockResolvedValue({ data: { status: true }, error: null });
    getSession.mockRejectedValue(new TypeError("Failed to fetch"));
    await open("en", OTHER);
    await submit();
    expect((document.activeElement as HTMLElement).textContent).toBe(
      authEn.passwordReset.switchAccount,
    );
  });

  it("429 is the Banner and empties the password", async () => {
    reset.mockResolvedValue({
      data: null,
      error: { status: 429, message: LIBRARY },
    });
    await open();
    await submit();
    expect(banner()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(document.activeElement).toBe(banner());
    expect(password().value).toBe("");
    expect(document.querySelector("form")).not.toBeNull();
  });

  it("a failed network is the Banner, not a throw", async () => {
    reset.mockRejectedValue(new TypeError(`Failed to fetch ${LIBRARY}`));
    await open();
    await submit();
    expect(banner()?.textContent).toBe(authEn.authErrors.network);
  });

  it("a password the API refuses after all is the field's error", async () => {
    reset.mockResolvedValue({
      data: null,
      error: { status: 400, code: "PASSWORD_TOO_SHORT", message: LIBRARY },
    });
    await open();
    await submit();
    expect(banner()).toBeNull();
    expect(document.activeElement).toBe(password());
    expect(document.body.textContent).toContain("Use at least 8 characters.");
  });

  it("no typed value, token or library message appears in any error", async () => {
    await open();
    for (const error of [
      { status: 429, message: LIBRARY },
      {
        status: 400,
        code: "PASSWORD_TOO_LONG",
        message: `${LIBRARY} ${SECRET}`,
      },
      { status: 500, code: "INTERNAL", message: `${LIBRARY} ${TOKEN}` },
    ]) {
      reset.mockResolvedValueOnce({ data: null, error });
      await submit();
      const text = document.body.textContent ?? "";
      for (const marker of ["typed-secret", "token-marker", "LIBRARY-MARKER"])
        expect(text).not.toContain(marker);
    }
  });
});
