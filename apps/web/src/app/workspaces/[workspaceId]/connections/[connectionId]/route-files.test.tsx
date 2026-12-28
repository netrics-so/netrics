// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { sourcesEn } from "@/messages/sources/en";
import { workspaceEn } from "@/messages/workspace/en";

import ConnectionError from "./error";
import ConnectionLoading from "./loading";
import ConnectionNotFound from "./not-found";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "w1", connectionId: "c1" }),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => webTranslator("en", namespace as never),
}));

const states = workspaceEn.workspace.routeStates;
const page = sourcesEn.sources.connectionPage;

afterEach(() => {
  document.body.innerHTML = "";
});

function parse(html: string) {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
}

describe("the connection route's states", () => {
  it("loading: says what loads, in the page's shape: header, tabs, the four tiles", async () => {
    const box = parse(renderI18n(await ConnectionLoading()));
    // The Spinner's words come once it is on the page (spinner.tsx).
    const { unmount } = await mountI18n(await ConnectionLoading());
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      page.loading,
    );
    await unmount();
    expect(box.querySelector('[aria-busy="true"]')).not.toBeNull();
    const tiles = box.querySelector('[data-slot="stat-tile-group"]');
    expect(tiles?.getAttribute("aria-label")).toBe(page.tilesLabel);
    expect(tiles?.querySelectorAll('[data-slot="stat-tile"]')).toHaveLength(4);
    expect(box.textContent).toContain(page.tiles.lastSuccess);
  });

  it("error: what failed, Try again (Next's retry) and the digest, as the page's h1", async () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const { unmount } = await mountI18n(
      <ConnectionError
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
    expect(reset).not.toHaveBeenCalled();
    await unmount();
  });

  it("not found: back to the Connected list", () => {
    const box = parse(renderI18n(<ConnectionNotFound />));
    expect(box.querySelector("h1")?.textContent).toBe(states.notFoundTitle);
    expect(box.querySelector("a")?.getAttribute("href")).toBe(
      "/workspaces/w1/sources",
    );
  });
});
