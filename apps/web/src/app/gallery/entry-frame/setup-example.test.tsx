// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { authEn } from "@/messages/auth/en";

import { SetupExample } from "./entry-frame-demo";

/*
 * The entry frame's gallery page shows the first setup's real block
 * (`?example=setup`) on every installation, so it must be inert like
 * every other example there: a filled, sent form makes no request, calls
 * no auth client and never navigates.
 */

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
}));

const signUp = vi.fn();
vi.mock("@/lib/auth", () => ({
  signUp: { email: (...args: unknown[]) => signUp(...args) as unknown },
}));

const fetchSpy = vi.fn();
let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("XMLHttpRequest", vi.fn());
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

describe("the gallery's setup example", () => {
  it("is the real block and sends nothing", async () => {
    ({ unmount } = await mountI18n(<SetupExample />));
    expect(document.querySelector('[data-testid="setup-form"]')).not.toBeNull();
    expect(document.querySelector("h1")?.textContent).toBe(authEn.setup.title);
    input("token").value = "a-token-typed-into-the-gallery";
    input("name").value = "Dana Beispiel";
    input("email").value = "dana@example.org";
    input("password").value = "long-enough-0000";
    await act(async () => document.querySelector("form")!.requestSubmit());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    // The pretend answer: the token field's error, as for a refused token.
    expect(document.activeElement).toBe(input("token"));
    expect(document.body.textContent).toContain(authEn.setup.invalidToken);
    expect(signUp).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
