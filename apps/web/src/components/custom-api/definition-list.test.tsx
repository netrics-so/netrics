// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomApiDefinitionSummary } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { registerLeaveCheck } from "@/lib/leave-check";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { RequestTimeProvider } from "@/lib/request-time";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { definitionFixture, summaryFixture } from "./definition-fixture";
import {
  CustomApiList,
  filterDefinitions,
  type CustomApiListProps,
} from "./definition-list";

const push = vi.fn();
const refresh = vi.fn();
const notify = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: () => {}, refresh }),
}));
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => notify,
}));

// The Custom APIs list (#807, plan Task 20), in English and German.

const en = customApiEn.customApi;
const SHOP = summaryFixture();
const UNUSED = summaryFixture({
  id: "44444444-4444-4444-8444-444444444444",
  name: "Billing API",
  currentVersion: 1,
  connectionCount: 0,
});
const OLD = summaryFixture({
  id: "55555555-5555-4555-8555-555555555555",
  name: "Legacy API",
  archivedAt: "2026-11-10T10:00:00.000Z",
  connectionCount: 1,
});

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  notify.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  window.history.replaceState(null, "", "/");
});

const EDITOR = { canCreate: true, canUpdate: true };
const VIEWER = { canCreate: false, canUpdate: false };

async function mount(
  props: Partial<CustomApiListProps> = {},
  query = "",
  locale: Locale = "en",
) {
  window.history.replaceState(null, "", `/workspaces/w/custom-apis${query}`);
  ({ unmount } = await mountI18n(
    <CustomApiList
      workspaceId="w"
      definitions={[SHOP, UNUSED, OLD]}
      access={EDITOR}
      createReason={null}
      projects={[]}
      {...props}
    />,
    locale,
  ));
}

const table = () => byRole("table", en.list.tableLabel);
/** The row links' names, in the table's order. */
const names = () =>
  allByRole("link", undefined, table()).map((link) => link.textContent);

/** Archive from Shop API's row menu, confirmed. */
async function archiveFromMenu() {
  const items = await openMenu("Shop API");
  await click(items.find((item) => item.textContent === en.menu.archive)!);
  await click(
    byRole(
      "button",
      en.menu.archive,
      byRole("alertdialog", "Archive Shop API?"),
    ),
  );
}

async function openMenu(name: string) {
  await click(byRole("button", `Actions for ${name}`));
  for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
    await settle();
  return allByRole("menuitem");
}

describe("the Custom APIs list", () => {
  it("lists the unarchived ones by name: the link, version, connections, and In use only where used", async () => {
    await mount();
    expect(names()).toEqual(["Billing API", "Shop API"]);
    expect(byRole("link", "Shop API", table()).getAttribute("href")).toBe(
      `/workspaces/w/custom-apis/${SHOP.id}`,
    );
    const rows = allByRole("row", undefined, table()).slice(1);
    const shop = rows.find((row) => hasText("Shop API", row))!;
    const billing = rows.find((row) => hasText("Billing API", row))!;
    expect(hasText("v3", shop)).toBe(true);
    expect(hasText(en.list.status.inUse, shop)).toBe(true);
    expect(hasText(en.list.status.inUse, billing)).toBe(false);
    expect(hasText(en.list.status.archived, billing)).toBe(false);
    expect(hasText("Legacy API")).toBe(false);
  });

  it("Show archived brings archived ones back with their chip, and writes the URL in place", async () => {
    await mount();
    const toggle = byRole("switch", en.list.showArchived);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await click(toggle);
    expect(names()).toEqual(["Billing API", "Legacy API", "Shop API"]);
    const legacy = allByRole("row", undefined, table()).find((row) =>
      hasText("Legacy API", row),
    )!;
    expect(hasText(en.list.status.archived, legacy)).toBe(true);
    expect(window.location.search).toBe("?archived=1");
    expect(push).not.toHaveBeenCalled();
  });

  it("the list with no definitions shows the empty state with Build (hidden without connections:create)", async () => {
    await mount({ definitions: [] });
    expect(hasText(en.list.emptyTitle)).toBe(true);
    const builds = allByRole("link", en.list.build);
    // The header's and the empty state's.
    expect(builds.length).toBeGreaterThanOrEqual(2);
    expect(queryByRole("search", en.list.toolbarLabel)).toBeNull();
    await unmount!();
    unmount = null;
    await mount({
      definitions: [],
      access: VIEWER,
      createReason: en.reasons.cannotCreate,
    });
    expect(hasText(en.list.emptyTitle)).toBe(true);
    expect(queryByRole("link", en.list.build)).toBeNull();
    // The header's Build stays, disabled with the reason.
    // (Twice: the header's and the pinned bar's.)
    for (const build of allByRole("button", en.list.build)) {
      expect(build.getAttribute("aria-disabled")).toBe("true");
      expect(accessibleDescription(build)).toContain(en.reasons.cannotCreate);
    }
  });

  it("a search that matches nothing says so apart from no definitions, and Clear filters shows all", async () => {
    await mount({}, "?q=zzz");
    expect(hasText(en.list.filteredTitle)).toBe(true);
    expect(hasText(en.list.emptyTitle)).toBe(false);
    await click(byRole("button", en.list.clearFilters));
    // Back to the defaults: archived ones stay hidden.
    expect(names()).toEqual(["Billing API", "Shop API"]);
    expect(window.location.search).toBe("");
  });

  it("only archived ones: none match until they are shown; Clear filters shows them", async () => {
    await mount({ definitions: [OLD] });
    expect(hasText(en.list.filteredTitle)).toBe(true);
    await click(byRole("button", en.list.clearFilters));
    expect(names()).toEqual(["Legacy API"]);
    expect(window.location.search).toBe("?archived=1");
  });

  it("each row's menu: Open, Connect, Export, Restore a version, Archive", async () => {
    await mount();
    const items = await openMenu("Shop API");
    expect(items.map((item) => item.textContent)).toEqual([
      en.menu.open,
      en.menu.connect,
      en.menu.export,
      en.menu.restoreVersion,
      en.menu.archive,
    ]);
    expect(
      items.every((item) => item.getAttribute("aria-disabled") !== "true"),
    ).toBe(true);
  });

  it("a viewer's row menu keeps the actions, disabled with the reason; a single version cannot be restored", async () => {
    await mount({ access: VIEWER, createReason: en.reasons.cannotCreate });
    let items = await openMenu("Shop API");
    const byName = (name: string) =>
      items.find((item) => item.textContent === name)!;
    for (const [name, reason] of [
      [en.menu.connect, en.reasons.cannotCreate],
      [en.menu.restoreVersion, en.reasons.cannotUpdate],
      [en.menu.archive, en.reasons.cannotUpdate],
    ] as const) {
      expect(byName(name).getAttribute("aria-disabled")).toBe("true");
      expect(accessibleDescription(byName(name))).toContain(reason);
    }
    expect(byName(en.menu.export).getAttribute("aria-disabled")).toBeNull();
    await unmount!();
    unmount = null;
    await mount();
    items = await openMenu("Billing API");
    expect(
      accessibleDescription(
        items.find((item) => item.textContent === en.menu.restoreVersion)!,
      ),
    ).toContain(en.reasons.oneVersion);
  });

  it("Archive asks first, then archives once, tells it and refreshes", async () => {
    const fetch = vi.fn(
      async (..._args: unknown[]) =>
        new Response(
          JSON.stringify({
            definition: definitionFixture(
              {},
              { archivedAt: "2026-11-22T10:00:00.000Z" },
            ),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetch);
    await mount();
    const archiveItem = async () =>
      (await openMenu("Shop API")).find(
        (item) => item.textContent === en.menu.archive,
      )!;
    await click(await archiveItem());
    let dialog = byRole("alertdialog", "Archive Shop API?");
    await click(byRole("button", "Cancel", dialog));
    expect(fetch).not.toHaveBeenCalled();
    await click(await archiveItem());
    dialog = byRole("alertdialog", "Archive Shop API?");
    const confirm = byRole("button", en.menu.archive, dialog);
    // A double click on the confirmation sends once.
    await act(async () => {
      confirm.click();
      confirm.click();
    });
    await settle();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]).toEqual([
      `/v1/workspaces/w/custom-api/definitions/${SHOP.id}/archive`,
      expect.objectContaining({ method: "POST" }),
    ]);
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Shop API is archived.",
    });
    expect(refresh).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("a refused archive says why and does not refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    await mount();
    const items = await openMenu("Shop API");
    await click(items.find((item) => item.textContent === en.menu.archive)!);
    await click(
      byRole(
        "button",
        en.menu.archive,
        byRole("alertdialog", "Archive Shop API?"),
      ),
    );
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "error" }),
    );
    expect(refresh).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  // These register a check of their own: they prove that Archive consults
  // the page's leave checks, not that the builder registers one (the
  // legacy builder does not yet; Task 21).
  it("Archive consults the page's leave checks once: Stay archives nothing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const ask = vi.fn(async () => false);
    const left = vi.fn();
    const remove = registerLeaveCheck({ dirty: () => true, ask, left });
    try {
      await mount();
      await archiveFromMenu();
      expect(ask).toHaveBeenCalledOnce();
      expect(fetch).not.toHaveBeenCalled();
      expect(left).not.toHaveBeenCalled();
    } finally {
      remove();
      vi.unstubAllGlobals();
    }
  });

  it("after Leave, a refused archive keeps the page's guards armed; an archive that went through announces the leave", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            definition: definitionFixture(
              {},
              { archivedAt: "2026-11-22T10:00:00.000Z" },
            ),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    const ask = vi.fn(async () => true);
    const left = vi.fn();
    const remove = registerLeaveCheck({ dirty: () => true, ask, left });
    try {
      await mount();
      await archiveFromMenu();
      expect(fetch).toHaveBeenCalledOnce();
      expect(left).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      await archiveFromMenu();
      expect(ask).toHaveBeenCalledTimes(2);
      expect(left).toHaveBeenCalledOnce();
      expect(refresh).toHaveBeenCalledOnce();
    } finally {
      remove();
      vi.unstubAllGlobals();
    }
  });

  it("speaks German", async () => {
    await mount({}, "", "de");
    const de = customApiDe.customApi;
    expect(byRole("table", de.list.tableLabel)).not.toBeNull();
    expect(byRole("switch", de.list.showArchived)).not.toBeNull();
    expect(hasText(de.list.columns.updated)).toBe(true);
    expect(hasText(de.list.status.inUse)).toBe(true);
  });
});

describe("restoring an archived custom API (#1189)", () => {
  const restored = () =>
    new Response(
      JSON.stringify({
        definition: definitionFixture({}, { archivedAt: null }),
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  it("an archived row's menu has Restore where Archive sits", async () => {
    await mount({}, "?archived=1");
    const items = await openMenu("Legacy API");
    expect(items.map((item) => item.textContent)).toEqual([
      en.menu.open,
      en.menu.connect,
      en.menu.export,
      en.menu.restoreVersion,
      en.menu.restore,
    ]);
    const restore = items.at(-1)!;
    expect(restore.getAttribute("aria-disabled")).toBeNull();
    await unmount!();
    unmount = null;
    // An active one keeps Archive and has no Restore.
    await mount();
    expect(
      (await openMenu("Shop API")).map((item) => item.textContent),
    ).not.toContain(en.menu.restore);
  });

  it("Restore asks nothing, restores once, tells it and refreshes", async () => {
    const fetch = vi.fn(async (..._args: unknown[]) => restored());
    vi.stubGlobal("fetch", fetch);
    await mount({}, "?archived=1");
    const items = await openMenu("Legacy API");
    const restore = items.find((item) => item.textContent === en.menu.restore)!;
    await act(async () => {
      restore.click();
      restore.click();
    });
    await settle();
    expect(queryByRole("alertdialog")).toBeNull();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]).toEqual([
      `/v1/workspaces/w/custom-api/definitions/${OLD.id}/unarchive`,
      expect.objectContaining({ method: "POST" }),
    ]);
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Legacy API is restored.",
    });
    expect(refresh).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it("a refused restore (the definition limit) says why and does not refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: "custom_api_definition_limit" }),
            { status: 409, headers: { "content-type": "application/json" } },
          ),
      ),
    );
    await mount({}, "?archived=1");
    const items = await openMenu("Legacy API");
    await click(items.find((item) => item.textContent === en.menu.restore)!);
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: apiErrorsEn.apiErrors.custom_api_definition_limit,
    });
    expect(refresh).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("a viewer sees Restore from archive disabled with its own reason (#1197)", async () => {
    await mount(
      { access: VIEWER, createReason: en.reasons.cannotCreate },
      "?archived=1",
    );
    const restore = (await openMenu("Legacy API")).find(
      (item) => item.textContent === "Restore from archive",
    )!;
    expect(restore.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(restore)).toBe(
      "Your role cannot restore custom APIs from the archive.",
    );
  });

  it("speaks German", async () => {
    await mount({}, "?archived=1", "de");
    const de = customApiDe.customApi;
    await click(byRole("button", "Aktionen für Legacy API"));
    for (let i = 0; i < 20 && !document.querySelector('[role="menu"]'); i++)
      await settle();
    expect(allByRole("menuitem").map((item) => item.textContent)).toContain(
      de.menu.restore,
    );
    expect(de.menu.restore).toBe("Aus dem Archiv wiederherstellen");
    expect(de.reasons.cannotRestore).toBe(
      "Deine Rolle kann eigene APIs nicht aus dem Archiv wiederherstellen.",
    );
  });
});

describe("Updated says the same words on the server and in the browser (#1140)", () => {
  it("says how long ago for the request time before hydration, the whole time in its title", () => {
    const html = renderI18n(
      <RequestTimeProvider now={Date.parse("2026-11-21T12:00:00.000Z")}>
        <CustomApiList
          workspaceId="w"
          definitions={[SHOP]}
          access={EDITOR}
          createReason={null}
          projects={[]}
        />
      </RequestTimeProvider>,
    );
    expect(html).toContain(
      '<time dateTime="2026-11-21T09:00:00.000Z" title="Nov 21, 2026, 9:00',
    );
    expect(html).toMatch(/>3 hours ago<\/time>/);
  });
});

describe("filterDefinitions", () => {
  const rows: CustomApiDefinitionSummary[] = [SHOP, UNUSED, OLD];
  it("matches the name however it is written, archived ones only when asked", () => {
    expect(
      filterDefinitions(rows, { search: "SHOP", archived: false }).map(
        (row) => row.name,
      ),
    ).toEqual(["Shop API"]);
    expect(
      filterDefinitions(rows, { search: "", archived: false }),
    ).toHaveLength(2);
    expect(
      filterDefinitions(rows, { search: "", archived: true }),
    ).toHaveLength(3);
  });
});

describe("drafts in the Custom APIs list (#1188)", () => {
  const DRAFT_ROW = summaryFixture({
    id: "66666666-6666-4666-8666-666666666666",
    name: "Half-built API",
    status: "draft",
    currentVersion: 0,
    connectionCount: 0,
  });

  it("marks a draft, opens it in the builder and offers Continue and Delete draft", async () => {
    await mount({ definitions: [SHOP, DRAFT_ROW] });
    expect(names()).toEqual(["Half-built API", "Shop API"]);
    const row = allByRole("row", undefined, table()).find((each) =>
      hasText("Half-built API", each),
    )!;
    expect(hasText(en.list.status.draft, row)).toBe(true);
    expect(hasText("v0", row)).toBe(false);
    expect(byRole("link", "Half-built API", table()).getAttribute("href")).toBe(
      `/workspaces/w/custom-apis/new?resume=${DRAFT_ROW.id}`,
    );
    const items = await openMenu("Half-built API");
    expect(items.map((item) => item.textContent)).toEqual([
      en.menu.continueDraft,
      en.menu.deleteDraft,
    ]);
  });

  it("Delete draft asks first, deletes once, tells it and refreshes", async () => {
    const fetch = vi.fn(
      async (..._args: unknown[]) => new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetch);
    await mount({ definitions: [DRAFT_ROW] });
    const item = async () =>
      (await openMenu("Half-built API")).find(
        (each) => each.textContent === en.menu.deleteDraft,
      )!;
    await click(await item());
    let dialog = byRole("alertdialog", "Delete the draft Half-built API?");
    await click(byRole("button", "Cancel", dialog));
    expect(fetch).not.toHaveBeenCalled();
    await click(await item());
    dialog = byRole("alertdialog", "Delete the draft Half-built API?");
    await click(byRole("button", en.menu.deleteDraft, dialog));
    await settle();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]![0]).toBe(
      `/v1/workspaces/w/custom-api/definitions/${DRAFT_ROW.id}/draft`,
    );
    expect((fetch.mock.calls[0]![1] as RequestInit).method).toBe("DELETE");
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "success",
        title: "The draft Half-built API is deleted.",
      }),
    );
    expect(refresh).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("a viewer sees why a draft cannot be continued or deleted", async () => {
    await mount({ definitions: [DRAFT_ROW], access: VIEWER });
    const items = await openMenu("Half-built API");
    for (const item of items)
      expect(accessibleDescription(item)).toContain(en.reasons.cannotCreate);
  });
});
