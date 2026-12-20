import { afterEach, describe, expect, it, vi } from "vitest";

import { listTemplateInstalls, loadTemplateInstalls } from "./api";

/*
 * The Templates index reads both install lists (spec "Template installs
 * that cannot be read", Review Focus 5): a list that cannot be read is
 * named, never taken for "nothing installed"; listTemplateInstalls, for
 * the pages that only decorate with updates, still leaves it out.
 */

const install = (requestId: string, name: string) => ({
  requestId,
  name,
  templateVersion: 4,
  latestVersion: 4,
  updateAvailable: false,
  newerVersion: false,
  summary: null,
  error: null,
  dashboardIds: [],
  modelIds: [],
  preparationIds: [],
  openUpdate: null,
  lastUpdate: null,
});

const STORES = install("00000000-0000-4000-8000-0000000000a1", "Games");
const DEVELOPER = install("00000000-0000-4000-8000-0000000000b1", "Shop");

/** Each list answers 200 with its install, or fails with `failing`. */
function stubLists(failing: readonly ("stores" | "developer")[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const template = url.includes("/dashboard-templates/developer/")
        ? "developer"
        : "stores";
      if (failing.includes(template))
        return new Response(JSON.stringify({ error: "data_unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      return new Response(
        JSON.stringify({
          installs: [template === "developer" ? DEVELOPER : STORES],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadTemplateInstalls", () => {
  it("reads both lists, marking the Developer Portfolio's installs", async () => {
    stubLists([]);
    const { installs, unread } = await loadTemplateInstalls(
      new Headers(),
      "w1",
    );
    expect(unread).toEqual([]);
    expect(installs).toEqual([STORES, { ...DEVELOPER, template: "developer" }]);
  });

  it("one list failing gives the other's installs and names the failed one; both failing gives [] and both names", async () => {
    stubLists(["developer"]);
    expect(await loadTemplateInstalls(new Headers(), "w1")).toEqual({
      installs: [STORES],
      unread: ["developer"],
    });

    stubLists(["stores"]);
    expect(await loadTemplateInstalls(new Headers(), "w1")).toEqual({
      installs: [{ ...DEVELOPER, template: "developer" }],
      unread: ["stores"],
    });

    stubLists(["stores", "developer"]);
    expect(await loadTemplateInstalls(new Headers(), "w1")).toEqual({
      installs: [],
      unread: ["stores", "developer"],
    });
  });

  it("listTemplateInstalls is its installs: a failed list is left out", async () => {
    stubLists(["developer"]);
    expect(await listTemplateInstalls(new Headers(), "w1")).toEqual([STORES]);
  });
});
