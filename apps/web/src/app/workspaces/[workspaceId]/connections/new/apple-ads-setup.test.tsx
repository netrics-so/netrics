// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  ConnectorCatalogEntry,
  DiscoveredResource,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { signedKeyStrategyOf } from "@/lib/signed-key";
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

import { ConnectionActions } from "../[connectionId]/connection-actions";
import { SignedKeyPanel } from "../[connectionId]/signed-key-panel";
import { AppleAdsSetup } from "./apple-ads-setup";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
}));
const preview = vi.fn();
const create = vi.fn();
const generate = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  previewConnection: (...args: unknown[]) => preview(...args),
  createConnections: (...args: unknown[]) => create(...args),
  generateKeyPair: (...args: unknown[]) => generate(...args),
}));

// The guided Apple Ads setup (#375; plan Task 18): the API user, the key
// pair, the IDs and the check with Apple, then the ad accounts in a
// table; one primary action at a time; a typed key asks before the page
// is left; a refused or unanswered check says what to do. And the
// connection page's key states, in English and German.

const text = (key: string, label: string) => ({
  key,
  label,
  description: `The ${key} shown under Account Settings → API.`,
  input: "text" as const,
  secret: false,
  maxBytes: 80,
});

const APPLE_ADS: ConnectorCatalogEntry = {
  id: "apple-ads",
  name: "Apple Ads",
  version: "0.1.0",
  description: "Spend and installs.",
  metricsCount: 6,
  category: "ads",
  brandColor: "#0d84ff",
  metrics: [{ key: "apple_ads.spend", name: "Ad spend" }],
  minRefreshIntervalSeconds: 21600,
  supportsBackfill: true,
  configSchema: { type: "object", properties: {} },
  authStrategies: [
    {
      strategy: "signed-key",
      provider: "apple-ads",
      providerName: "Apple Ads",
      generatedKeyPair: true,
      fields: [
        text("clientId", "Client ID"),
        text("teamId", "Team ID"),
        text("keyId", "Key ID"),
        {
          key: "privateKey",
          label: "Private key",
          description: "PEM.",
          input: "file",
          secret: true,
          maxBytes: 4096,
        },
      ],
      setup: {
        steps: ["One.", "Two.", "Three.", "Four."],
        url: "https://ads.apple.com/",
      },
    },
  ],
  available: true,
  unavailable: null,
};
const strategy = signedKeyStrategyOf(APPLE_ADS)!;
const PENDING = "11111111-1111-4111-8111-111111111111";

const account = (
  id: string,
  name: string,
  selectable = true,
): DiscoveredResource =>
  ({
    id,
    name,
    kind: "ad_account",
    metadata: {
      selectable,
      currency: "USD",
      timeZone: "America/Los_Angeles",
      productFeatures: selectable ? ["APP_STORE"] : ["BUSINESS_BRAND_MANUAL"],
    },
  }) as DiscoveredResource;

const en = workspaceEn.connections.appleAds;
const de = workspaceDe.connections.appleAds;
const ids = { clientId: "SEARCHADS.abc", teamId: "SEARCHADS.abc", keyId: "k1" };

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  for (const mock of [preview, create, generate, push]) mock.mockReset();
  document.body.innerHTML = "";
});

async function mount(locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <AppleAdsSetup workspaceId="w" connector={APPLE_ADS} strategy={strategy} />,
    locale,
  ));
  await settle();
}

/** A generated key pair and the three IDs, as a user fills them in. */
async function fillKey(locale: Locale = "en") {
  generate.mockResolvedValue({
    pendingKeyId: PENDING,
    publicKey: "-----BEGIN PUBLIC KEY-----\nMFkw\n-----END PUBLIC KEY-----",
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  });
  const keys =
    locale === "de"
      ? workspaceDe.connections.signedKey
      : workspaceEn.connections.signedKey;
  await click(byRole("button", keys.keyPair.generate));
  await settle();
  const labels =
    locale === "de"
      ? { clientId: "Client-ID", teamId: "Team-ID", keyId: "Schlüssel-ID" }
      : { clientId: "Client ID", teamId: "Team ID", keyId: "Key ID" };
  for (const [key, value] of Object.entries(ids))
    await typeInto(byLabel(labels[key as keyof typeof labels]), value);
}

const check = (locale: Locale = "en") =>
  byRole("button", (locale === "de" ? de : en).checkKey);

describe("AppleAdsSetup", () => {
  it("walks through four numbered steps in one card, in English", async () => {
    await mount();
    expect(byRole("heading", en.title).tagName).toBe("H2");
    for (const step of [
      `1. ${en.step1Title}`,
      `2. ${en.step2Title}`,
      `3. ${en.step3Title}`,
    ])
      expect(byRole("heading", step).tagName).toBe("H3");
    expect(queryByRole("heading", `4. ${en.step4Title}`)).toBeNull();
    expect(hasText("API Account Read Only")).toBe(true);
    expect(hasText("Generate API Client")).toBe(true);
    // Before any listing, the check is the step's primary action.
    expect(check().getAttribute("data-variant")).toBe("primary");
    expect(queryByRole("table")).toBeNull();
  });

  it("lists the ad accounts in a table; the first selectable one is ticked; Create becomes the primary", async () => {
    preview.mockResolvedValue({
      check: { ok: true },
      resources: [
        account("1", "Example Apps US"),
        account("2", "Maps only", false),
        account("3", "Example Apps EU"),
      ],
    });
    create.mockResolvedValue({
      connections: [{ id: "new-1" }, { id: "new-2" }],
    });
    await mount();
    await fillKey();
    await click(check());
    await settle();
    expect(preview).toHaveBeenCalledWith("w", {
      connectorId: "apple-ads",
      config: {},
      credentials: ids,
      pendingKeyId: PENDING,
    });
    expect(byRole("heading", `4. ${en.step4Title}`).tagName).toBe("H3");
    const table = byRole("table", en.accountsLabel);
    expect(allByRole("checkbox", undefined, table)).toHaveLength(3);
    expect(byLabel("Example Apps US").getAttribute("aria-checked")).toBe(
      "true",
    );
    // A row that cannot be ticked says why, as its checkbox's description.
    const maps = byLabel("Maps only");
    expect(maps.hasAttribute("data-disabled")).toBe(true);
    expect(accessibleDescription(maps)).toContain(en.notSelectableMaps);
    // One primary action at a time: Create now, Check steps back.
    expect(check().getAttribute("data-variant")).toBe("secondary");
    const createButton = byRole("button", "Create connection");
    expect(createButton.getAttribute("data-variant")).toBe("primary");
    await click(byLabel("Example Apps EU"));
    await click(byRole("button", "Create 2 connections"));
    await settle();
    expect(create).toHaveBeenCalledWith("w", {
      connectorId: "apple-ads",
      credentials: ids,
      pendingKeyId: PENDING,
      connections: [
        expect.objectContaining({ name: "Apple Ads · Example Apps US" }),
        expect.objectContaining({ name: "Apple Ads · Example Apps EU" }),
      ],
    });
    expect(push).toHaveBeenCalledWith("/workspaces/w/sources");
  });

  it("Create waits for a ticked account, with the reason", async () => {
    preview.mockResolvedValue({
      check: { ok: true },
      resources: [account("1", "Example Apps US")],
    });
    await mount();
    await fillKey();
    await click(check());
    await settle();
    await click(byLabel("Example Apps US"));
    const createButton = byRole("button", "Create connection");
    expect(createButton.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(createButton)).toContain(en.selectAccount);
    await click(createButton);
    expect(create).not.toHaveBeenCalled();
  });

  it("a generated key or typed IDs ask before the page is left", async () => {
    await mount();
    expect(await confirmLeave()).toBe(true);
    await fillKey();
    const leaving = confirmLeave();
    await settle();
    await click(byRole("button", "Stay"));
    expect(await leaving).toBe(false);
  });

  it("a refused key says so and what to check, then Apple's words; the form stays", async () => {
    preview.mockResolvedValue({
      check: { ok: false, message: "invalid_client from Apple Ads" },
      resources: [],
    });
    await mount();
    await fillKey();
    await click(check());
    await settle();
    const alert = byRole("alert");
    expect(hasText(en.checkFailed, alert)).toBe(true);
    expect(hasText(en.checkFailedDescription, alert)).toBe(true);
    expect(hasText("invalid_client from Apple Ads", alert)).toBe(true);
    expect((byLabel("Key ID") as HTMLInputElement).value).toBe("k1");
    expect(queryByRole("table")).toBeNull();
  });

  it("an unanswered check is not called a refusal", async () => {
    preview.mockRejectedValue(new ApiError(503, "service_unavailable"));
    await mount();
    await fillKey();
    await click(check());
    await settle();
    const alert = byRole("alert");
    expect(hasText(en.checkErrorTitle, alert)).toBe(true);
    expect(hasText(en.checkErrorDescription, alert)).toBe(true);
    expect(hasText(en.checkFailed, alert)).toBe(false);
  });

  it("is German throughout, with Apple's English marked as English", async () => {
    preview.mockResolvedValue({
      check: { ok: false, message: "invalid_client from Apple Ads" },
      resources: [],
    });
    await mount("de");
    for (const step of [
      `1. ${de.step1Title}`,
      `2. ${de.step2Title}`,
      `3. ${de.step3Title}`,
    ])
      expect(byRole("heading", step)).toBeTruthy();
    expect(hasText("API-Client generieren")).toBe(true);
    await fillKey("de");
    await click(check("de"));
    await settle();
    const alert = byRole("alert");
    expect(hasText(de.checkFailed, alert)).toBe(true);
    expect(hasText(de.checkFailedDescription, alert)).toBe(true);
    expect(alert.querySelector('[lang="en"]')?.textContent).toBe(
      "invalid_client from Apple Ads",
    );
    expect(hasText(en.checkKey)).toBe(false);
  });
});

describe("an Apple Ads connection's key on its page (#375)", () => {
  async function mountPage(locale: Locale) {
    ({ unmount } = await mountI18n(
      <>
        <SignedKeyPanel
          workspaceId="w"
          connectionId="c"
          strategy={strategy}
          signedKey={{
            provider: "apple-ads",
            fields: [{ key: "keyId", label: "Key ID", value: "a273d0d3-4d9e" }],
            sharedWith: [{ id: PENDING, name: "EU" }],
          }}
          hasCredentials
          authFailed
          canUpdate
        />
        <ConnectionActions
          workspaceId="w"
          connectionId="c"
          connectionName="US"
          oauthProvider={null}
          signedKey={{
            provider: "apple-ads",
            providerName: "Apple Ads",
            revokeUrl: "https://ads.apple.com/",
            keyId: "a273d0d3-4d9e",
            sharedWith: ["EU"],
          }}
          canDelete
        />
      </>,
      locale,
    ));
    await settle();
  }

  it.each([
    ["en", en.setUpNewKey, "The same key also reads “EU”"],
    ["de", de.setUpNewKey, "Derselbe Schlüssel liest auch „EU“"],
  ] as const)(
    "a refused key is set up anew, and the shared key is named (%s)",
    async (locale, action, shared) => {
      await mountPage(locale);
      expect(byRole("button", action)).toBeTruthy();
      expect(hasText(shared)).toBe(true);
      // The generic "upload a key" copy is not used for Apple Ads.
      expect(hasText("Upload a new Apple Ads key")).toBe(false);
    },
  );
});
