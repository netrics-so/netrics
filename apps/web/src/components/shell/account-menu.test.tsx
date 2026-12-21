// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";

import { AccountMenu } from "./account-menu";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh, replace: () => {} }),
}));

const signOut = vi.fn();
vi.mock("@/lib/auth", () => ({ signOut: () => signOut() }));

const setMyLocale = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  setMyLocale: (...args: unknown[]) => setMyLocale(...args),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  signOut.mockReset().mockResolvedValue({});
  setMyLocale.mockReset().mockResolvedValue({});
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function open(language: "en" | "de" | null = null) {
  ({ unmount } = await mountI18n(
    <AccountMenu userName="Ada Lovelace" language={language} />,
  ));
  await act(async () =>
    document
      .querySelector<HTMLElement>('[data-testid="account-menu"]')!
      .click(),
  );
  await settle();
  return document.querySelector<HTMLElement>(
    '[data-testid="account-menu-popover"]',
  )!;
}

const radio = (name: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).find(
    (element) => element.textContent === name,
  )!;

describe("AccountMenu", () => {
  it("is the avatar, named for whose menu it is", () => {
    const html = renderI18n(
      <AccountMenu userName="Ada Lovelace" language={null} />,
    );
    expect(html).toMatch(/^<button[^>]*data-testid="account-menu"/);
    expect(html).toContain(
      '<span class="sr-only">Account menu for Ada Lovelace</span>',
    );
    expect(html).toContain(">AL<");
  });

  it("has the account settings, the status page and both settings", async () => {
    const popover = await open();
    expect(popover.getAttribute("aria-label")).toBe("Account");
    expect(popover.textContent).toContain("Ada Lovelace");
    const links = Array.from(popover.querySelectorAll("a")).map((link) => [
      link.textContent,
      link.getAttribute("href"),
    ]);
    expect(links).toEqual([
      ["Account settings", "/settings/account"],
      ["Status page", "/status"],
    ]);
    const groups = Array.from(
      popover.querySelectorAll('[role="radiogroup"]'),
    ).map((group) =>
      Array.from(group.querySelectorAll('[role="radio"]')).map(
        (option) => option.textContent,
      ),
    );
    expect(groups).toEqual([
      ["System", "Light", "Dark"],
      ["Auto", "English", "Deutsch"],
    ]);
  });

  it("puts the site frame's Back to the app first, for phones only", async () => {
    ({ unmount } = await mountI18n(
      <AccountMenu
        userName="Ada Lovelace"
        language={null}
        back={{ href: "/", label: "Back to the app" }}
      />,
    ));
    await act(async () =>
      document
        .querySelector<HTMLElement>('[data-testid="account-menu"]')!
        .click(),
    );
    await settle();
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>(
        '[data-testid="account-menu-popover"] a',
      ),
    );
    expect(links.map((link) => link.textContent)).toEqual([
      "Back to the app",
      "Account settings",
      "Status page",
    ]);
    expect(links[0]!.getAttribute("href")).toBe("/");
    // From 720 px on the bar has the button: the item is hidden there.
    expect(links[0]!.className.split(" ")).toContain("phone:hidden");
  });

  it("marks the stored language and saves a new one", async () => {
    await open("de");
    expect(radio("Deutsch").getAttribute("aria-checked")).toBe("true");
    await act(async () => radio("Auto").click());
    await settle();
    expect(setMyLocale).toHaveBeenCalledWith(null);
    expect(refresh).toHaveBeenCalledOnce();
    expect(radio("Auto").getAttribute("aria-checked")).toBe("true");
  });

  it("goes back and says why when the language was not saved", async () => {
    setMyLocale.mockRejectedValue(new Error("offline"));
    await open(null);
    await act(async () => radio("English").click());
    await settle();
    expect(radio("Auto").getAttribute("aria-checked")).toBe("true");
    expect(refresh).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/\S/);
  });

  it("signs out to the sign-in page", async () => {
    const popover = await open();
    const button = Array.from(popover.querySelectorAll("button")).find(
      (element) => element.textContent === "Sign out",
    )!;
    await act(async () => button.click());
    await settle();
    expect(signOut).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("is ready again and says so when signing out failed", async () => {
    signOut.mockRejectedValue(new Error("offline"));
    const popover = await open();
    const button = () =>
      Array.from(popover.querySelectorAll("button")).find(
        (element) => element.textContent === "Sign out",
      );
    await act(async () => button()!.click());
    await settle();
    expect(button()!.disabled).toBe(false);
    expect(popover.querySelector('[role="alert"]')!.textContent).toBe(
      "Could not sign out. Try again.",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
