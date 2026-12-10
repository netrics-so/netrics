// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { dataEn } from "@/messages/data/en";
import { workspaceEn } from "@/messages/workspace/en";

import DataError from "./error";
import LoadingData from "./loading";
import DataNotFound from "./not-found";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "w1" }),
  usePathname: () => "/workspaces/w1/data",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => webTranslator("en", namespace as never),
}));

const t = dataEn.data;
const states = workspaceEn.workspace.routeStates;

afterEach(() => {
  document.body.innerHTML = "";
});

function parse(html: string) {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
}

describe("the Data & measures route's states", () => {
  it("loading: the page's shape: header, the tabs, toolbar and the table's skeleton", async () => {
    const box = parse(renderI18n(await LoadingData()));
    expect(box.querySelector("h1")?.textContent).toBe(t.title);
    // New's place is a skeleton, not a disabled button without a reason.
    const header = box.querySelector('[data-slot="page-header"]');
    expect(header?.querySelector("button")).toBeNull();
    expect(header?.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    const tabs = box.querySelector(`nav[aria-label="${t.list.tabsLabel}"]`);
    expect(
      [...(tabs?.querySelectorAll("a") ?? [])].map((a) =>
        a.getAttribute("href"),
      ),
    ).toEqual([
      "/workspaces/w1/data",
      "/workspaces/w1/data?section=preparations",
      "/workspaces/w1/data?section=models",
    ]);
    expect(box.querySelector('[role="search"]')).not.toBeNull();
    const table = box.querySelector("table");
    expect(table?.getAttribute("aria-busy")).toBe("true");
    expect(box.querySelectorAll('tbody [role="row"]').length).toBeGreaterThan(
      0,
    );
  });

  it("error: what failed, Try again (Next's retry) and the digest", async () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const { unmount } = await mountI18n(
      <DataError
        error={Object.assign(new Error("boom"), { digest: "789" })}
        reset={reset}
        retry={retry}
      />,
    );
    expect(document.querySelector("h1")?.textContent).toBe(states.errorTitle);
    expect(document.body.textContent).toContain("789");
    expect(document.body.textContent).not.toContain("boom");
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === states.retry)
      ?.click();
    expect(retry).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
    await unmount();
  });

  it("not found: back to the workspace's overview", async () => {
    const { unmount } = await mountI18n(<DataNotFound />);
    expect(document.querySelector("h1")?.textContent).toBe(
      states.notFoundTitle,
    );
    expect(document.querySelector("a")?.getAttribute("href")).toBe(
      "/workspaces/w1",
    );
    await unmount();
  });
});
