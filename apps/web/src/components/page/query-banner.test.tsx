// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { QueryBanner } from "./query-banner";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

const url = () => window.location.pathname + window.location.search;

async function mount(query: string, link = true) {
  window.history.replaceState(null, "", `/workspaces/w1/sources?${query}`);
  ({ unmount } = await mountI18n(
    <QueryBanner
      param="keyRemoved"
      companions={["keyShared"]}
      tone="warning"
      title="Connection deleted"
      dismissLabel="Dismiss"
      link={
        link
          ? { href: "https://ads.example/settings", label: "Open Apple Ads" }
          : undefined
      }
    >
      Now remove the public key in Apple Ads.
    </QueryBanner>,
  ));
}

describe("QueryBanner", () => {
  it("stays while its parameter is in the URL, with the provider's link in a new tab", async () => {
    await mount("keyRemoved=apple-ads&filter=setup");
    const banner = document.querySelector('[data-slot="banner"]');
    expect(banner?.textContent).toContain("Connection deleted");
    expect(banner?.textContent).toContain("Now remove the public key");
    const link = banner?.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://ads.example/settings");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toContain("noreferrer");
    expect(link?.textContent).toContain("Open Apple Ads");
  });

  it("shows nothing without its parameter", async () => {
    await mount("filter=setup");
    expect(document.querySelector('[data-slot="banner"]')).toBeNull();
  });

  it("Dismiss hides it and takes its parameters out of the URL, keeping the rest", async () => {
    await mount("keyRemoved=apple-ads&keyShared=1&filter=setup", false);
    const dismiss = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]',
    )!;
    await act(async () => dismiss.click());
    expect(document.querySelector('[data-slot="banner"]')).toBeNull();
    expect(url()).toBe("/workspaces/w1/sources?filter=setup");
  });

  it("Dismiss moves the focus to the next banner's Dismiss, then to the page's title", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/sources?keyRemoved=apple-ads&oauth=denied",
    );
    ({ unmount } = await mountI18n(
      <>
        <h1>Connected</h1>
        <QueryBanner
          param="keyRemoved"
          tone="warning"
          title="Connection deleted"
          dismissLabel="Dismiss key"
        />
        <QueryBanner
          param="oauth"
          tone="error"
          title="Not connected"
          dismissLabel="Dismiss oauth"
        />
      </>,
    ));
    const button = (label: string) =>
      document.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      );
    button("Dismiss key")!.focus();
    await act(async () => button("Dismiss key")!.click());
    expect(document.activeElement).toBe(button("Dismiss oauth"));
    await act(async () => button("Dismiss oauth")!.click());
    const title = document.querySelector("h1")!;
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute("tabindex")).toBe("-1");
    expect(url()).toBe("/workspaces/w1/sources");
  });

  it("with once, leaves the URL at once and stays until dismissed", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1?oauth=denied&provider=google&filter=setup",
    );
    ({ unmount } = await mountI18n(
      <QueryBanner
        param="oauth"
        companions={["provider"]}
        once
        tone="error"
        title="Not connected"
        dismissLabel="Dismiss"
      />,
    ));
    expect(url()).toBe("/workspaces/w1?filter=setup");
    expect(document.querySelector('[data-slot="banner"]')).not.toBeNull();
    const dismiss = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]',
    )!;
    await act(async () => dismiss.click());
    expect(document.querySelector('[data-slot="banner"]')).toBeNull();
    expect(url()).toBe("/workspaces/w1?filter=setup");
  });
});
