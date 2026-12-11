// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionDetail, DiscoveredResource } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { SearchConsoleSettings } from "./search-console-settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const resources = vi.fn();
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listConnectionResources: (...args: unknown[]) => resources(...args),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// Search Console's own card on Settings (plan Task 18): the property as
// cards (search when long, at most 50 at once, an empty state for none),
// the breakdown and rows per day, no name (General's), and a list that
// could not be loaded in the viewer's language with "Try again".

const CONNECTION = {
  id: "c",
  name: "Search performance",
  connectorId: "google-search-console",
  config: {},
  setupPending: false,
  state: { authState: "ok" },
} as unknown as ConnectionDetail;

const property = (index: number): DiscoveredResource =>
  ({
    id: `sc-domain:site${index}.example`,
    name: `sc-domain:site${index}.example`,
    kind: "property",
    metadata: { permissionLevel: "siteOwner" },
  }) as DiscoveredResource;

const en = workspaceEn.connections.searchConsole;
const de = workspaceDe.connections.searchConsole;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  resources.mockReset();
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <SearchConsoleSettings
      workspaceId="w"
      connection={CONNECTION}
      connectorName="Google Search Console"
      mode="edit"
    />,
    locale,
  ));
  await settle();
}

describe("SearchConsoleSettings", () => {
  it("chooses a property as a card and saves it; the name is not here", async () => {
    resources.mockResolvedValue({ resources: [property(1), property(2)] });
    update.mockResolvedValue({ connection: CONNECTION });
    await mount();
    expect(queryByRole("textbox", "Name")).toBeNull();
    const group = byRole("radiogroup", en.property);
    expect(allByRole("radio", undefined, group)).toHaveLength(2);
    await click(allByRole("radio", undefined, group)[1]!);
    await click(byRole("button", en.saveChanges));
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      config: { siteUrl: "sc-domain:site2.example", dimensions: "none" },
    });
  });

  it("a property list of 0 and of 500 entries", async () => {
    resources.mockResolvedValueOnce({ resources: [] });
    await mount();
    // 0: an empty state that says what to do.
    expect(hasText(en.noPropertiesTitle)).toBe(true);
    expect(queryByRole("radiogroup")).toBeNull();
    await unmount?.();
    document.body.innerHTML = "";

    resources.mockResolvedValueOnce({
      resources: Array.from({ length: 500 }, (_, index) => property(index)),
    });
    await mount();
    // 500: a search field, at most 50 cards at once, the count told.
    const group = byRole("radiogroup", en.property);
    expect(allByRole("radio", undefined, group)).toHaveLength(50);
    expect(hasText("Showing the first 50 of 500.")).toBe(true);
    await typeInto(byRole("searchbox", en.searchProperties), "site499.");
    await settle();
    expect(
      allByRole("radio", undefined, byRole("radiogroup", en.property)),
    ).toHaveLength(1);
    expect(hasText("1 of 500")).toBe(true);
  });

  it("a list that could not be loaded says what failed and what to do, then the server's words; Try again loads it", async () => {
    resources.mockRejectedValueOnce(
      new ApiError(
        500,
        "malformed or unsupported credential envelope; re-enter the connection credentials",
      ),
    );
    await mount();
    expect(hasText(en.loadFailed)).toBe(true);
    expect(hasText(en.loadFailedDescription)).toBe(true);
    expect(hasText("malformed or unsupported credential envelope")).toBe(true);
    // Nothing to choose from: Save waits, and says why.
    const save = byRole("button", en.saveChanges);
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(save)).toContain(en.loadFirst);
    resources.mockResolvedValueOnce({ resources: [property(1)] });
    await click(byRole("button", "Try again"));
    await settle();
    expect(hasText(en.loadFailed)).toBe(false);
    expect(byRole("radiogroup", en.property)).toBeTruthy();
  });

  it("is German, with the server's English marked as English", async () => {
    resources.mockRejectedValue(new ApiError(500, "envelope unreadable"));
    await mount("de");
    expect(hasText(de.loadFailed)).toBe(true);
    expect(hasText(de.loadFailedDescription)).toBe(true);
    expect(
      document.querySelector('[data-slot="banner"] [lang="en"]')?.textContent,
    ).toBe("envelope unreadable");
    expect(byLabel(/^Seite$/)).toBeTruthy();
  });
});
