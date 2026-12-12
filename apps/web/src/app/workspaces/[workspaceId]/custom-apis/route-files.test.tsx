// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { customApiEn } from "@/messages/custom-api/en";
import { workspaceEn } from "@/messages/workspace/en";
import { allByRole, byRole } from "@/test/roles";

import DefinitionNotFound from "./[definitionId]/not-found";
import CustomApisError from "./error";
import CustomApisLoading from "./loading";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "w1" }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const states = workspaceEn.workspace.routeStates;
const list = customApiEn.customApi.list;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

describe("the Custom APIs route's states", () => {
  it("loading: the list's header with its actions' shapes (no dead button), the toolbar and skeleton rows", async () => {
    ({ unmount } = await mountI18n(<CustomApisLoading />));
    expect(byRole("heading", list.title)).not.toBeNull();
    expect(allByRole("button", list.build)).toHaveLength(0);
    expect(allByRole("button", list.import)).toHaveLength(0);
    expect(byRole("table", list.tableLabel).getAttribute("aria-busy")).toBe(
      "true",
    );
  });

  it("error: Try again calls Next's retry", async () => {
    const retry = vi.fn();
    ({ unmount } = await mountI18n(
      <CustomApisError
        error={Object.assign(new Error("boom"), { digest: "42" })}
        reset={() => {}}
        retry={retry}
      />,
    ));
    expect(document.querySelector("h1")?.textContent).toBe(states.errorTitle);
    byRole("button", states.retry).click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("not found: back to Custom APIs", async () => {
    ({ unmount } = await mountI18n(<DefinitionNotFound />));
    expect(byRole("link", states.back).getAttribute("href")).toBe(
      "/workspaces/w1/custom-apis",
    );
  });
});
