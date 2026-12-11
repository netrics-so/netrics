// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { SecretInput } from "./secret-input";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  vi.unstubAllGlobals();
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("SecretInput", () => {
  it("is masked but no password field: no password manager saves, generates or fills it", async () => {
    // A browser that masks text fields (jsdom does not).
    vi.stubGlobal("CSS", { supports: () => true });
    ({ unmount } = await mountI18n(
      <SecretInput id="token" aria-label="Token" defaultValue="" />,
    ));
    const input = document.getElementById("token") as HTMLInputElement;
    // Not type=password: browsers' managers key on it to offer, generate
    // and save; an API token is not this site's password.
    expect(input.type).toBe("text");
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.getAttribute("spellcheck")).toBe("false");
    expect(input.getAttribute("autocapitalize")).toBe("off");
    expect(input.getAttribute("data-1p-ignore")).toBe("true");
    expect(input.getAttribute("data-lpignore")).toBe("true");
    expect(input.getAttribute("data-bwignore")).toBe("true");
    expect(input.getAttribute("data-form-type")).toBe("other");
    // Shown as dots (Chrome, Safari, Firefox 114+).
    expect(input.className).toContain("[-webkit-text-security:disc]");
    // No name a manager reads as a credential.
    expect(input.name).not.toMatch(/pass|user|login|email/i);
  });

  it("keeps the caller's attributes (Field's ids, test ids)", async () => {
    ({ unmount } = await mountI18n(
      <SecretInput
        id="token"
        aria-describedby="help"
        data-testid="secret"
        defaultValue=""
      />,
    ));
    const input = document.getElementById("token")!;
    expect(input.getAttribute("aria-describedby")).toBe("help");
    expect(input.getAttribute("data-testid")).toBe("secret");
  });
});

describe("SecretInput, residuals (re-review)", () => {
  const field = () => document.getElementById("token") as HTMLInputElement;

  it("lets nothing copy or cut the clear value; pasting stays", async () => {
    ({ unmount } = await mountI18n(
      <SecretInput id="token" aria-label="Token" defaultValue="tok" />,
    ));
    for (const type of ["copy", "cut"]) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      await act(async () => field().dispatchEvent(event));
      expect(event.defaultPrevented, type).toBe(true);
    }
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    await act(async () => field().dispatchEvent(paste));
    expect(paste.defaultPrevented).toBe(false);
  });

  it("opts out of grammar extensions", async () => {
    ({ unmount } = await mountI18n(
      <SecretInput id="token" aria-label="Token" defaultValue="" />,
    ));
    expect(field().getAttribute("data-gramm")).toBe("false");
    expect(field().getAttribute("data-gramm_editor")).toBe("false");
    expect(field().getAttribute("data-enable-grammarly")).toBe("false");
    expect(field().getAttribute("autocorrect")).toBe("off");
  });

  it("falls back to a password field where the mask is not supported", async () => {
    vi.stubGlobal("CSS", { supports: () => false });
    ({ unmount } = await mountI18n(
      <SecretInput id="token" aria-label="Token" defaultValue="" />,
    ));
    await act(async () => {});
    // Never clear text: the password manager may act there, accepted.
    expect(field().type).toBe("password");
  });

  it("stays a masked text field where the mask is supported", async () => {
    vi.stubGlobal("CSS", { supports: () => true });
    ({ unmount } = await mountI18n(
      <SecretInput id="token" aria-label="Token" defaultValue="" />,
    ));
    await act(async () => {});
    expect(field().type).toBe("text");
  });
});
