// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

import { ConfirmLanding } from "./confirm-landing";

/*
 * The mailed link's page (spec "Confirm your address", Review Focus 1):
 * opening it confirms nothing and names nobody; the press posts the
 * token; each answer is one state with a way on; the token leaves the
 * address bar once the press is answered and is never in the document.
 */

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
}));

const signOut = vi.fn();
vi.mock("@/lib/use-sign-out", () => ({
  useSignOut: () => ({ pending: false, failed: false, signOut }),
}));

const confirmEmail = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  confirmEmail: (...args: unknown[]) => confirmEmail(...args) as unknown,
}));

const { ApiError } = await import("@/lib/api");

const t = authEn.confirmAddress;
const TOKEN = "token-marker-5e1f";
const CONFIRMED = "alex@example.org";
const SIGNED_IN = "bo@example.org";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  refresh.mockReset();
  signOut.mockReset();
  confirmEmail.mockReset();
  window.history.replaceState(null, "", `/confirm-email?token=${TOKEN}`);
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function open(
  options: {
    token?: string | null;
    signedIn?: string | null;
    locale?: Locale;
  } = {},
) {
  ({ unmount } = await mountI18n(
    <ConfirmLanding
      token={options.token === undefined ? TOKEN : options.token}
      signedIn={options.signedIn ?? null}
    />,
    options.locale ?? "en",
  ));
}

async function press() {
  await act(async () => document.querySelector("form")!.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

const text = () => document.body.textContent ?? "";
const html = () => document.body.innerHTML;
const h1 = () => document.querySelector("h1")?.textContent;
const links = () =>
  [...document.querySelectorAll("a")].map((a) => ({
    name: a.textContent,
    href: a.getAttribute("href"),
  }));

describe("ConfirmLanding", () => {
  it("before the press no address is in the document", async () => {
    await open({ signedIn: SIGNED_IN });
    expect(h1()).toBe(t.title);
    expect(text()).toContain(t.landingText);
    expect(text()).not.toContain("@");
    expect(html()).not.toContain(TOKEN);
    expect(confirmEmail).not.toHaveBeenCalled();
    const form = document.querySelector("form")!;
    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBeNull();
  });

  it("the press posts the token once, however often it is pressed", async () => {
    let answer!: (value: unknown) => void;
    confirmEmail.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open();
    await act(async () => {
      document.querySelector("form")!.requestSubmit();
      document.querySelector("form")!.requestSubmit();
    });
    await act(async () => {
      answer({ confirmedEmail: CONFIRMED, session: "none" });
    });
    expect(confirmEmail).toHaveBeenCalledOnce();
    expect(confirmEmail).toHaveBeenCalledWith(TOKEN);
  });

  it("same replaces to /", async () => {
    confirmEmail.mockResolvedValue({
      confirmedEmail: CONFIRMED,
      session: "same",
    });
    await open({ signedIn: CONFIRMED });
    await press();
    expect(replace).toHaveBeenCalledWith("/");
    expect(push).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it('none shows "Sign in to go on" and the confirmed address', async () => {
    confirmEmail.mockResolvedValue({
      confirmedEmail: CONFIRMED,
      session: "none",
    });
    await open();
    await press();
    expect(h1()).toBe(t.doneTitle);
    expect(text()).toContain(`${CONFIRMED} is confirmed. Sign in to go on.`);
    expect(links()).toEqual([{ name: t.signIn, href: "/login" }]);
    expect(document.activeElement?.textContent).toBe(t.signIn);
    expect(replace).not.toHaveBeenCalled();
    // The used token left the address bar and the document.
    expect(window.location.pathname).toBe("/confirm-email");
    expect(window.location.search).toBe("");
    expect(html()).not.toContain(TOKEN);
  });

  it("other shows both addresses, two actions, and never navigates", async () => {
    confirmEmail.mockResolvedValue({
      confirmedEmail: CONFIRMED,
      session: "other",
    });
    await open({ signedIn: SIGNED_IN });
    await press();
    expect(h1()).toBe(t.doneTitle);
    expect(text()).toContain(
      `${CONFIRMED} is now confirmed. This browser is signed in as ${SIGNED_IN}.`,
    );
    expect(links()).toEqual([{ name: `Continue as ${SIGNED_IN}`, href: "/" }]);
    const switchAccount = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === `Sign out and sign in as ${CONFIRMED}`,
    );
    expect(switchAccount).toBeDefined();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => switchAccount!.click());
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("400 and a missing token show the same page and no address", async () => {
    confirmEmail.mockRejectedValue(
      new ApiError(400, "confirmation_link_invalid"),
    );
    await open();
    await press();
    const afterPress = { h1: h1(), text: text(), links: links() };
    expect(afterPress.h1).toBe(t.invalidTitle);
    expect(afterPress.text).toContain(t.invalidText);
    expect(afterPress.text).not.toContain("@");
    expect(afterPress.links).toEqual([{ name: t.signIn, href: "/login" }]);
    expect(window.location.search).toBe("");
    await unmount?.();
    unmount = null;
    document.body.innerHTML = "";

    await open({ token: null });
    expect({ h1: h1(), text: text(), links: links() }).toEqual(afterPress);
    expect(confirmEmail).toHaveBeenCalledOnce();
  });

  it('signed in, the invalid page offers "Send a new link"', async () => {
    await open({ token: null, signedIn: SIGNED_IN });
    expect(h1()).toBe(t.invalidTitle);
    expect(links()).toEqual([{ name: t.sendNew, href: "/" }]);
    expect(text()).not.toContain("@");
  });

  it("a failure without an answer keeps the button and says so", async () => {
    confirmEmail.mockRejectedValue(new TypeError("Failed to fetch"));
    await open();
    await press();
    expect(h1()).toBe(t.title);
    expect(
      document.querySelector('[data-testid="entry-banner"]')?.textContent,
    ).toBe(authEn.authErrors.network);
    // The link may still work: it stays in the address bar.
    expect(window.location.search).toBe(`?token=${TOKEN}`);
    expect(html()).not.toContain(TOKEN);
  });

  it("in German", async () => {
    confirmEmail.mockResolvedValue({
      confirmedEmail: CONFIRMED,
      session: "other",
    });
    await open({ signedIn: SIGNED_IN, locale: "de" });
    expect(h1()).toBe(authDe.confirmAddress.title);
    expect(text()).toContain(authDe.confirmAddress.landingText);
    await press();
    expect(h1()).toBe(authDe.confirmAddress.doneTitle);
    expect(text()).toContain(
      `${CONFIRMED} ist jetzt bestätigt. Dieser Browser ist als ${SIGNED_IN} angemeldet.`,
    );
    expect(links()).toEqual([
      { name: `Als ${SIGNED_IN} weitermachen`, href: "/" },
    ]);
  });
});
