// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

import { SetupForm } from "./setup-form";

/*
 * First setup (spec "First setup"): the token field (a password field,
 * autocomplete off, prefilled from `?token=`), the autocomplete of the
 * other three, the token in the request's header only and no terms
 * header, 403 as the token field's error, and success replacing the
 * history entry. The page's redirects are page.test.tsx's.
 */

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
}));

const email = vi.fn();
vi.mock("@/lib/auth", () => ({
  signUp: { email: (...args: unknown[]) => email(...args) as unknown },
}));

const TOKEN = "token-marker-5e7u9";
const SECRET = "typed-secret-marker-0b3c";
const LIBRARY = "LIBRARY-MARKER-7f2a: Sign-up is disabled";

let unmount: (() => Promise<void>) | null = null;
// Braces: a function returned from beforeEach is run after the test.
beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  refresh.mockReset();
  email.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const banner = () => document.querySelector('[data-testid="entry-banner"]');
/** The text of the lines that describe `element` (description, error). */
const describedBy = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

async function open(token = TOKEN, locale: Locale = "en") {
  ({ unmount } = await mountI18n(<SetupForm initialToken={token} />, locale));
}

function fill() {
  input("name").value = "Dana Beispiel";
  input("email").value = "dana@example.org";
  input("password").value = SECRET;
}

async function send() {
  await act(async () => document.querySelector("form")!.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("SetupForm", () => {
  it("the token field is a password field with autocomplete off and holds ?token=", async () => {
    await open();
    const token = input("token");
    expect(token.type).toBe("password");
    expect(token.getAttribute("autocomplete")).toBe("off");
    expect(token.value).toBe(TOKEN);
    // The hint where to find it is the field's description.
    expect(describedBy(token)).toContain(authEn.setup.tokenHint);
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
    expect(document.querySelector("h1")?.textContent).toBe("Set up netrics");
  });

  it("name, email and password carry name, email and new-password", async () => {
    await open();
    expect(input("name").getAttribute("autocomplete")).toBe("name");
    expect(input("email").getAttribute("autocomplete")).toBe("email");
    expect(input("email").type).toBe("email");
    expect(input("password").getAttribute("autocomplete")).toBe("new-password");
    expect(input("password").type).toBe("password");
    expect(describedBy(input("password"))).toContain("At least 8 characters.");
    // The fields in the spec's order, and no terms box.
    expect(
      [...document.querySelectorAll("input")].map((field) => field.name),
    ).toEqual(["token", "name", "email", "password"]);
    expect(document.querySelector('[role="checkbox"]')).toBeNull();
  });

  it("the request carries x-netrics-setup-token and no terms header", async () => {
    email.mockResolvedValue({ data: {}, error: null });
    await open(`  ${TOKEN} `);
    fill();
    await send();
    expect(email).toHaveBeenCalledTimes(1);
    const [body, options] = email.mock.calls[0] as [
      Record<string, unknown>,
      { headers: Record<string, string> },
    ];
    expect(body).toEqual({
      name: "Dana Beispiel",
      email: "dana@example.org",
      password: SECRET,
    });
    expect(JSON.stringify(body)).not.toContain(TOKEN);
    expect(options.headers).toEqual({ "x-netrics-setup-token": TOKEN });
  });

  for (const locale of ["en", "de"] as const) {
    it(`403 is the token field's error and focuses it (${locale})`, async () => {
      const t = (locale === "de" ? authDe : authEn).setup;
      email.mockResolvedValue({
        data: null,
        error: { status: 403, code: "SIGNUP_DISABLED", message: LIBRARY },
      });
      await open(TOKEN, locale);
      fill();
      await send();
      const token = input("token");
      expect(document.activeElement).toBe(token);
      expect(token.getAttribute("aria-invalid")).toBe("true");
      expect(describedBy(token)).toContain(t.invalidToken);
      expect(banner()).toBeNull();
      // What was typed stays, to correct the token only.
      expect(token.value).toBe(TOKEN);
      expect(input("password").value).toBe(SECRET);
      expect(replace).not.toHaveBeenCalled();
    });
  }

  it("success replaces, never pushes: Back after setup does not return to the token's URL", async () => {
    email.mockResolvedValue({ data: {}, error: null });
    await open();
    fill();
    await send();
    expect(replace).toHaveBeenCalledWith("/");
    expect(push).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("empty fields and a short password are the field's error and send nothing", async () => {
    await open("");
    await send();
    expect(email).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("token"));
    expect(describedBy(input("token"))).toContain("Enter the setup token.");

    input("token").value = TOKEN;
    await send();
    expect(document.activeElement).toBe(input("name"));
    expect(describedBy(input("name"))).toContain("Enter your name.");

    input("name").value = "Dana";
    await send();
    expect(document.activeElement).toBe(input("email"));
    expect(describedBy(input("email"))).toContain("Enter your email address.");

    input("email").value = "dana@example.org";
    input("password").value = "short";
    await send();
    expect(document.activeElement).toBe(input("password"));
    expect(describedBy(input("password"))).toContain(
      "Use at least 8 characters.",
    );
    input("password").value = "x".repeat(129);
    await send();
    expect(describedBy(input("password"))).toContain(
      "Use at most 128 characters.",
    );
    expect(email).not.toHaveBeenCalled();
  });

  it("429 is the Banner, empties the password and keeps the token", async () => {
    email.mockResolvedValue({
      data: null,
      error: { status: 429, message: LIBRARY },
    });
    await open();
    fill();
    await send();
    expect(banner()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(document.activeElement).toBe(banner());
    expect(input("password").value).toBe("");
    expect(input("token").value).toBe(TOKEN);
  });

  it("a failed network is the Banner, not a throw", async () => {
    email.mockRejectedValue(new TypeError(`Failed to fetch ${TOKEN}`));
    await open();
    fill();
    await send();
    expect(banner()?.textContent).toBe(authEn.authErrors.network);
  });

  it("the token is in no error text, no notice and no storage", async () => {
    await open();
    for (const outcome of [
      { status: 403, code: "SIGNUP_DISABLED", message: `${LIBRARY} ${TOKEN}` },
      { status: 429, message: `${LIBRARY} ${TOKEN}` },
      { status: 500, code: "INTERNAL", message: `${LIBRARY} ${TOKEN}` },
      {
        status: 400,
        code: "PASSWORD_TOO_LONG",
        message: `${LIBRARY} ${SECRET}`,
      },
    ]) {
      email.mockResolvedValueOnce({ data: null, error: outcome });
      fill();
      await send();
      const text = document.body.textContent ?? "";
      for (const marker of ["token-marker", "typed-secret", "LIBRARY-MARKER"])
        expect(text).not.toContain(marker);
    }
    email.mockRejectedValueOnce(new Error(`boom ${TOKEN}`));
    fill();
    await send();
    expect(document.body.textContent).not.toContain("token-marker");
    // Only the token field's own value holds it (the prefill): no other
    // attribute of the page, no data- attribute.
    for (const element of document.querySelectorAll("*")) {
      for (const attribute of element.attributes) {
        if (element === input("token") && attribute.name === "value") continue;
        expect(attribute.value, attribute.name).not.toContain("token-marker");
      }
    }
    expect(input("token").value).toBe(TOKEN);
    for (const store of [localStorage, sessionStorage]) {
      expect(store.length).toBe(0);
    }
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("words the form in German", async () => {
    await open("", "de");
    const text = document.body.textContent ?? "";
    for (const words of [
      "netrics einrichten",
      "Einrichtungs-Token",
      "Inhaber-Konto erstellen",
      "Passwort",
      "E-Mail",
    ])
      expect(text).toContain(words);
    expect(
      document
        .querySelector(
          'input[name="token"] ~ button, [aria-label="Token anzeigen"]',
        )
        ?.getAttribute("aria-label"),
    ).toBe("Token anzeigen");
  });
});
