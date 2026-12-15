// @vitest-environment jsdom
import type { OAuthCallbackOutcome } from "@netrics/contracts";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { byRole, queryByRole } from "@/test/roles";

import { OAuthOutcomeBanner } from "./oauth-outcome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const W = "/workspaces/00000000-0000-4000-8000-000000000001";
const url = () => window.location.pathname + window.location.search;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

async function mount(
  outcome: OAuthCallbackOutcome | null,
  query: string,
  locale: "en" | "de" = "en",
) {
  window.history.replaceState(null, "", `${W}?${query}`);
  ({ unmount } = await mountI18n(
    <OAuthOutcomeBanner outcome={outcome} />,
    locale,
  ));
}

describe("OAuthOutcomeBanner", () => {
  it("an error outcome is an alert with the provider's detail", async () => {
    await mount("denied", "oauth=denied");
    const alert = byRole("alert");
    expect(alert.textContent).toContain("Sign-in not finished");
    expect(alert.textContent).toContain(
      "The sign-in was cancelled at the provider, so nothing was changed.",
    );
    expect(queryByRole("status")).toBeNull();
  });

  it("reads in German", async () => {
    await mount("failed", "oauth=failed", "de");
    expect(byRole("alert").textContent).toContain(
      "Anmeldung nicht abgeschlossen",
    );
    expect(byRole("button", "Schließen")).toBeTruthy();
  });

  it("a success is a status", async () => {
    await mount("reauthorized", "oauth=reauthorized");
    const status = byRole("status");
    expect(status.textContent).toContain("Signed in again");
    expect(status.textContent).toContain("Syncing resumes right away");
    expect(queryByRole("alert")).toBeNull();
  });

  it("the oauth parameter is removed after render", async () => {
    await mount("denied", "oauth=denied&project=p1");
    // Shown once: a reload or Back does not bring it again; the rest stays.
    expect(url()).toBe(`${W}?project=p1`);
    expect(byRole("alert")).toBeTruthy();
    // It stays until dismissed.
    await click(byRole("button", "Dismiss"));
    expect(queryByRole("alert")).toBeNull();
  });

  it.each([
    "denied",
    "invalid_state",
    "forbidden",
    "scope_missing",
    "account_mismatch",
    "failed",
    "reauthorized",
  ] as const)(
    "names no provider for %s: the Overview cannot know it",
    async (outcome) => {
      for (const locale of ["en", "de"] as const) {
        await mount(outcome, `oauth=${outcome}`, locale);
        const banner = queryByRole("alert") ?? byRole("status");
        expect(banner.textContent).not.toMatch(/Google|\{name\}/);
        expect((banner.textContent ?? "").length).toBeGreaterThan(20);
        await unmount?.();
        unmount = null;
      }
    },
  );

  it("stays until dismissed when the server renders it again without the outcome", async () => {
    window.history.replaceState(null, "", `${W}?oauth=denied`);
    const { createRoot } = await import("react-dom/client");
    const { I18nProvider } = await import("@/lib/i18n/client");
    const { WEB_CATALOGS } = await import("@/lib/i18n/catalogs");
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const render = (outcome: OAuthCallbackOutcome | null) =>
      act(async () =>
        root.render(
          <I18nProvider locale="en" messages={WEB_CATALOGS.en}>
            <OAuthOutcomeBanner outcome={outcome} />
          </I18nProvider>,
        ),
      );
    await render("denied");
    expect(url()).toBe(W);
    // A refresh of the Overview: the parameter is gone, so is the prop.
    await render(null);
    expect(byRole("alert").textContent).toContain("Sign-in not finished");
    await click(byRole("button", "Dismiss"));
    expect(queryByRole("alert")).toBeNull();
    await act(async () => root.unmount());
    container.remove();
  });

  it("shows nothing for no outcome or a plain connect", async () => {
    await mount(null, "");
    expect(queryByRole("alert") ?? queryByRole("status")).toBeNull();
    await unmount?.();
    unmount = null;
    await mount("connected", "oauth=connected");
    expect(queryByRole("alert") ?? queryByRole("status")).toBeNull();
  });
});
