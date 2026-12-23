// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Terms } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";

import { AccountBlock, type AccountSender } from "./account-block";

/*
 * The account form both entry pages use (sign up, the invitation): it
 * sends only through the `send` it is given, with the terms header it
 * showed; a given address is read-only, first, and is what is sent; the
 * caller's `onCreated` runs once the account exists. The pages' own tests
 * (signup-form.test.tsx, invitation-actions.test.tsx) hold the rest.
 */

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const TERMS: Terms = {
  termsUrl: "https://example.org/terms",
  privacyUrl: "https://example.org/privacy",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

async function open(
  send: AccountSender,
  onCreated: () => Promise<null | "done">,
  email: { value: string; description: string } | null,
  terms: Terms | null = null,
) {
  ({ unmount } = await mountI18n(
    <AccountBlock
      title="Title"
      description="Sentence"
      links={null}
      email={email}
      terms={terms}
      send={send}
      onCreated={onCreated}
      submitLabel="Go"
      pendingLabel="Going…"
      testId="account"
    />,
  ));
}

async function send() {
  await act(async () => document.querySelector("form")!.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("AccountBlock", () => {
  it("a given address is read-only, comes first, and is what is sent, with the terms header", async () => {
    const sender = vi.fn<AccountSender>(async () => ({ error: null }));
    const created = vi.fn(async () => "done" as const);
    await open(
      sender,
      created,
      { value: "dana@example.org", description: "For this address." },
      TERMS,
    );
    const names = [...document.querySelectorAll("input[name]")].map((i) =>
      i.getAttribute("name"),
    );
    expect(names.slice(0, 3)).toEqual(["email", "name", "password"]);
    expect(input("email").readOnly).toBe(true);
    input("email").value = "other@example.org";
    input("name").value = "Dana";
    input("password").value = "long-enough-0000";
    await act(async () =>
      document.querySelector<HTMLElement>('[role="checkbox"]')!.click(),
    );
    await send();
    expect(sender).toHaveBeenCalledWith(
      { name: "Dana", email: "dana@example.org", password: "long-enough-0000" },
      {
        "x-netrics-terms-accepted":
          "https://example.org/terms https://example.org/privacy",
      },
    );
    expect(created).toHaveBeenCalledTimes(1);
  });

  it("a free address comes after the name; a refusal does not run onCreated", async () => {
    const sender = vi.fn<AccountSender>(async () => ({
      error: { status: 422, code: "USER_ALREADY_EXISTS" },
    }));
    const created = vi.fn(async () => null);
    await open(sender, created, null);
    const names = [...document.querySelectorAll("input[name]")].map((i) =>
      i.getAttribute("name"),
    );
    expect(names).toEqual(["name", "email", "password"]);
    input("name").value = "Dana";
    input("email").value = "dana@example.org";
    input("password").value = "long-enough-0000";
    await send();
    expect(sender.mock.calls[0]![1]).toEqual({});
    expect(created).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("email"));
  });

  it("a password longer than the server takes is the field's error, nothing is sent (as on setup and reset)", async () => {
    const sender = vi.fn<AccountSender>(async () => ({ error: null }));
    await open(
      sender,
      vi.fn(async () => null),
      null,
    );
    input("name").value = "Dana";
    input("email").value = "dana@example.org";
    input("password").value = "x".repeat(200);
    await send();
    expect(sender).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input("password"));
    expect(input("password").getAttribute("aria-invalid")).toBe("true");
  });
});
