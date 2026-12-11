// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
  DiscoveredResource,
  StoredConnectionPreviewResponse,
} from "@netrics/contracts";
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

import { StoreConnectionSettings } from "./store-connection-settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const preview = vi.fn();
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  previewStoredConnection: (...args: unknown[]) => preview(...args),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// A store connection's own card on Settings (plan Task 18): its settings
// once (the name is General's), Advanced settings in a Disclosure, "Check
// access and find apps" and the save as real buttons with their states,
// the apps to collect for 0 and 500 apps, and a failed check in the
// viewer's language.

const CONNECTOR = {
  id: "app-store-connect",
  name: "App Store Connect",
  configSchema: {
    type: "object",
    properties: {
      vendorNumber: { type: "string", title: "Vendor number" },
      ratingStorefront: { type: "string", title: "Rating storefront" },
      extraAppIds: { type: "string", title: "Extra app IDs" },
    },
    required: ["vendorNumber"],
  },
  authStrategies: [],
} as unknown as ConnectorCatalogEntry;

const CONNECTION = {
  id: "c",
  name: "App Store sales",
  connectorId: "app-store-connect",
  config: { vendorNumber: "85000000", ratingStorefront: "us" },
  setupPending: false,
  state: { authState: "ok" },
} as unknown as ConnectionDetail;

const apps = (count: number): DiscoveredResource[] =>
  Array.from({ length: count }, (_, index) => ({
    id: String(1000 + index),
    name: `App ${index + 1}`,
    kind: "app",
  })) as DiscoveredResource[];

const answer = (
  resources: DiscoveredResource[],
  selection: string[] | null = null,
): StoredConnectionPreviewResponse =>
  ({
    check: { ok: true },
    resources,
    selection,
  }) as StoredConnectionPreviewResponse;

const en = workspaceEn.connections.apps;
const de = workspaceDe.connections.apps;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  preview.mockReset();
  update.mockReset();
  document.body.innerHTML = "";
});

async function mount(locale: Locale = "en", mode: "edit" | "finish" = "edit") {
  ({ unmount } = await mountI18n(
    <StoreConnectionSettings
      workspaceId="w"
      connection={CONNECTION}
      connector={CONNECTOR}
      mode={mode}
    />,
    locale,
  ));
  await settle();
}

describe("StoreConnectionSettings", () => {
  it("holds the connector's settings once: no name (General's), Advanced settings in a Disclosure", async () => {
    await mount();
    expect(queryByRole("textbox", en.name)).toBeNull();
    expect((byLabel(/^Vendor number/) as HTMLInputElement).value).toBe(
      "85000000",
    );
    const advanced = byRole("button", en.advanced);
    expect(advanced.tagName).toBe("SUMMARY");
    expect(advanced.closest("details")?.getAttribute("data-slot")).toBe(
      "disclosure",
    );
    expect(hasText("Extra app IDs", advanced.closest("details")!)).toBe(true);
  });

  it("finishing a setup asks for the name too (there is no General yet)", async () => {
    await mount("en", "finish");
    expect((byLabel(en.name) as HTMLInputElement).value).toBe(
      "App Store sales",
    );
  });

  it("check and save are real buttons: save waits for a passed check, with its reason; both show their pending state", async () => {
    let resolve: (value: StoredConnectionPreviewResponse) => void = () => {};
    preview.mockReturnValue(
      new Promise<StoredConnectionPreviewResponse>((done) => (resolve = done)),
    );
    await mount();
    const save = byRole("button", en.save);
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(save)).toContain(en.checkFirst);
    await click(byRole("button", en.check));
    // Pending: the check button is busy.
    expect(byRole("button", en.check).getAttribute("aria-busy")).toBe("true");
    resolve(answer(apps(2)));
    await settle();
    expect(hasText(en.accessOk)).toBe(true);
    expect(hasText("2 apps found.")).toBe(true);
    const ready = byRole("button", en.save);
    expect(ready.getAttribute("aria-disabled")).toBeNull();
    update.mockResolvedValue({ connection: CONNECTION });
    await click(ready);
    await settle();
    expect(update).toHaveBeenCalledWith("w", "c", {
      config: { vendorNumber: "85000000", ratingStorefront: "us" },
      resources: null,
    });
  });

  it("an app list of 0 and of 500 entries", async () => {
    preview.mockResolvedValueOnce(answer([]));
    await mount();
    await click(byRole("button", en.check));
    await settle();
    // 0: said in the result, and the picker shows its empty state when
    // apps are chosen one by one.
    expect(hasText(en.empty, byRole("status"))).toBe(true);
    await click(byRole("radio", en.choose));
    const picker = document.querySelector("[data-app-picker]")!;
    const empty = picker.querySelector('[data-slot="empty-state"]');
    expect(empty?.textContent).toContain(en.empty);
    expect(queryByRole("list", en.listLabel)).toBeNull();

    // 500: chosen apps are searched and paged, 50 at a time.
    preview.mockResolvedValueOnce(
      answer(
        apps(500),
        apps(500).map((app) => app.id),
      ),
    );
    await unmount?.();
    document.body.innerHTML = "";
    await mount();
    await click(byRole("button", en.check));
    await settle();
    const list = byRole("list", en.listLabel);
    expect(allByRole("checkbox", undefined, list)).toHaveLength(50);
    expect(hasText("Page 1 of 10")).toBe(true);
    expect(byRole("searchbox", en.search)).toBeTruthy();
  });

  it("a required setting left empty is said at its field, with the focus there, and nothing is asked", async () => {
    ({ unmount } = await mountI18n(
      <StoreConnectionSettings
        workspaceId="w"
        connection={{ ...CONNECTION, config: { ratingStorefront: "de" } }}
        connector={CONNECTOR}
      />,
      "en",
    ));
    await settle();
    await click(byRole("button", en.check));
    await settle();
    expect(preview).not.toHaveBeenCalled();
    const vendor = byLabel(/^Vendor number/) as HTMLInputElement;
    expect(vendor.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(vendor)).toContain(
      "Vendor number is required to check access.",
    );
    expect(document.activeElement).toBe(vendor);
    // No advice about the key: the cause is the setting.
    expect(queryByRole("alert")?.textContent ?? "").not.toContain(
      en.checkFailedDescription,
    );
    // The other typed value stays.
    expect((byLabel(/^Rating storefront/) as HTMLInputElement).value).toBe(
      "de",
    );
  });

  it("a server answer that names a setting is shown at that field, not as advice about the key", async () => {
    preview.mockRejectedValue(
      new ApiError(400, 'missing required config property "vendorNumber"'),
    );
    await mount();
    await click(byRole("button", en.check));
    await settle();
    const vendor = byLabel(/^Vendor number/) as HTMLInputElement;
    expect(vendor.getAttribute("aria-invalid")).toBe("true");
    expect(vendor.value).toBe("85000000");
    expect(hasText(en.checkFailedDescription)).toBe(false);
    expect(document.activeElement).toBe(vendor);
  });

  it("a server answer naming an Advanced setting opens the section, which stays open while the value is fixed; in German the server's English is marked", async () => {
    const play = {
      ...CONNECTOR,
      id: "google-play",
      configSchema: {
        type: "object",
        properties: {
          reportBucket: { type: "string", title: "Report URI" },
          ratingStorefront: { type: "string", title: "Rating storefront" },
          packageNames: { type: "string", title: "Package names" },
        },
      },
    } as unknown as ConnectorCatalogEntry;
    preview.mockRejectedValue(
      new ApiError(400, 'unknown package in "packageNames": com.example'),
    );
    ({ unmount } = await mountI18n(
      <StoreConnectionSettings
        workspaceId="w"
        connection={{
          ...CONNECTION,
          connectorId: "google-play",
          config: { reportBucket: "gs://pubsite_prod_rev_1" },
        }}
        connector={play}
      />,
      "de",
    ));
    await settle();
    await click(byRole("button", de.check));
    await settle();
    const packages = byLabel(/^Package names/) as HTMLInputElement;
    const section = packages.closest("details")!;
    expect(section.open).toBe(true);
    expect(document.activeElement).toBe(packages);
    const error = packages
      .closest('[data-slot="field"]')!
      .querySelector('[data-slot="field-error"]')!;
    expect(error.querySelector('[lang="en"]')?.textContent).toBe(
      'unknown package in "packageNames": com.example',
    );
    // Fixing the value clears the error, never the open section.
    await typeInto(packages, "com.example.app");
    await settle();
    expect(packages.getAttribute("aria-invalid")).toBeNull();
    expect(section.open).toBe(true);
    expect(document.activeElement).toBe(packages);
  });

  it("an Advanced section opened by hand stays open through a field error elsewhere", async () => {
    ({ unmount } = await mountI18n(
      <StoreConnectionSettings
        workspaceId="w"
        connection={{ ...CONNECTION, config: {} }}
        connector={CONNECTOR}
      />,
      "en",
    ));
    await settle();
    const section = byRole("button", en.advanced).closest("details")!;
    section.open = true;
    await click(byRole("button", en.check));
    await settle();
    expect(byLabel(/^Vendor number/).getAttribute("aria-invalid")).toBe("true");
    await typeInto(byLabel(/^Vendor number/), "85000000");
    await settle();
    expect(section.open).toBe(true);
  });

  it("a refusal without words repeats nothing: no detail line, nothing marked English", async () => {
    preview.mockResolvedValue({
      check: { ok: false },
      resources: [],
      selection: null,
    });
    await mount("de");
    await click(byRole("button", de.check));
    await settle();
    const alert = byRole("alert");
    expect(alert.querySelectorAll("p")).toHaveLength(2);
    expect(alert.querySelector('[lang="en"]')).toBeNull();
  });

  it("a failed check says what failed and what to do, then the server's words", async () => {
    preview.mockRejectedValue(
      new ApiError(
        500,
        "malformed or unsupported credential envelope; re-enter the connection credentials",
      ),
    );
    await mount();
    await click(byRole("button", en.check));
    await settle();
    const alert = byRole("alert");
    expect(hasText(en.checkFailedTitle, alert)).toBe(true);
    expect(hasText(en.checkFailedDescription, alert)).toBe(true);
    expect(hasText("malformed or unsupported", alert)).toBe(true);
    expect(byRole("button", en.save).getAttribute("aria-disabled")).toBe(
      "true",
    );
  });

  it("a refused check is said in the viewer's language, in German too", async () => {
    preview.mockResolvedValue({
      check: { ok: false, message: "Access denied by the provider" },
      resources: [],
      selection: null,
    });
    await mount("de");
    await click(byRole("button", de.check));
    await settle();
    const alert = byRole("alert");
    expect(hasText(de.accessFailed, alert)).toBe(true);
    expect(hasText(de.accessFailedDescription, alert)).toBe(true);
    expect(alert.querySelector('[lang="en"]')?.textContent).toBe(
      "Access denied by the provider",
    );
    expect(hasText(en.check)).toBe(false);
  });
});
