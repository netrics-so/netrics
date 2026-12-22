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
import { GetStarted } from "./(overview)/get-started";
import { OverviewScreensTable } from "./(overview)/overview-screens-table";
import { ConnectionStatusChip } from "@/components/data-area/connection-status-chip";
import { webTranslator } from "@/lib/i18n/catalogs";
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
      <GetStarted
        workspaceId="w"
        projectName="Mobile apps"
        exploreDemo
        hideable={false}
        focusAfterHide="overview-summary-first"
        steps={[
          {
            id: "source",
            done: false,
            next: false,
            href: "/s",
            disabledReason: null,
            chip: "demo",
          },
          {
            id: "dashboard",
            done: true,
            next: false,
            href: "/d",
            disabledReason: null,
            chip: null,
          },
          {
            id: "screen",
            done: false,
            next: true,
            href: "/p",
            disabledReason: null,
            chip: null,
          },
        ]}
      />
      <OverviewScreensTable
        workspaceId="w"
        rows={[
          {
            id: "s1",
            name: "Lobby TV",
            platform: "Apple TV",
            state: "offline",
            lastSeenAt: null,
            dashboard: null,
            drawing: null,
          },
        ]}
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
    // The Overview's Get started and its screens.
    expect(html).toContain("Get started");
    expect(html).toContain(
      "Mobile apps has no dashboard yet. Three steps to your first number on a screen.",
    );
    expect(html).toContain("Connect a source");
    expect(html).toContain("Demo data added");
    expect(html).toContain("Explore with demo data");
    expect(html).toContain("Create a dashboard");
    expect(html).toContain("Next step");
    expect(html).toContain("Screens and what they show");
    expect(html).toContain("No dashboard");
    // Pairing a screen: components/build/pairing-form.test.tsx.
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
    expect(html).toContain("Erste Schritte");
    expect(html).toContain(
      "Mobile apps hat noch kein Dashboard. Drei Schritte bis zu deiner ersten Zahl auf einem Bildschirm.",
    );
    expect(html).toContain("Quelle verbinden");
    expect(html).toContain("Demodaten hinzugefügt");
    expect(html).toContain("Mit Demodaten ausprobieren");
    expect(html).toContain("Dashboard erstellen");
    expect(html).toContain("Nächster Schritt");
    expect(html).toContain("Bildschirme und was sie zeigen");
    for (const english of [
      "Get started",
      "Next step",
      "Demo data added",
      "Explore with demo data",
      "Sync now",
      "Choose source",
      "Search connectors",
      "Private key",
    ]) {
      expect(html).not.toContain(english);
    }
  });
});

describe("the Overview's header line: the project and the role as text", () => {
  it("names the project and the role in each language", () => {
    for (const [locale, role, line, all] of [
      [
        "en",
        // A role as a name of its own, capitalised, as in Team's and
        // Settings' header lines (#1398).
        "Editor",
        "Mobile apps · Your role: Editor",
        "All projects · Your role: Editor",
      ],
      [
        "de",
        "Bearbeiter",
        "Mobile apps · Deine Rolle: Bearbeiter",
        "Alle Projekte · Deine Rolle: Bearbeiter",
      ],
    ] as const) {
      const t = webTranslator(locale, "workspace.home");
      expect(webTranslator(locale, "workspace.team.roleNames")("editor")).toBe(
        role,
      );
      expect(t("description", { project: "Mobile apps", role })).toBe(line);
      expect(t("descriptionAll", { role })).toBe(all);
    }
  });

  it("counts in words, in both languages", () => {
    const en = webTranslator("en", "workspace.home");
    const de = webTranslator("de", "workspace.home");
    expect(en("dashboards.title", { count: 0 })).toBe("No dashboards yet");
    expect(en("dashboards.title", { count: 1 })).toBe("1 dashboard");
    expect(de("dashboards.title", { count: 4 })).toBe("4 Dashboards");
    expect(en("screens.title", { online: "3", total: "5" })).toBe(
      "3 of 5 online",
    );
    expect(de("screens.title", { online: "3", total: "5" })).toBe(
      "3 von 5 online",
    );
    expect(
      en("attention.titleInProject", { count: 2, project: "Mobile apps" }),
    ).toBe("2 sources in Mobile apps need attention");
    expect(
      de("attention.titleInProject", { count: 1, project: "Mobile Apps" }),
    ).toBe("1 Quelle in Mobile Apps braucht Aufmerksamkeit");
  });
});
