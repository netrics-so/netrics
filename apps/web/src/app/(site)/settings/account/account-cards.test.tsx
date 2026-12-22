// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MeResponse, SetupStatusResponse } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { dirtyChecks } from "@/lib/leave-check";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { accountDe } from "@/messages/account/de";
import { accountEn } from "@/messages/account/en";
import { authEn } from "@/messages/auth/en";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { choose, click, settle, typeInto } from "@/test/interact";
import { byLabel, byRole } from "@/test/roles";

import { CardBannerScope } from "./card-banner";
import { LanguageCard } from "./language-card";
import { PasswordCard } from "./password-card";
import { SessionCard } from "./session-card";

/*
 * The Account page (spec "Account"): the server page's Profile card and
 * states, and the Language, Password and Session cards in a DOM.
 */

const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "accept-language": "en-US" }),
}));

const setMyLocale = vi.fn();
const setupStatus = vi.fn<() => Promise<SetupStatusResponse>>();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  setMyLocale: (...args: unknown[]) => setMyLocale(...args) as unknown,
  getSetupStatus: () => setupStatus(),
}));

const changePassword = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/auth", () => ({
  changePassword: (...args: unknown[]) => changePassword(...args) as unknown,
  signOut: (...args: unknown[]) => signOut(...args) as unknown,
}));

const session = vi.fn();
vi.mock("@/lib/current-user", () => ({
  getCurrentSession: () => session() as unknown,
  getCurrentMe: async () => ((await session()) as { me: MeResponse | null }).me,
}));

const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const { default: AccountPage } = await import("./page");
const { default: AccountLayout } = await import("./layout");

const CURRENT = "current-secret-marker-5e1f";
const NEXT = "next-secret-marker-77ab";
const LIBRARY = "LIBRARY-MARKER-0d3c: Invalid password";

function me(over: Partial<MeResponse["user"]> = {}): MeResponse {
  return {
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      email: "robin.account@example.org",
      displayName: "Robin Schmidt",
      locale: "en",
      emailConfirmed: true,
      ...over,
    },
    memberships: [
      {
        workspaceId: "00000000-0000-4000-8000-0000000000aa",
        workspaceName: "Acme",
        role: "owner",
      },
    ],
  } as MeResponse;
}

const status = (
  emailConfirmation: "required" | "off",
): SetupStatusResponse => ({
  setupRequired: false,
  signup: "open",
  emailConfirmation,
  terms: null,
});

let unmount: (() => Promise<void>) | null = null;
// Braces: a function returned from beforeEach is run after the test.
beforeEach(() => {
  for (const mock of [
    refresh,
    push,
    setMyLocale,
    setupStatus,
    changePassword,
    signOut,
    session,
    notify,
  ])
    mock.mockReset();
  setupStatus.mockResolvedValue(status("off"));
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function page(
  account: MeResponse | null,
  state = "signed-in",
  locale: Locale = "en",
) {
  session.mockResolvedValue({ state, me: account });
  return renderI18n(await AccountPage(), locale);
}

/** The Profile card's markup: from its heading to the next card's. */
function profileOf(html: string): string {
  const start = html.indexOf(accountEn.account.profile);
  const end = html.indexOf(accountEn.account.language.title, start);
  return html.slice(start, end);
}

describe("the Account page", () => {
  it("the segment's layout sends a signed-out visitor to /login without next, above the loading boundary", async () => {
    session.mockResolvedValue({ state: "signed-out", me: null });
    await expect(AccountLayout({ children: "page" })).rejects.toThrow(
      "redirect /login",
    );
  });

  it("the layout lets an unknown session through: the page shows its error state", async () => {
    session.mockResolvedValue({ state: "unknown", me: null });
    expect(await AccountLayout({ children: "page" })).toBe("page");
    session.mockResolvedValue({ state: "signed-in", me: me() });
    expect(await AccountLayout({ children: "page" })).toBe("page");
  });

  it("the profile card has no control", async () => {
    const html = await page(me());
    const profile = profileOf(html);
    expect(profile).toContain("Robin Schmidt");
    expect(profile).toContain("robin.");
    expect(profile).not.toMatch(/<(input|button|select|textarea)\b/);
    expect(profile).not.toContain("<a ");
  });

  it('"Not confirmed" and its link show only for emailConfirmed false with confirmation required', async () => {
    const t = accountEn.account;
    setupStatus.mockResolvedValue(status("required"));
    const unconfirmed = profileOf(await page(me({ emailConfirmed: false })));
    expect(unconfirmed).toContain(t.notConfirmed);
    expect(unconfirmed).toMatch(/<a [^>]*href="\/"[^>]*>Confirm<\/a>/);

    // Confirmed, on the same installation: neither.
    const confirmed = profileOf(await page(me({ emailConfirmed: true })));
    expect(confirmed).not.toContain(t.notConfirmed);
    expect(confirmed).not.toContain("<a ");

    // Unconfirmed where confirmation is off: neither.
    setupStatus.mockResolvedValue(status("off"));
    const off = profileOf(await page(me({ emailConfirmed: false })));
    expect(off).not.toContain(t.notConfirmed);

    // A status that cannot be read shows no chip, and no error.
    setupStatus.mockRejectedValue(new TypeError("fetch failed"));
    const unread = profileOf(await page(me({ emailConfirmed: false })));
    expect(unread).not.toContain(t.notConfirmed);
  });

  it("the address is a Verbatim wherever it stands, and the cards are in German for a German account", async () => {
    const html = await page(me({ locale: "de" }), "signed-in", "de");
    expect(html.match(/data-slot="verbatim"/g)?.length).toBe(2);
    expect(html).toContain(`<h1`);
    expect(html).toContain(accountDe.account.profile);
    expect(html).toContain(accountDe.account.changePassword);
    // The workspaces as a table with the row's link to the Overview.
    expect(html).toContain(
      'href="/workspaces/00000000-0000-4000-8000-0000000000aa"',
    );
    expect(html).toContain("Acme");
  });

  it("signed out goes to sign-in without next; an API that cannot be asked is the error state", async () => {
    await expect(page(null, "signed-out")).rejects.toThrow("redirect /login");
    const html = await page(null, "unknown");
    expect(html).toContain(accountEn.account.loadFailedTitle);
    expect(html).not.toContain("<form");
  });
});

async function open(ui: React.ReactNode, locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <CardBannerScope>{ui}</CardBannerScope>,
    locale,
  ));
}

describe("LanguageCard", () => {
  it("the language select saves on change and notifies", async () => {
    setMyLocale.mockResolvedValue(me({ locale: "de" }));
    await open(<LanguageCard current={null} automatic="en" />);
    const select = byLabel(accountEn.account.language.label);
    expect(select.textContent).toContain("Automatic (English)");
    await choose(select, "Deutsch");
    await settle();
    expect(setMyLocale).toHaveBeenCalledWith("de");
    expect(refresh).toHaveBeenCalledTimes(1);
    // In the new language.
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: accountDe.account.language.saved,
    });

    // Back to Automatic: null, said in the language Automatic means.
    await choose(select, "Automatic (English)");
    await settle();
    expect(setMyLocale).toHaveBeenLastCalledWith(null);
    expect(notify).toHaveBeenLastCalledWith({
      kind: "success",
      title: accountEn.account.language.saved,
    });
  });

  for (const [name, error, message] of [
    [
      "401",
      new ApiError(401, "unauthorized"),
      apiErrorsEn.apiErrors.unauthorized,
    ],
    ["403", new ApiError(403, "forbidden"), apiErrorsEn.apiErrors.forbidden],
    ["422", new ApiError(422, "validation_failed"), undefined],
    ["429", new ApiError(429, "rate_limited"), undefined],
    ["the network", new TypeError("fetch failed"), authEn.authErrors.network],
  ] as const)
    it(`a refused save (${name}) puts the choice back and is the field's error`, async () => {
      setMyLocale.mockRejectedValue(error);
      await open(<LanguageCard current="en" automatic="en" />);
      const select = byLabel(accountEn.account.language.label);
      await choose(select, "Deutsch");
      await settle();
      expect(select.textContent).toContain("English");
      expect(select.getAttribute("aria-invalid")).toBe("true");
      expect(notify).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      const shown = document.body.textContent ?? "";
      if (message) expect(shown).toContain(message);
      expect(shown).not.toContain("fetch failed");
    });
});

const current = () =>
  document.querySelector<HTMLInputElement>('input[name="currentPassword"]')!;
const fresh = () =>
  document.querySelector<HTMLInputElement>('input[name="newPassword"]')!;
const cardError = () =>
  document.querySelector<HTMLElement>('[data-testid="password-error"]');

async function submitPassword(currentValue = CURRENT, nextValue = NEXT) {
  await typeInto(current(), currentValue);
  await typeInto(fresh(), nextValue);
  await act(async () =>
    document
      .querySelector<HTMLFormElement>('[data-testid="password-form"]')!
      .requestSubmit(),
  );
  await settle();
}

describe("PasswordCard", () => {
  it("the two password fields carry current-password and new-password", async () => {
    await open(<PasswordCard />);
    expect(current().getAttribute("autocomplete")).toBe("current-password");
    expect(fresh().getAttribute("autocomplete")).toBe("new-password");
    expect(current().type).toBe("password");
    expect(fresh().type).toBe("password");
    const form = document.querySelector('[data-testid="password-form"]')!;
    expect(form.getAttribute("method")).toBe("post");
    // The rule under the new password from the start.
    expect(document.body.textContent).toContain("At least 8 characters.");
  });

  it("a wrong current password is the first field's error and focuses it", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 400, code: "INVALID_PASSWORD", message: LIBRARY },
    });
    await open(<PasswordCard />);
    await submitPassword();
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: CURRENT,
      newPassword: NEXT,
      revokeOtherSessions: true,
    });
    expect(document.activeElement).toBe(current());
    expect(current().getAttribute("aria-invalid")).toBe("true");
    expect(document.body.textContent).toContain(
      authEn.authErrors.wrongPassword,
    );
    expect(cardError()).toBeNull();
  });

  it("a new password the rule refuses is its field's error and sends nothing", async () => {
    await open(<PasswordCard />);
    await submitPassword(CURRENT, "short");
    expect(changePassword).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(fresh());
    expect(document.body.textContent).toContain("Use at least 8 characters.");
    await submitPassword("", NEXT);
    expect(changePassword).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(current());
    expect(document.body.textContent).toContain(
      accountEn.account.currentPasswordMissing,
    );
  });

  it("a card-line failure empties both fields, and the leave guard stops asking", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 429, code: "TOO_MANY_REQUESTS" },
    });
    await open(<PasswordCard />);
    await typeInto(current(), CURRENT);
    expect(dirtyChecks()).toHaveLength(1);
    await submitPassword();
    expect(cardError()).not.toBeNull();
    expect(current().value).toBe("");
    expect(fresh().value).toBe("");
    expect(dirtyChecks()).toHaveLength(0);
  });

  it("a wrong current password empties that field and keeps the new one", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 400, code: "INVALID_PASSWORD" },
    });
    await open(<PasswordCard />);
    await submitPassword();
    expect(current().value).toBe("");
    expect(fresh().value).toBe(NEXT);
    expect(document.activeElement).toBe(current());
    // The new one is still unsaved work.
    expect(dirtyChecks()).toHaveLength(1);
  });

  it("a refused new password keeps both fields", async () => {
    await open(<PasswordCard />);
    await submitPassword(CURRENT, "short");
    expect(current().value).toBe(CURRENT);
    expect(fresh().value).toBe("short");
  });

  it("429 is the card's error line", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 429, code: "TOO_MANY_REQUESTS", message: LIBRARY },
    });
    await open(<PasswordCard />);
    await submitPassword();
    expect(cardError()?.textContent).toBe(authEn.authErrors.tooManyAttempts);
    expect(document.activeElement).toBe(cardError());
    expect(current().getAttribute("aria-invalid")).not.toBe("true");
  });

  for (const [name, answer, message] of [
    [
      "401",
      { data: null, error: { status: 401, code: "UNAUTHORIZED" } },
      authEn.authErrors.sessionExpired,
    ],
    [
      "403",
      { data: null, error: { status: 403, code: "FORBIDDEN" } },
      authEn.authErrors.changePasswordFailed,
    ],
    [
      "422",
      { data: null, error: { status: 422, code: "UNPROCESSABLE" } },
      authEn.authErrors.changePasswordFailed,
    ],
    ["the network", null, authEn.authErrors.network],
  ] as const)
    it(`a refusal (${name}) is the card's error line`, async () => {
      if (answer === null)
        changePassword.mockRejectedValue(new TypeError(LIBRARY));
      else changePassword.mockResolvedValue(answer);
      await open(<PasswordCard />);
      await submitPassword();
      expect(cardError()?.textContent).toBe(message);
      expect(notify).not.toHaveBeenCalled();
    });

  it("success empties both fields", async () => {
    changePassword.mockResolvedValue({
      data: { token: "t", user: {} },
      error: null,
    });
    await open(<PasswordCard />);
    await submitPassword();
    expect(current().value).toBe("");
    expect(fresh().value).toBe("");
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Password changed. Your other sessions were signed out.",
    });
    expect(cardError()).toBeNull();
  });

  it("no typed password appears in any message", async () => {
    await open(<PasswordCard />);
    const answers = [
      {
        status: 400,
        code: "INVALID_PASSWORD",
        message: `${LIBRARY} ${CURRENT}`,
      },
      {
        status: 400,
        code: "PASSWORD_TOO_SHORT",
        message: `${LIBRARY} ${NEXT}`,
      },
      { status: 429, code: "X", message: `${LIBRARY} ${NEXT}` },
      { status: 500, code: "X", message: `${LIBRARY} ${CURRENT}` },
    ];
    for (const error of answers) {
      changePassword.mockResolvedValue({ data: null, error });
      await submitPassword();
      // Typed values sit in the inputs' `value` property, never in markup.
      const html = document.body.innerHTML;
      expect(html).not.toContain(CURRENT);
      expect(html).not.toContain(NEXT);
      expect(html).not.toContain("LIBRARY-MARKER");
      const said = document.body.textContent ?? "";
      expect(said).not.toContain(CURRENT);
      expect(said).not.toContain(NEXT);
    }
    for (const call of notify.mock.calls)
      expect(JSON.stringify(call)).not.toMatch(/secret-marker/);
  });
});

describe("SessionCard", () => {
  it("a failed sign-out renders the card's error line; the second press signs out", async () => {
    signOut.mockRejectedValueOnce(new TypeError("fetch failed"));
    signOut.mockResolvedValueOnce({ data: { success: true }, error: null });
    await open(<SessionCard />);
    const button = byRole("button", accountEn.account.signOut);
    await click(button);
    const line = document.querySelector('[data-testid="sign-out-error"]');
    expect(line?.textContent).toBe(accountEn.account.signOutFailed);
    expect(line?.getAttribute("role")).toBe("alert");
    expect(document.activeElement).toBe(line);
    expect(push).not.toHaveBeenCalled();

    await click(byRole("button", accountEn.account.signOut));
    expect(push).toHaveBeenCalledWith("/login");
    expect(document.querySelector('[data-testid="sign-out-error"]')).toBeNull();
  });

  it("an error answer counts as a failure too, in German", async () => {
    signOut.mockResolvedValue({ data: null, error: { status: 500 } });
    await open(<SessionCard />, "de");
    await click(byRole("button", accountDe.account.signOut));
    expect(
      document.querySelector('[data-testid="sign-out-error"]')?.textContent,
    ).toBe(accountDe.account.signOutFailed);
  });

  it("the page shows one Banner: a new failure in one card hides the other's", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 429, code: "X" },
    });
    signOut.mockRejectedValue(new TypeError("fetch failed"));
    await open(
      <>
        <PasswordCard />
        <SessionCard />
      </>,
    );
    await submitPassword();
    expect(
      document.querySelectorAll('[role="alert"][data-slot="banner"]'),
    ).toHaveLength(1);
    // Nothing typed is left, so signing out does not ask first.
    await typeInto(current(), "");
    await typeInto(fresh(), "");
    await click(byRole("button", accountEn.account.signOut));
    const banners = document.querySelectorAll('[data-slot="banner"]');
    expect(banners).toHaveLength(1);
    expect(banners[0]!.getAttribute("data-testid")).toBe("sign-out-error");
  });
});
