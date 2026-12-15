import { describe, expect, it, vi } from "vitest";

import type { ConnectorCatalogEntry } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ConfigFields } from "./connections/config-fields";
import { ConnectOAuthButton } from "./connections/connect-oauth-button";
import { NewConnectionWizard } from "./connections/new/new-connection-wizard";
import { SignedKeyFields } from "./connections/signed-key-fields";
import { ConnectionActions } from "./connections/[connectionId]/connection-actions";
import {
  SyncNowButton,
  SyncNowProvider,
} from "./connections/[connectionId]/sync-now";
import { ConnectionStatusChip } from "@/components/data-area/connection-status-chip";
import { ApproveDeviceForm } from "@/app/(site)/devices/approve/approve-form";
import { renderI18n } from "@/lib/i18n/test-render";
import { signedKeyStrategyOf } from "@/lib/signed-key";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/workspaces/w/connections/new",
  useSearchParams: () => new URLSearchParams(),
}));

const CONNECTORS: ConnectorCatalogEntry[] = [
  {
    id: "demo",
    name: "Demo",
    version: "0.1.0",
    description: "Sample numbers.",
    metricsCount: 3,
    category: "other",
    brandColor: null,
    metrics: [{ key: "demo.visitors", name: "Visitors" }],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: true,
    configSchema: { type: "object", properties: {} },
    authStrategies: [{ strategy: "none" }],
    available: true,
    unavailable: null,
  },
  {
    id: "google-search-console",
    name: "Google Search Console",
    version: "0.1.0",
    description: "Clicks and impressions.",
    metricsCount: 1,
    category: "seo",
    brandColor: "#4285f4",
    metrics: [{ key: "gsc.clicks", name: "Clicks" }],
    minRefreshIntervalSeconds: 300,
    supportsBackfill: false,
    configSchema: { type: "object", properties: {} },
    authStrategies: [{ strategy: "oauth2", provider: "google", scopes: ["s"] }],
    available: false,
    unavailable: {
      reason: "oauth_provider_not_configured",
      provider: "google",
    },
  },
] as ConnectorCatalogEntry[];

const ASC = signedKeyStrategyOf({
  authStrategies: [
    {
      strategy: "signed-key",
      provider: "app-store-connect",
      providerName: "App Store Connect",
      fields: [
        {
          key: "issuerId",
          label: "Issuer ID",
          description: "Above the list of team keys.",
          input: "text",
          secret: false,
          maxBytes: 64,
        },
        {
          key: "privateKey",
          label: "Private key",
          description: "The .p8 file.",
          input: "file",
          secret: true,
          maxBytes: 4096,
        },
      ],
    },
  ],
} as never)!;

function render(locale: Locale) {
  return renderI18n(
    <>
      <ConnectionStatusChip
        health="needs_reauthorization"
        connectorName="Demo"
      />
      <NewConnectionWizard workspaceId="w" connectors={CONNECTORS} />
      <ConnectionActions
        workspaceId="w"
        connectionId="c"
        connectionName="Demo"
        oauthProvider="google"
        canDelete
      />
      <SyncNowProvider
        workspaceId="w"
        connectionId="c"
        connectionName="Demo"
        disabledReason={null}
      >
        <SyncNowButton />
      </SyncNowProvider>
      <ConnectOAuthButton
        workspaceId="w"
        connectorId="google-search-console"
        provider="google"
        connectionId="c"
        returnPath="/"
        offerAccountChange
      />
      <ConfigFields
        fields={[
          { key: "flag", label: "Flag", type: "boolean", required: false },
        ]}
        values={{}}
        onChange={() => {}}
      />
      <SignedKeyFields strategy={ASC} values={{}} onChange={() => {}} />
      <ApproveDeviceForm
        initialCode=""
        workspaces={[{ id: "w", name: "Acme", dashboards: [] }]}
      />
    </>,
    locale,
  );
}

describe("workspace, connections and devices", () => {
  it("render in English", () => {
    const html = render("en");
    expect(html).toContain("Needs reconnect");
    // Add source's first step (plan Task 19).
    expect(html).toContain("Choose source");
    expect(html).toContain("Step 1 of 4");
    expect(html).toContain("Search connectors");
    expect(html).toContain("Needs Google sign-in set up by an administrator");
    expect(html).toContain("Sync now");
    expect(html).toContain("Disconnect");
    expect(html).toContain("Reconnect Google");
    expect(html).toContain("Use a different Google account");
    // The field's label, with the quiet "optional" marker (Field).
    expect(html).toMatch(/>Flag <span[^>]*>optional<\/span><\/label>/);
    expect(html).toContain("Private key");
    expect(html).toContain("Code on the TV");
    // A screen's settings (#276) are the screen flyout's:
    // screens/screen-flyout.test.tsx.
  });

  it("render in German", () => {
    const html = render("de");
    expect(html).toContain("Neu verbinden");
    expect(html).toContain("Quelle wählen");
    expect(html).toContain("Schritt 1 von 4");
    expect(html).toContain("Connectoren durchsuchen");
    expect(html).toContain(
      "Die Anmeldung mit Google muss erst ein Administrator einrichten",
    );
    expect(html).toContain("Jetzt synchronisieren");
    expect(html).toContain("Trennen");
    expect(html).toContain("Google neu verbinden");
    expect(html).toContain("Anderes Google-Konto verwenden");
    // The field's label, with the quiet "optional" marker (Field).
    expect(html).toMatch(/>Flag <span[^>]*>optional<\/span><\/label>/);
    // Yes/No are the options of a Select, which open in a popup: covered
    // in config-fields.test.tsx.
    expect(html).toContain("Privater Schlüssel");
    expect(html).toContain("Code auf dem TV");
    expect(html).toContain("TV verbinden");
    for (const english of [
      "Sync now",
      "Choose source",
      "Search connectors",
      "Private key",
      "Connect TV",
    ]) {
      expect(html).not.toContain(english);
    }
  });
});
