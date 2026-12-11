// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  DiscoveredResource,
  SharedKeyResourcesResponse,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { appleAdsAccountConfig } from "@/lib/apple-ads";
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

import { AddAdAccountPanel } from "./add-ad-account-panel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const list = vi.fn();
const create = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listSharedKeyResources: (...args: unknown[]) => list(...args),
  createSharedKeyConnections: (...args: unknown[]) => create(...args),
}));

// "Add another ad account" on an Apple Ads connection's Settings (#395,
// plan Task 18): one Card; the ad accounts the stored key reads in a
// table, where connected ones cannot be ticked; 0 and 500 accounts; a
// failed listing in the viewer's language.

const EU = {
  id: "4100000002",
  name: "Example Apps EU",
  currency: "EUR",
  timeZone: "Europe/Berlin",
  selectable: true,
  unselectable: null,
};

function account(
  id: string,
  name: string,
  selectable = true,
): DiscoveredResource {
  return {
    id,
    name,
    kind: "ad_account",
    metadata: {
      selectable,
      currency: "EUR",
      timeZone: "Europe/Berlin",
      productFeatures: selectable ? ["APP_STORE"] : [],
    },
  } as DiscoveredResource;
}

function listing(
  resources: DiscoveredResource[],
  connected: SharedKeyResourcesResponse["connected"] = [],
): SharedKeyResourcesResponse {
  return {
    check: { ok: true },
    resources,
    connected,
  } as SharedKeyResourcesResponse;
}

const en = workspaceEn.connections.appleAds;
const de = workspaceDe.connections.appleAds;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  list.mockReset();
  create.mockReset();
  document.body.innerHTML = "";
});

async function mount(locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <AddAdAccountPanel workspaceId="w" connectionId="c" />,
    locale,
  ));
  await settle();
}

const card = () => document.getElementById("add-ad-account")!;

async function listAccounts(locale: Locale = "en") {
  const t = locale === "de" ? de : en;
  await click(byRole("button", t.addAccountButton));
  await settle();
}

describe("AddAdAccountPanel", () => {
  it("is one Card: its title and intro, and the one action before anything is listed", async () => {
    await mount();
    expect(card().tagName).toBe("SECTION");
    expect(card().getAttribute("data-slot")).toBe("card");
    expect(byRole("heading", en.addAccountTitle, card()).tagName).toBe("H2");
    expect(hasText("which stays on the server", card())).toBe(true);
    expect(byRole("button", en.addAccountButton)).toBeTruthy();
    expect(queryByRole("table")).toBeNull();
  });

  it("lists the ad accounts in a table; a connected one cannot be ticked, an open one is added", async () => {
    list.mockResolvedValue(
      listing(
        [
          account("4100000001", "Example Apps US"),
          account(EU.id, EU.name),
          account("4100000003", "Maps only", false),
        ],
        [
          {
            resourceId: "4100000001",
            connectionId: "other",
            connectionName: "Apple Ads · US",
          },
        ],
      ),
    );
    create.mockResolvedValue({
      connections: [{ id: "new-1", name: "Apple Ads · Example Apps EU" }],
    });
    await mount();
    await listAccounts();
    const table = byRole("table", en.accountsLabel);
    expect(table).toBeTruthy();
    const us = byLabel("Example Apps US");
    expect(us.hasAttribute("data-disabled")).toBe(true);
    expect(hasText("Connected already as Apple Ads · US", table)).toBe(true);
    expect(byRole("link", "Open Apple Ads · US").getAttribute("href")).toBe(
      "/workspaces/w/connections/other",
    );
    // Nothing ticked: Add is disabled, with its reason.
    const add = byRole("button", /Add 1 connection/);
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(add)).toContain(en.selectAccount);
    await click(byLabel(EU.name));
    expect(byLabel(EU.name).getAttribute("aria-checked")).toBe("true");
    const ready = byRole("button", /Add 1 connection/);
    expect(ready.getAttribute("aria-disabled")).toBeNull();
    await click(ready);
    await settle();
    expect(create).toHaveBeenCalledWith("w", "c", {
      connections: [
        {
          name: "Apple Ads · Example Apps EU",
          config: appleAdsAccountConfig(EU),
        },
      ],
    });
    expect(byRole("link", "Apple Ads · Example Apps EU")).toBeTruthy();
    expect(queryByRole("table")).toBeNull();
  });

  it("an account list of 0 and of 500 entries", async () => {
    list.mockResolvedValueOnce(listing([]));
    await mount();
    await listAccounts();
    // 0: the table's empty state says what to do.
    expect(hasText(en.noAccounts, card())).toBe(true);
    expect(queryByRole("searchbox")).toBeNull();
    await click(byRole("button", "Cancel"));

    // 500: a search field, at most 50 rows at once, the count told.
    list.mockResolvedValueOnce(
      listing(
        Array.from({ length: 500 }, (_, index) =>
          account(String(5000000000 + index), `Account ${index + 1}`),
        ),
      ),
    );
    await listAccounts();
    const table = byRole("table", en.accountsLabel);
    expect(allByRole("checkbox", undefined, table)).toHaveLength(50);
    expect(hasText("Showing the first 50 of 500.", card())).toBe(true);
    await typeInto(byRole("searchbox", en.searchAccounts), "Account 499");
    await settle();
    expect(
      allByRole("checkbox", undefined, byRole("table", en.accountsLabel)),
    ).toHaveLength(1);
    expect(hasText("1 of 500", card())).toBe(true);
    await typeInto(byRole("searchbox", en.searchAccounts), "nothing like it");
    await settle();
    expect(hasText(en.noMatch, card())).toBe(true);
  });

  it("a failed listing says what failed and what to do, then the server's words", async () => {
    list.mockRejectedValue(
      new ApiError(
        500,
        "malformed or unsupported credential envelope; re-enter the connection credentials",
      ),
    );
    await mount();
    await listAccounts();
    const alert = byRole("alert");
    expect(hasText(en.listFailed, alert)).toBe(true);
    expect(hasText(en.listFailedDescription, alert)).toBe(true);
    expect(hasText("malformed or unsupported credential envelope", alert)).toBe(
      true,
    );
    // The action stays, to try again.
    expect(byRole("button", en.addAccountButton)).toBeTruthy();
  });

  it("is German throughout, with the server's English marked as English", async () => {
    list.mockRejectedValue(new ApiError(500, "credential envelope unreadable"));
    await mount("de");
    expect(byRole("heading", de.addAccountTitle)).toBeTruthy();
    await listAccounts("de");
    const alert = byRole("alert");
    expect(hasText(de.listFailed, alert)).toBe(true);
    expect(hasText(de.listFailedDescription, alert)).toBe(true);
    expect(alert.querySelector('[lang="en"]')?.textContent).toBe(
      "credential envelope unreadable",
    );
    expect(hasText(en.addAccountButton)).toBe(false);
  });
});
