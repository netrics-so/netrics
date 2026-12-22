// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Terms } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { authEn } from "@/messages/auth/en";

import { SignupForm } from "./signup-form";

/*
 * Create account (spec "Create account", "Terms acceptance"): the three
 * autocomplete values, the field each refusal belongs to, the terms box
 * and its header, and success to `/`. Closed sign-up is the page's
 * (page.test.tsx): it renders no form.
 */

const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
}));

const email = vi.fn();
vi.mock("@/lib/auth", () => ({
  signUp: { email: (...args: unknown[]) => email(...args) as unknown },
}));

/* Invented addresses (the hosted service's are never written here). */
const TERMS: Terms = {
  termsUrl: "https://example.org/terms",
  privacyUrl: "https://example.org/privacy",
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  replace.mockReset();
  refresh.mockReset();
  email.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const box = () => document.querySelector<HTMLElement>('[role="checkbox"]');
const banner = () => document.querySelector('[data-testid="entry-banner"]');
/** The text of the error line that describes `element`. */
const errorOf = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

async function open(terms: Terms | null = null) {
  ({ unmount } = await mountI18n(<SignupForm terms={terms} />));
}

async function fill() {
  input("name").value = "Dana Beispiel";
  input("email").value = "dana@example.org";
  input("password").value = "long-enough-0000";
}

async function send() {
  await act(async () => document.querySelector("form")!.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("SignupForm", () => {
  it("name, email and new-password autocomplete; the rule shown from the start", async () => {
    await open();
    expect(input("name").getAttribute("autocomplete")).toBe("name");
    expect(input("email").getAttribute("autocomplete")).toBe("email");
    expect(input("password").getAttribute("autocomplete")).toBe("new-password");
    expect(errorOf(input("password"))).toContain("At least 8 characters.");
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
  });

  it("an address that has an account is the Email field's error", async () => {
    await open();
    await fill();
    email.mockResolvedValue({
      error: { status: 422, code: "USER_ALREADY_EXISTS", message: "LIBRARY" },
    });
    await send();
    expect(errorOf(input("email"))).toContain(authEn.authErrors.userExists);
    expect(input("email").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input("email"));
    expect(banner()).toBeNull();
    expect(document.body.textContent).not.toContain("LIBRARY");
  });

  it("a short password is the Password field's error, without a request", async () => {
    await open();
    await fill();
    input("password").value = "short";
    await send();
    expect(email).not.toHaveBeenCalled();
    expect(errorOf(input("password"))).toContain("Use at least 8 characters.");
    expect(document.activeElement).toBe(input("password"));
  });

  it("the server's short password is the Password field's error too", async () => {
    await open();
    await fill();
    email.mockResolvedValue({
      error: { status: 400, code: "PASSWORD_TOO_SHORT" },
    });
    await send();
    expect(errorOf(input("password"))).toContain("Use at least 8 characters.");
  });

  it("429 and the network are the Banner, which empties the password", async () => {
    await open();
    await fill();
    email.mockResolvedValueOnce({ error: { status: 429 } });
    await send();
    expect(banner()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(input("password").value).toBe("");
    await fill();
    email.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await send();
    expect(banner()?.textContent).toBe(authEn.authErrors.network);
  });

  it("without terms no box and no header", async () => {
    await open(null);
    expect(box()).toBeNull();
    await fill();
    email.mockResolvedValue({ error: null });
    await send();
    expect(email).toHaveBeenCalledWith(
      {
        name: "Dana Beispiel",
        email: "dana@example.org",
        password: "long-enough-0000",
      },
      { headers: {} },
    );
  });

  it("with terms: unticked sends no request and focuses the box; ticked sends x-netrics-terms-accepted with the two addresses in order", async () => {
    await open(TERMS);
    expect(box()!.getAttribute("aria-checked")).toBe("false");
    await fill();
    await send();
    expect(email).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box());
    expect(box()!.getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(box()!)).toContain("Tick the box to create your account.");

    await act(async () => box()!.click());
    email.mockResolvedValue({ error: null });
    await send();
    expect(email).toHaveBeenCalledTimes(1);
    expect(email.mock.calls[0]![1]).toEqual({
      headers: {
        "x-netrics-terms-accepted":
          "https://example.org/terms https://example.org/privacy",
      },
    });
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("TERMS_NOT_ACCEPTED sets the box's error and refreshes", async () => {
    await open(TERMS);
    await fill();
    await act(async () => box()!.click());
    email.mockResolvedValue({
      error: { status: 400, code: "TERMS_NOT_ACCEPTED" },
    });
    await send();
    expect(refresh).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(errorOf(box()!)).toContain(authEn.authErrors.termsNotAccepted);
    expect(document.activeElement).toBe(box());
    expect(banner()).toBeNull();
  });

  it("success replaces this entry with /", async () => {
    await open();
    await fill();
    email.mockResolvedValue({ error: null });
    await send();
    expect(replace).toHaveBeenCalledWith("/");
  });
});
