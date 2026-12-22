// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

import {
  RESEND_COOLDOWN_SECONDS,
  useAddressConfirmation,
  type AddressConfirmation,
  type ChangeOutcome,
} from "./use-address-confirmation";

/*
 * The confirm step's state (spec "Confirm your address"): one request
 * at a time for resend and change (Review Focus 3), the cooldown, what
 * each refusal says, the address of the answer, and reading the account
 * again only when the window gets the focus back.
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

const t = authEn.confirmAddress;
const EMAIL = "robin@example.org";

function me(email: string) {
  return {
    user: {
      id: "00000000-0000-4000-8000-0000000000a1",
      email,
      displayName: "Robin",
      locale: null,
      emailConfirmed: false,
    },
    memberships: [],
  };
}

let step: AddressConfirmation;
function Probe({ email }: { email: string }) {
  step = useAddressConfirmation({ email });
  return null;
}

let unmount: (() => Promise<void>) | null = null;
async function mount(locale: "en" | "de" = "en") {
  ({ unmount } = await mountI18n(<Probe email={EMAIL} />, locale));
}

/** A promise and its resolve, to hold a request open. */
function held<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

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
  vi.useRealTimers();
});

describe("useAddressConfirmation: resend", () => {
  it("resend sends one request, notifies, and counts down from 60", async () => {
    await mount();
    vi.useFakeTimers();
    await act(async () => step.resend());
    expect(resendConfirmation).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: `Sent again to ${EMAIL}.`,
    });
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(step.cooldown).toBe(60);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(step.cooldown).toBe(59);
    // Pressed while it waits: nothing is sent.
    await act(async () => step.resend());
    expect(resendConfirmation).toHaveBeenCalledOnce();
    await act(async () => vi.advanceTimersByTime(59_000));
    expect(step.cooldown).toBe(0);
    await act(async () => step.resend());
    expect(resendConfirmation).toHaveBeenCalledTimes(2);
  });

  it("a double click sends one request", async () => {
    const answer = held();
    resendConfirmation.mockReturnValue(answer.promise);
    await mount();
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = step.resend();
      second = step.resend();
    });
    expect(step.resending).toBe(true);
    await act(async () => {
      answer.resolve();
      await Promise.all([first, second]);
    });
    expect(resendConfirmation).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledOnce();
  });

  it("429 sets the too-many text and starts no cooldown", async () => {
    resendConfirmation.mockRejectedValue(new ApiError(429, "email_send_limit"));
    await mount();
    await act(async () => step.resend());
    expect(step.error).toBe(t.tooMany);
    expect(step.cooldown).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });

  it("502 says the mail could not be sent", async () => {
    resendConfirmation.mockRejectedValue(
      new ApiError(502, "email_delivery_failed"),
    );
    await mount();
    await act(async () => step.resend());
    expect(step.error).toBe(t.sendFailed);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("useAddressConfirmation: change", () => {
  async function change(typed: string) {
    let outcome!: ChangeOutcome;
    await act(async () => {
      outcome = await step.change(typed);
    });
    return outcome;
  }

  it("change shows the address of the answer, not the typed one", async () => {
    // The server holds the address trimmed and in lower case.
    changeUnconfirmedEmail.mockResolvedValue(me("new@example.org"));
    await mount();
    expect(await change("  New@Example.org ")).toBe("changed");
    expect(changeUnconfirmedEmail).toHaveBeenCalledWith("New@Example.org");
    expect(step.email).toBe("new@example.org");
    // A mail went to it: the same wait as after a resend.
    expect(step.cooldown).toBe(RESEND_COOLDOWN_SECONDS);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("two change calls at once send one", async () => {
    const answer = held<ReturnType<typeof me>>();
    changeUnconfirmedEmail.mockReturnValue(answer.promise);
    await mount();
    let results: ChangeOutcome[] = [];
    await act(async () => {
      const both = Promise.all([
        step.change("a@example.org"),
        step.change("b@example.org"),
      ]);
      answer.resolve(me("a@example.org"));
      results = await both;
    });
    expect(changeUnconfirmedEmail).toHaveBeenCalledOnce();
    expect(changeUnconfirmedEmail).toHaveBeenCalledWith("a@example.org");
    expect(results).toEqual(["changed", "busy"]);
  });

  it("email_unusable is the field's one sentence for a taken and for a malformed address", async () => {
    changeUnconfirmedEmail.mockRejectedValue(
      new ApiError(400, "email_unusable"),
    );
    await mount();
    for (const typed of ["taken@example.org", "not an address"]) {
      expect(await change(typed)).toEqual({
        field: "email",
        message: t.unusable,
      });
      expect(step.email).toBe(EMAIL);
      expect(step.error).toBeNull();
    }
    // Longer than an address can be: the same sentence, nothing sent.
    changeUnconfirmedEmail.mockClear();
    expect(await change(`${"a".repeat(250)}@example.org`)).toEqual({
      field: "email",
      message: t.unusable,
    });
    expect(changeUnconfirmedEmail).not.toHaveBeenCalled();
  });

  it("an empty address is the field's error and sends nothing", async () => {
    await mount();
    expect(await change("   ")).toEqual({
      field: "email",
      message: authEn.authErrors.emailMissing,
    });
    expect(changeUnconfirmedEmail).not.toHaveBeenCalled();
  });

  it("email_change_limit is the field's error; email_send_limit and 502 the form's", async () => {
    await mount();
    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(429, "email_change_limit"),
    );
    expect(await change("a@example.org")).toEqual({
      field: "email",
      message: t.changeLimit,
    });
    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(429, "email_send_limit"),
    );
    expect(await change("a@example.org")).toEqual({ message: t.tooMany });
    changeUnconfirmedEmail.mockRejectedValueOnce(
      new ApiError(502, "email_delivery_failed"),
    );
    expect(await change("a@example.org")).toEqual({ message: t.sendFailed });
    // Changed but not mailed: the page is read again for the address.
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("confirmed meanwhile: the page is read again", async () => {
    changeUnconfirmedEmail.mockRejectedValue(
      new ApiError(403, "email_already_confirmed"),
    );
    await mount();
    expect(await change("a@example.org")).toBe("leaving");
    expect(refresh).toHaveBeenCalledOnce();
    expect(step.error).toBeNull();
  });
});

describe("useAddressConfirmation: reading the account again", () => {
  it("the window's focus refreshes; no timer does", async () => {
    await mount();
    vi.useFakeTimers();
    await act(async () => vi.advanceTimersByTime(10 * 60 * 1000));
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(refresh).toHaveBeenCalledOnce();
    await act(async () =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("check refreshes and, back with the step, says not yet", async () => {
    await mount();
    expect(step.notYet).toBe(false);
    await act(async () => step.check());
    expect(refresh).toHaveBeenCalledOnce();
    expect(step.checking).toBe(false);
    expect(step.notYet).toBe(true);
  });
});

describe("useAddressConfirmation in German", () => {
  it("words the notice and the refusals in German", async () => {
    await mount("de");
    resendConfirmation.mockRejectedValueOnce(
      new ApiError(429, "email_send_limit"),
    );
    await act(async () => step.resend());
    expect(step.error).toBe(authDe.confirmAddress.tooMany);
    await act(async () => step.resend());
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: `Noch einmal an ${EMAIL} gesendet.`,
    });
  });
});
