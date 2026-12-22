// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { authEn } from "@/messages/auth/en";
import { authDe } from "@/messages/auth/de";
import { mountI18n } from "@/lib/i18n/test-render";
import { safeNextPath } from "@/lib/next-path";

import { LoginForm } from "./login-form";

/*
 * Sign in (spec "Sign in", Review Focus 5): one message for a wrong
 * address and a wrong password, the 429 wording, nothing typed and no
 * library message in an error, `next` only through safeNextPath and
 * carried to nothing else, and the history entry replaced on success.
 */

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
}));

const email = vi.fn();
vi.mock("@/lib/auth", () => ({
  signIn: { email: (...args: unknown[]) => email(...args) as unknown },
}));

/* Obviously fake values; the markers must never reach an error. */
const ADDRESS = "typed-marker-3c1e@example.org";
const SECRET = "typed-secret-marker-9b2d";
const LIBRARY = "LIBRARY-MARKER-5e7a: Invalid email or password";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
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
const banner = () => document.querySelector('[data-testid="entry-banner"]');

async function open(
  options: { next?: string; signupOpen?: boolean; locale?: Locale } = {},
) {
  ({ unmount } = await mountI18n(
    <LoginForm
      next={options.next ?? "/"}
      signupOpen={options.signupOpen ?? true}
    />,
    options.locale ?? "en",
  ));
}

async function submit(address = ADDRESS, secret = SECRET) {
  input("email").value = address;
  input("password").value = secret;
  await act(async () => document.querySelector("form")!.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("LoginForm", () => {
  it("the email field has autocomplete email, the password current-password", async () => {
    await open();
    expect(input("email").getAttribute("autocomplete")).toBe("email");
    expect(input("email").type).toBe("email");
    expect(input("password").getAttribute("autocomplete")).toBe(
      "current-password",
    );
    expect(input("password").type).toBe("password");
  });

  it("posts, never gets: a submit before hydration puts nothing in the URL", async () => {
    await open();
    expect(document.querySelector("form")!.getAttribute("method")).toBe("post");
  });

  for (const locale of ["en", "de"] as const) {
    it(`a wrong password and an unknown address give the same Banner text (${locale})`, async () => {
      await open({ locale });
      email.mockResolvedValueOnce({
        error: {
          status: 401,
          code: "INVALID_EMAIL_OR_PASSWORD",
          message: LIBRARY,
        },
      });
      await submit("known@example.org", "wrong-password");
      const wrongPassword = banner()?.textContent;
      email.mockResolvedValueOnce({
        error: {
          status: 401,
          code: "INVALID_EMAIL_OR_PASSWORD",
          message: LIBRARY,
        },
      });
      await submit("unknown@example.org", "any-password");
      const unknownAddress = banner()?.textContent;
      const catalog = locale === "de" ? authDe : authEn;
      expect(wrongPassword).toBe(catalog.authErrors.invalidCredentials);
      expect(unknownAddress).toBe(wrongPassword);
      expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
    });
  }

  it("429 gives the too-many-attempts text", async () => {
    await open();
    email.mockResolvedValue({ error: { status: 429, message: LIBRARY } });
    await submit();
    expect(banner()?.textContent).toBe(
      "Too many attempts. Wait a few minutes and try again.",
    );
  });

  it("a failed network is the Banner, not a throw", async () => {
    await open();
    email.mockRejectedValue(new TypeError(`Failed to fetch ${LIBRARY}`));
    await submit();
    expect(banner()?.textContent).toBe(authEn.authErrors.network);
    expect(document.activeElement).toBe(banner());
  });

  it("the password is emptied and the email kept after a failure", async () => {
    await open();
    email.mockResolvedValue({
      error: { status: 401, code: "INVALID_EMAIL_OR_PASSWORD" },
    });
    await submit();
    expect(input("email").value).toBe(ADDRESS);
    expect(input("password").value).toBe("");
    expect(document.activeElement).toBe(banner());
    expect(replace).not.toHaveBeenCalled();
  });

  it("no typed value and no library message appears in any error", async () => {
    await open();
    for (const error of [
      { status: 401, code: "INVALID_EMAIL_OR_PASSWORD", message: LIBRARY },
      { status: 400, code: "INVALID_EMAIL", message: `${LIBRARY} ${ADDRESS}` },
      { status: 429, message: LIBRARY },
      { status: 500, code: "INTERNAL", message: `${LIBRARY} ${SECRET}` },
    ]) {
      email.mockResolvedValueOnce({ error });
      await submit();
      // Everything shown, the inputs' own values aside.
      const text = document.body.textContent ?? "";
      for (const marker of ["typed-marker", "typed-secret", "LIBRARY-MARKER"])
        expect(text).not.toContain(marker);
    }
    email.mockRejectedValueOnce(new Error(`${LIBRARY} ${SECRET}`));
    await submit();
    expect(document.body.textContent).not.toContain("LIBRARY-MARKER");
    expect(document.body.textContent).not.toContain("typed-secret");
  });

  it("empty fields say what is missing on the field and send nothing", async () => {
    await open();
    await submit("", "");
    expect(email).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("email"));
    expect(input("email").getAttribute("aria-invalid")).toBe("true");
    await submit(ADDRESS, "");
    expect(email).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("password"));
  });

  it("success replaces with safeNextPath(next)", async () => {
    email.mockResolvedValue({ error: null });
    await open({ next: "/workspaces/w1/team" });
    await submit();
    expect(replace).toHaveBeenCalledWith("/workspaces/w1/team");
    expect(push).not.toHaveBeenCalled();
  });

  // The page hands the form `safeNextPath(next) ?? "/"`: these are what a
  // hostile or odd `?next=` becomes.
  for (const [label, raw] of [
    ["//host", "//example.org"],
    ["/\\host", "/\\example.org"],
    ["https://example.org", "https://example.org"],
    ["an array", ["/a", "/b"]],
    ["nothing", undefined],
  ] as const) {
    it(`success falls back to / for ${label}`, async () => {
      email.mockResolvedValue({ error: null });
      await open({ next: safeNextPath(raw) ?? "/" });
      await submit();
      expect(replace).toHaveBeenCalledWith("/");
    });
  }

  it("a pairing link's next is followed in place of the sign-in entry", async () => {
    email.mockResolvedValue({ error: null });
    await open({ next: "/devices/approve?code=ACDE-FGHJ" });
    await submit();
    expect(replace).toHaveBeenCalledWith("/devices/approve?code=ACDE-FGHJ");
    expect(push).not.toHaveBeenCalled();
  });

  it("the links to sign-up and reset carry no next", async () => {
    await open({ next: "/workspaces/w1/team" });
    const hrefs = [...document.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual(
      expect.arrayContaining(["/forgot-password", "/signup"]),
    );
    for (const href of hrefs) expect(href).not.toContain("next");
  });

  it("closed sign-up: no link to create an account", async () => {
    await open({ signupOpen: false });
    expect(document.querySelector('a[href="/signup"]')).toBeNull();
  });

  it('"Forgot password?" comes after the password in the tab order', async () => {
    await open();
    const order = [
      ...document.querySelectorAll<HTMLElement>(
        "input:not([type=hidden]), a, button",
      ),
    ].filter((element) => element.tabIndex >= 0);
    const password = order.indexOf(input("password"));
    const forgot = order.findIndex(
      (element) => element.getAttribute("href") === "/forgot-password",
    );
    const submitButton = order.findIndex(
      (element) => element.getAttribute("type") === "submit",
    );
    expect(password).toBeGreaterThan(order.indexOf(input("email")));
    expect(forgot).toBeGreaterThan(password);
    expect(submitButton).toBeGreaterThan(forgot);
  });
});
