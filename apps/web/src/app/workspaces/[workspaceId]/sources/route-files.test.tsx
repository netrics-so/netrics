// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { shellEn } from "@/messages/shell/en";
import { sourcesEn } from "@/messages/sources/en";
import { workspaceEn } from "@/messages/workspace/en";

import SourcesError from "./error";
import SourcesLoading from "./loading";
import SourcesNotFound from "./not-found";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "w1" }),
  usePathname: () => "/workspaces/w1/sources",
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

describe("the Connected list route's states", () => {
  it("loading: the page's shape: header, the four tiles, toolbar and the table's skeleton", async () => {
    const box = parse(renderI18n(await SourcesLoading()));
    expect(box.querySelector("h1")?.textContent).toBe(
      shellEn.shell.items.sources,
    );
    const table = box.querySelector("table");
    expect(table?.getAttribute("aria-busy")).toBe("true");
    expect(box.querySelectorAll('tbody [role="row"]').length).toBeGreaterThan(
      0,
    );
    const tiles = box.querySelector('[data-slot="stat-tile-group"]');
    const labels = [
      ...(tiles?.querySelectorAll('[data-slot="stat-tile"]') ?? []),
    ].map((tile) => tile.querySelector("dt")?.textContent);
    const t = sourcesEn.sources.connectedList.tiles;
    expect(labels).toEqual([t.all, t.healthy, t.attention, t.setup]);
    expect(box.querySelector('[role="search"]')).not.toBeNull();
    // Add source holds its place in the header.
    const header = box.querySelector('[data-slot="page-header"]');
    expect(header?.textContent).toContain(
      sourcesEn.sources.connectedList.addSource,
    );
  });

  it("error: what failed, Try again (Next's retry) and the digest", async () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const { unmount } = await mountI18n(
      <SourcesError
        error={Object.assign(new Error("boom"), { digest: "456" })}
        reset={reset}
        retry={retry}
      />,
    );
    expect(document.querySelector("h1")?.textContent).toBe(states.errorTitle);
    expect(document.body.textContent).toContain("456");
    expect(document.body.textContent).not.toContain("boom");
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === states.retry)
      ?.click();
    expect(retry).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
    await unmount();
  });

  it("not found: back to the workspace", () => {
    const box = parse(renderI18n(<SourcesNotFound />));
    expect(box.querySelector("h1")?.textContent).toBe(states.notFoundTitle);
    expect(box.querySelector("a")?.getAttribute("href")).toBe("/workspaces/w1");
  });
});
