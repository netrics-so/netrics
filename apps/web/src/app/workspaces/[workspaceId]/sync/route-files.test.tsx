// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { shellEn } from "@/messages/shell/en";
import { workspaceEn } from "@/messages/workspace/en";

import SyncHealthError from "./error";
import SyncHealthLoading from "./loading";
import SyncHealthNotFound from "./not-found";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "w1" }),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => webTranslator("en", namespace as never),
}));

const states = workspaceEn.workspace.routeStates;

afterEach(() => {
  document.body.innerHTML = "";
});

function parse(html: string) {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
}

describe("the Sync health route's states", () => {
  it("loading: the page's shape: header, tiles, toolbar and the table's skeleton", async () => {
    const box = parse(renderI18n(await SyncHealthLoading()));
    expect(box.querySelector("h1")?.textContent).toBe(
      shellEn.shell.items.syncHealth,
    );
    const table = box.querySelector("table");
    expect(table?.getAttribute("aria-busy")).toBe("true");
    expect(box.querySelectorAll('tbody [role="row"]').length).toBeGreaterThan(
      0,
    );
    // The tiles and the toolbar hold their place, so nothing jumps.
    const tiles = box.querySelector('[data-slot="stat-tile-group"]');
    expect(tiles?.querySelectorAll('[data-slot="stat-tile"]')).toHaveLength(5);
    expect(box.querySelector('[role="search"]')).not.toBeNull();
  });

  it("error: what failed, Try again (Next's retry, which fetches the page again) and the digest", async () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const { unmount } = await mountI18n(
      <SyncHealthError
        error={Object.assign(new Error("boom"), { digest: "123" })}
        reset={reset}
        retry={retry}
      />,
    );
    expect(document.querySelector("h1")?.textContent).toBe(states.errorTitle);
    expect(document.body.textContent).toContain("123");
    expect(document.body.textContent).not.toContain("boom");
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === states.retry)
      ?.click();
    expect(retry).toHaveBeenCalledOnce();
    // reset alone re-renders the cached server render: never used.
    expect(reset).not.toHaveBeenCalled();
    await unmount();
  });

  it("not found: back to the workspace's sources", () => {
    const box = parse(renderI18n(<SyncHealthNotFound />));
    expect(box.querySelector("h1")?.textContent).toBe(states.notFoundTitle);
    expect(box.querySelector("a")?.getAttribute("href")).toBe(
      "/workspaces/w1/sources",
    );
  });
});
