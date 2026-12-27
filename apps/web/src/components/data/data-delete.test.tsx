// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { deleteDataItem } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle } from "@/test/interact";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import { DataInUseNotice, deleteFailure } from "./data-delete";
import { DataWorkspace } from "./data-workspace";

// Deleting preparations and models (#671).

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    refresh: vi.fn(),
  }),
  useParams: () => ({ workspaceId: "workspace" }),
}));

const PREP = "00000000-0000-4000-8000-0000000000a1";
const MODEL = "00000000-0000-4000-8000-0000000000b1";
const BOARD = "00000000-0000-4000-8000-0000000000c1";
const REQUEST = "00000000-0000-4000-8000-0000000000d1";

const preparation = {
  id: PREP,
  name: "Orders cleaned",
  graph: { version: 1 as const, nodes: [], outputs: [] },
  projectId: null,
  version: 1,
  publishedVersion: 1,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  updatedAt: "2026-11-16T00:00:00.000Z",
};
const model = {
  id: MODEL,
  name: "Revenue",
  definition: {
    version: 1 as const,
    datasets: [],
    relationships: [],
    dimensions: [],
    measures: [],
  },
  projectId: null,
  version: 1,
  publishedVersion: 1,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  updatedAt: "2026-11-16T00:00:00.000Z",
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  // jsdom has no matchMedia (the editors' SplitPane asks it).
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

async function mount(
  ui: React.ReactNode,
  query = "",
  locale: "en" | "de" = "en",
) {
  window.history.replaceState(null, "", `/workspaces/workspace/data${query}`);
  ({ unmount } = await mountI18n(ui, locale));
}

/** Opens the row menu of `name` and returns its Delete item. */
async function deleteItemOf(name: string) {
  await click(byRole("button", `Actions for ${name}`));
  for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
    await settle();
  return byRole("menuitem", "Delete");
}

describe("the delete action", () => {
  const initial = { sources: [], preparations: [preparation], models: [] };

  it("is in each row's menu for those who may delete, and confirms first (an alert dialog)", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    await mount(
      <DataWorkspace
        workspaceId="workspace"
        initial={initial}
        projects={[]}
        canDelete
      />,
      "?section=preparations",
    );
    const item = await deleteItemOf("Orders cleaned");
    expect(item.getAttribute("aria-disabled")).toBeNull();
    await click(item);
    const dialog = byRole(
      "alertdialog",
      "Delete the preparation “Orders cleaned”?",
    );
    expect(dialog.textContent).toContain("It can’t be undone.");
    // Cancel keeps it.
    await click(byRole("button", "Cancel", dialog));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is disabled with the reason for those who may not", async () => {
    await mount(
      <DataWorkspace workspaceId="workspace" initial={initial} projects={[]} />,
      "?section=preparations",
    );
    const item = await deleteItemOf("Orders cleaned");
    expect(item.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(
      item.getAttribute("aria-describedby")!.split(" ").at(-1)!,
    );
    expect(reason?.textContent).toContain("owners and admins");
  });

  it("is offered in an open model's editor, also of another project", async () => {
    await mount(
      <DataWorkspace
        workspaceId="workspace"
        initial={{ sources: [], preparations: [], models: [] }}
        projects={[]}
        openRecord={{ kind: "model", record: model }}
        canDelete
      />,
      `?section=models&model=${MODEL}`,
      "de",
    );
    // In the editor's "…" menu (the header's copy).
    await click(allByRole("button", "Weitere Aktionen")[0]!);
    expect(byRole("menuitem", "Löschen")).toBeTruthy();
  });

  it("names what still uses it when the server refuses", async () => {
    const usedBy = {
      preparations: [],
      models: [],
      dashboards: [{ id: BOARD, name: "Sales" }],
      storeTemplates: [],
      hidden: { preparations: 0, models: 0, dashboards: 0 },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "data_in_use", usedBy }), {
            status: 409,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    await mount(
      <DataWorkspace
        workspaceId="workspace"
        initial={initial}
        projects={[]}
        canDelete
      />,
      "?section=preparations",
    );
    await click(await deleteItemOf("Orders cleaned"));
    const dialog = byRole(
      "alertdialog",
      "Delete the preparation “Orders cleaned”?",
    );
    await click(byRole("button", "Delete", dialog));
    await settle(50);
    const alert = allByRole("alert").find((element) =>
      element.textContent?.includes("“Orders cleaned” is still used"),
    )!;
    expect(
      byRole("link", "Dashboard “Sales”", alert).getAttribute("href"),
    ).toBe(`/workspaces/workspace/dashboards/${BOARD}`);
    // The row stays; the alert goes when dismissed.
    expect(byRole("link", /^Orders cleaned/)).toBeTruthy();
    await click(byRole("button", "Dismiss", alert));
    await act(async () => {});
    expect(queryByRole("button", "Dismiss")).toBeNull();
  });
});

describe("what still uses an item", () => {
  const usedBy = {
    preparations: [{ id: PREP, name: "Orders cleaned" }],
    models: [{ id: MODEL, name: "Revenue" }],
    dashboards: [{ id: BOARD, name: "Sales" }],
    storeTemplates: [{ requestId: REQUEST, name: "My apps" }],
    hidden: { preparations: 0, models: 0, dashboards: 2 },
  };

  it("names every user, links dashboards and counts the hidden (en)", async () => {
    await mount(
      <DataInUseNotice workspaceId="w1" name="Base" usedBy={usedBy} />,
    );
    const alert = byRole("alert");
    expect(alert.textContent).toContain(
      "“Base” is still used, so it can’t be deleted.",
    );
    const items = allByRole("listitem", undefined, alert).map(
      (item) => item.textContent,
    );
    expect(items).toEqual([
      "Preparation “Orders cleaned”",
      "Model “Revenue”",
      "Dashboard “Sales”",
      "Template “My apps”",
      "2 more you can't open",
    ]);
    expect(
      byRole("link", "Dashboard “Sales”", alert).getAttribute("href"),
    ).toBe(`/workspaces/w1/dashboards/${BOARD}`);
  });

  it("names them in German", async () => {
    await mount(
      <DataInUseNotice workspaceId="w1" name="Basis" usedBy={usedBy} />,
      "",
      "de",
    );
    const text = byRole("alert").textContent;
    expect(text).toContain("„Basis“ wird noch verwendet");
    expect(text).toContain("Aufbereitung „Orders cleaned“");
    expect(text).toContain("Modell „Revenue“");
    expect(text).toContain("Vorlage „My apps“");
  });
});

describe("deleteDataItem", () => {
  it("sends DELETE and resolves on 204", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    await deleteDataItem("w1", "models", MODEL);
    expect(fetch).toHaveBeenCalledWith(
      `/v1/workspaces/w1/data/models/${MODEL}`,
      {
        method: "DELETE",
      },
    );
  });

  it("throws data_in_use with what uses the item", async () => {
    const usedBy = {
      preparations: [],
      models: [{ id: MODEL, name: "Revenue" }],
      dashboards: [],
      storeTemplates: [],
      hidden: { preparations: 0, models: 0, dashboards: 0 },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "data_in_use", usedBy }), {
            status: 409,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const failure = await deleteDataItem("w1", "preparations", PREP).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).code).toBe("data_in_use");
    expect((failure as ApiError).details.usedBy).toEqual(usedBy);
  });
});

describe("a refused delete", () => {
  it("reads 404 as already gone, 403 as not allowed, 409 with its users", () => {
    expect(deleteFailure(new ApiError(404, "data_model_not_found"))).toEqual({
      kind: "gone",
    });
    expect(deleteFailure(new ApiError(403, "forbidden"))).toEqual({
      kind: "forbidden",
    });
    const usedBy = {
      preparations: [],
      models: [],
      dashboards: [{ id: BOARD, name: "Sales" }],
      storeTemplates: [],
      hidden: { preparations: 0, models: 0, dashboards: 0 },
    };
    expect(deleteFailure(new ApiError(409, "data_in_use", { usedBy }))).toEqual(
      { kind: "inUse", usedBy },
    );
    expect(deleteFailure(new ApiError(409, "version_conflict"))).toEqual({
      kind: "busy",
    });
    expect(deleteFailure(new ApiError(503, "data_storage_failed"))).toEqual({
      kind: "other",
    });
    expect(deleteFailure(new TypeError("offline"))).toEqual({ kind: "other" });
  });

  it("says who may delete, in en and de", async () => {
    const { dataEn } = await import("@/messages/data/en");
    const { dataDe } = await import("@/messages/data/de");
    expect(dataEn.data.delete.forbidden).toContain("owners and admins");
    expect(dataDe.data.delete.forbidden).toContain("Inhaber und Admins");
    expect(dataEn.data.delete.busy).toContain("again in a moment");
    expect(dataDe.data.delete.busy).toContain("gleich noch einmal");
  });
});
