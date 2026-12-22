// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MeResponse } from "@netrics/contracts";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { SiteFrame } from "./site-frame";

/*
 * The site frame (spec "The site frame"): the shell's bar without menu,
 * area switcher and search, and its content container. A visitor gets
 * "Sign in" and no "Back to the app"; a signed-in person gets "Back to
 * the app" and their account menu.
 */

const locale = vi.hoisted(() => ({ current: "en" as "en" | "de" }));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator: translator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: Parameters<typeof translator>[1]) =>
      translator(locale.current, namespace),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/status",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const ME: MeResponse = {
  user: {
    id: "00000000-0000-4000-8000-000000000001",
    email: "ada@example.org",
    displayName: "Ada Lovelace",
    locale: null,
    emailConfirmed: true,
  },
  memberships: [],
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  locale.current = "en";
});

async function mount(
  props: { me: MeResponse | null; back?: boolean },
  language: "en" | "de" = "en",
) {
  locale.current = language;
  const frame = await SiteFrame({
    ...props,
    children: <h1>Status</h1>,
  });
  ({ unmount } = await mountI18n(frame, language));
}

const links = () =>
  [...document.querySelectorAll<HTMLAnchorElement>("a")].map((link) => [
    link.textContent,
    link.getAttribute("href"),
  ]);

describe("SiteFrame", () => {
  it("a visitor sees Sign in and no Back to the app", async () => {
    for (const [language, catalog] of [
      ["en", workspaceEn],
      ["de", workspaceDe],
    ] as const) {
      await mount({ me: null }, language);
      const t = catalog.site;
      expect(links()).toContainEqual([t.signIn, "/login"]);
      expect(document.body.textContent).not.toContain(t.backToApp);
      expect(document.querySelector('[data-testid="account-menu"]')).toBe(null);
      await unmount!();
      unmount = null;
    }
  });

  it("a signed-in person sees both and the account menu", async () => {
    await mount({ me: ME });
    const t = workspaceEn.site;
    expect(links()).toContainEqual([t.backToApp, "/"]);
    expect(document.body.textContent).not.toContain(t.signIn);
    const menu = document.querySelector('[data-testid="account-menu"]');
    expect(menu?.textContent).toContain("Ada Lovelace");
    // The logo leads to `/` and is named for the brand.
    const brand = webTranslator("en", "shell")("brand");
    const logo = [...document.querySelectorAll("a")].find(
      (link) => link.querySelector(`[aria-label="${brand}"]`) !== null,
    );
    expect(logo?.getAttribute("href")).toBe("/");
  });

  it("the first tab stop is the skip link to the content, as in the shell", async () => {
    await mount({ me: ME });
    const first = document.querySelector<HTMLAnchorElement>("a")!;
    expect(first.dataset.testid).toBe("skip-link");
    expect(first.textContent).toBe(
      webTranslator("en", "shell")("skipToContent"),
    );
    await act(async () => first.click());
    expect(document.activeElement).toBe(document.querySelector("main"));
  });

  it("back={false} hides the button", async () => {
    await mount({ me: ME, back: false });
    expect(document.body.textContent).not.toContain(workspaceEn.site.backToApp);
    expect(document.querySelector('[data-testid="account-menu"]')).not.toBe(
      null,
    );
  });

  it("one banner landmark, one main", async () => {
    await mount({ me: ME });
    expect(document.querySelectorAll("header")).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);
    const main = document.querySelector("main")!;
    expect(main.getAttribute("data-testid")).toBe("content");
    expect(main.textContent).toBe("Status");
    // The header is not inside a sectioning element, so it is the page's
    // banner landmark.
    expect(document.querySelector("header")!.closest("main, section")).toBe(
      null,
    );
  });
});
