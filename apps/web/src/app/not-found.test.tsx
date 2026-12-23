// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MeResponse } from "@netrics/contracts";

import type { CurrentSession } from "@/lib/current-user";
import { mountI18n } from "@/lib/i18n/test-render";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import NotFound from "./not-found";

/*
 * The app's not-found page (spec "Not found and errors outside the
 * shell"): one page for an unknown URL and for a workspace the person is
 * not in, in the site frame; "Back to the app" for a signed-in person,
 * "Sign in" for a visitor; the same words for both.
 */

const state = vi.hoisted(() => ({
  locale: "en" as "en" | "de",
  session: null as CurrentSession | null,
  frame: [] as { me: unknown; signedOut: unknown }[],
  pathname: "/no-such-page",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
// The surface's own markup is a server component; here: that it is chosen.
vi.mock("@/components/site/surface-not-found", () => ({
  SurfaceNotFound: () => <div data-testid="surface-not-found">404</div>,
}));

vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: Parameters<typeof webTranslator>[1]) =>
      webTranslator(state.locale, namespace),
  };
});
vi.mock("@/lib/current-user", () => ({
  getCurrentSession: async () => state.session,
}));
// The frame has its own test (site-frame.test.tsx); here: what it is given.
vi.mock("@/components/site/site-frame", () => ({
  SiteFrame: ({
    me,
    signedOut,
    children,
  }: {
    me: unknown;
    signedOut?: boolean;
    children: ReactNode;
  }) => {
    state.frame.push({ me, signedOut });
    return <div data-testid="site-frame">{children}</div>;
  },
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
  state.frame = [];
  state.locale = "en";
  state.pathname = "/no-such-page";
});

async function mount(session: CurrentSession, locale: "en" | "de" = "en") {
  state.session = session;
  state.locale = locale;
  ({ unmount } = await mountI18n(await NotFound(), locale));
  const main =
    document.querySelector('[data-testid="not-found"]') ??
    document.createElement("div");
  const result = {
    // The words without the action: title and description.
    text: main.querySelector('[data-slot="page-state-message"]')?.textContent,
    links: [...main.querySelectorAll("a")].map((a) => [
      a.textContent,
      a.getAttribute("href"),
    ]),
    headings: [...document.querySelectorAll("h1")].map((h) => h.textContent),
    frame: state.frame.at(-1)!,
    surface:
      document.querySelector('[data-testid="surface-not-found"]') !== null,
    siteFrame: document.querySelector('[data-testid="site-frame"]') !== null,
    anyLink: document.querySelectorAll("a, button").length,
  };
  await unmount!();
  unmount = null;
  return result;
}

const SIGNED_IN: CurrentSession = { state: "signed-in", me: ME };
const VISITOR: CurrentSession = { state: "signed-out", me: null };
const UNKNOWN: CurrentSession = { state: "unknown", me: null };

describe("not-found", () => {
  it('a visitor gets "Sign in", a signed-in person "Back to the app"', async () => {
    for (const [locale, site] of [
      ["en", workspaceEn.site],
      ["de", workspaceDe.site],
    ] as const) {
      const visitor = await mount(VISITOR, locale);
      expect(visitor.links).toEqual([[site.signIn, "/login"]]);
      const member = await mount(SIGNED_IN, locale);
      expect(member.links).toEqual([[site.backToApp, "/"]]);
    }
  });

  it("the text is the same for both", async () => {
    for (const [locale, words] of [
      ["en", shellEn.shell.notFound],
      ["de", shellDe.shell.notFound],
    ] as const) {
      const visitor = await mount(VISITOR, locale);
      const member = await mount(SIGNED_IN, locale);
      expect(visitor.headings).toEqual([words.title]);
      expect(member.headings).toEqual(visitor.headings);
      expect(visitor.text).toContain(words.description);
      expect(member.text).toBe(visitor.text);
    }
  });

  it("frames it with the session's state, not with whether `me` is null", async () => {
    // A signed-in person whose /v1/me could not be read keeps their
    // notices: only a request known to be signed out ends them.
    expect((await mount(UNKNOWN)).frame).toEqual({
      me: null,
      signedOut: false,
    });
    expect((await mount(VISITOR)).frame).toEqual({
      me: null,
      signedOut: true,
    });
    expect((await mount(SIGNED_IN)).frame).toEqual({
      me: ME,
      signedOut: false,
    });
  });

  it("on a screen surface's address: the chrome-free 404, no frame, no link, no button", async () => {
    for (const path of [
      "/workspaces/w1/dashboards/d1/tv",
      "/workspaces/w1/dashboards/d1/studio",
      "/kiosk/nope",
      // The kiosk's own address is a wall too (lib/screen-surface.ts),
      // though the page there is never not found.
      "/kiosk",
      // No address could be read: fail towards no chrome.
      "",
    ]) {
      for (const session of [SIGNED_IN, VISITOR]) {
        state.pathname = path;
        const result = await mount(session);
        expect(result.surface, path).toBe(true);
        expect(result.siteFrame, path).toBe(false);
        expect(result.anyLink, path).toBe(0);
      }
    }
  });

  it("elsewhere the site frame's page, also under a workspace", async () => {
    for (const path of [
      "/no-such-page",
      "/workspaces/w1",
      "/workspaces/w1/no-such-thing",
      "/workspaces/w1/dashboards/d1",
      "/kiosks",
    ]) {
      state.pathname = path;
      const result = await mount(SIGNED_IN);
      expect(result.surface, path).toBe(false);
      expect(result.siteFrame, path).toBe(true);
    }
  });
});
