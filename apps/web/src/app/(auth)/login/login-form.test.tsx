// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { LoginForm } from "./login-form";

/*
 * After signing in, the form continues to `next` in place of its own
 * history entry: Back from where it lands does not return to the sign-in
 * page (which, signed in, would only send the person on to `next` again,
 * with a pairing code in it once more: Task 12, re-review N1).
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

async function signInWith(next: string) {
  ({ unmount } = await mountI18n(<LoginForm next={next} />));
  const form = document.querySelector("form")!;
  (form.querySelector("#email") as HTMLInputElement).value = "a@example.com";
  (form.querySelector("#password") as HTMLInputElement).value = "secret";
  await act(async () => form.requestSubmit());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("LoginForm", () => {
  it("continues to next in place of the sign-in entry (a pairing link)", async () => {
    email.mockResolvedValue({ error: null });
    await signInWith("/devices/approve?code=ACDE-FGHJ");
    expect(replace).toHaveBeenCalledWith("/devices/approve?code=ACDE-FGHJ");
    expect(push).not.toHaveBeenCalled();
  });

  it("an ordinary next lands where it should, the same way", async () => {
    email.mockResolvedValue({ error: null });
    await signInWith("/workspaces/w1/screens");
    expect(replace).toHaveBeenCalledWith("/workspaces/w1/screens");
    expect(push).not.toHaveBeenCalled();
  });

  it("a refused sign-in stays on the form", async () => {
    email.mockResolvedValue({ error: { code: "INVALID_EMAIL_OR_PASSWORD" } });
    await signInWith("/workspaces/w1/screens");
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(document.querySelector("form")).not.toBeNull();
  });
});
