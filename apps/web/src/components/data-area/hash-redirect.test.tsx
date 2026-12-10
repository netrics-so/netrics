// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { HashRedirect } from "./hash-redirect";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace, refresh: () => {} }),
}));

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => replace.mockClear());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

const MAP = { "#sync": "/workspaces/w1/sync" };

describe("HashRedirect", () => {
  it("replaces the page whose hash is in the map", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources#sync");
    ({ unmount } = await mountI18n(<HashRedirect map={MAP} />));
    expect(replace).toHaveBeenCalledExactlyOnceWith("/workspaces/w1/sync");
  });

  it("does nothing without a hash or with another one", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources");
    ({ unmount } = await mountI18n(<HashRedirect map={MAP} />));
    window.history.replaceState(null, "", "/workspaces/w1/sources#other");
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("follows a hash that changes while the page is open", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources");
    ({ unmount } = await mountI18n(<HashRedirect map={MAP} />));
    window.history.replaceState(null, "", "/workspaces/w1/sources#sync");
    await act(async () => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith("/workspaces/w1/sync");
  });

  it("renders nothing", async () => {
    ({ unmount } = await mountI18n(
      <div data-testid="box">
        <HashRedirect map={MAP} />
      </div>,
    ));
    expect(document.querySelector('[data-testid="box"]')?.innerHTML).toBe("");
  });

  it("with keepQuery, keeps the URL's other parameters as they are when it follows", async () => {
    window.history.replaceState(
      null,
      "",
      "/workspaces/w1/connections/c1?oauth=reauthorized&tab=nope#finish-setup",
    );
    ({ unmount } = await mountI18n(
      <HashRedirect
        keepQuery
        map={{
          "#finish-setup":
            "/workspaces/w1/connections/c1?tab=settings#finish-setup",
        }}
      />,
    ));
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      "/workspaces/w1/connections/c1?tab=settings&oauth=reauthorized#finish-setup",
    );
  });

  it("without keepQuery, goes to the map's URL alone", async () => {
    window.history.replaceState(null, "", "/workspaces/w1/sources?q=a#sync");
    ({ unmount } = await mountI18n(<HashRedirect map={MAP} />));
    expect(replace).toHaveBeenCalledExactlyOnceWith("/workspaces/w1/sync");
  });
});
