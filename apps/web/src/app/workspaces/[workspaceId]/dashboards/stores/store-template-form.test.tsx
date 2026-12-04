import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  StoreTemplateOptions,
  StoreTemplatePlan,
} from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";
import { storeScopePath } from "@/lib/store-updates";

import {
  ScopeReview,
  StoreTemplateForm,
  wizardSuggestions,
} from "./store-template-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";
const OTHER = "00000000-0000-4000-8000-0000000000a3";
const options: StoreTemplateOptions = {
  connections: [
    {
      id: APPLE,
      name: "Apple team",
      connectorId: "app-store-connect",
      setupPending: false,
      apps: [{ id: "123", name: "Focus" }],
    },
    {
      id: PLAY,
      name: "Play account",
      connectorId: "google-play",
      setupPending: false,
      apps: [{ id: "com.focus", name: "Focus" }],
    },
    {
      id: OTHER,
      name: "Second Play",
      connectorId: "google-play",
      setupPending: false,
      apps: [],
    },
  ],
};
const checked = (html: string) =>
  [...html.matchAll(/<input[^>]*>/g)]
    .map((match) => match[0])
    .filter((input) => input.includes('checked=""'));

describe("store template form", () => {
  it("opens an install in edit mode with its connections", () => {
    const html = renderI18n(
      <StoreTemplateForm
        workspaceId={W}
        initialOptions={options}
        install={{
          requestId: REQUEST,
          name: "My apps",
          scope: {
            requestId: REQUEST,
            connections: [APPLE, PLAY],
            appScope: { connectionId: PLAY, appId: "com.focus" },
          },
        }}
      />,
    );
    // The install's connections and its app are chosen; the third is not.
    const inputs = checked(html);
    expect(inputs.filter((i) => i.includes('type="checkbox"'))).toHaveLength(2);
    expect(inputs.filter((i) => i.includes('type="radio"'))).toHaveLength(2);
    // No name field and no product links here: the install page links
    // products beside the form (StoreProductLinks, #783).
    expect(html).not.toContain("Dashboard name");
    expect(html).not.toContain("Link apps");
    expect(html).not.toContain(`href="/workspaces/${W}/data"`);
    expect(html).toContain("Review changes");
    expect(html).not.toContain("Loading store connections");
    expect(storeScopePath(W, REQUEST)).toBe(
      `/workspaces/${W}/dashboards/stores?install=${REQUEST}`,
    );
  });

  it("suggests apps on one website domain in the install wizard, whatever their names (#987)", () => {
    const app = (key: string, name: string, connectorId: string) => ({
      key,
      name,
      connectorId,
      domains: ["focus.app"],
    });
    const groups = wizardSuggestions(
      [
        app("a:1", "Focus Timer", "app-store-connect"),
        app("p:1", "Focus", "google-play"),
        { ...app("p:2", "Notes", "google-play"), domains: [] },
      ],
      new Set(),
      "en",
    );
    expect(groups.map((group) => group.map((entry) => entry.key))).toEqual([
      ["a:1", "p:1"],
    ]);
    // An app already in a group is not suggested again.
    expect(
      wizardSuggestions([app("a:1", "x", "ios")], new Set(["a:1"]), "en"),
    ).toEqual([]);
  });

  it("keeps the install's app choosable before its name is known", () => {
    const html = renderI18n(
      <StoreTemplateForm
        workspaceId={W}
        initialOptions={options}
        install={{
          requestId: REQUEST,
          name: "My apps",
          scope: {
            requestId: REQUEST,
            connections: [OTHER],
            appScope: { connectionId: OTHER, appId: "com.unknown" },
          },
        }}
      />,
    );
    expect(html).toContain("com.unknown");
    expect(
      checked(html).filter((i) => i.includes('type="radio"')),
    ).toHaveLength(2);
  });

  const plan: StoreTemplatePlan = {
    requestId: REQUEST,
    fromVersion: 1,
    toVersion: 1,
    basis: "a".repeat(64),
    summary: {
      measures: { added: 0, changed: 0, removed: 0 },
      steps: { added: 0, changed: 0, removed: 0 },
      widgets: { added: 0, changed: 0, removed: 0 },
      conflicts: 0,
      removals: 2,
    },
    records: [
      {
        key: `preparation:source:${OTHER}:downloads`,
        kind: "preparation",
        recordId: "00000000-0000-4000-8000-0000000000c1",
        name: "Downloads · Second Play",
        hasUnpublishedDraft: false,
        items: [
          {
            ref: `preparation:source:${OTHER}:downloads#step:raw`,
            change: "removed",
            outcome: "propose_removal",
            original: { type: "source" },
            current: { type: "source" },
          },
          {
            ref: `preparation:source:${OTHER}:downloads#step:calculate_app_key`,
            change: "removed",
            outcome: "propose_removal",
            original: { type: "calculate", name: "App" },
            current: { type: "calculate", name: "Mine" },
          },
        ],
      },
      {
        key: "model:downloads",
        kind: "model",
        recordId: "00000000-0000-4000-8000-0000000000c2",
        name: "My apps · Downloads",
        hasUnpublishedDraft: false,
        items: [
          {
            ref: "model:downloads#settings:datasets",
            change: "changed",
            outcome: "scope",
            original: ["ref:a"],
            current: ["ref:a"],
            next: ["ref:b"],
          },
        ],
      },
    ],
  };
  const review = (locale: "en" | "de", decided = false) =>
    renderI18n(
      <ScopeReview
        plan={plan}
        decisions={
          decided
            ? Object.fromEntries(
                plan.records[0]!.items.map((item) => [item.ref, "remove"]),
              )
            : {}
        }
        connections={["Apple team", "Play account"]}
        app={null}
        reloaded={false}
        pending={false}
        onDecide={() => {}}
        onEdit={() => {}}
        onApply={() => {}}
      />,
      locale,
    );

  it("shows the scope plan before applying", () => {
    const html = review("en");
    expect(html).toContain("What changes");
    expect(html).toContain("Apple team · Play account");
    expect(html).toContain("All apps in these connections");
    // One choice for the removed connection's preparation, never deleted.
    expect(html).toContain("Downloads · Second Play");
    expect(html).toContain("it is never deleted");
    // Remove and keep both detach: one acknowledgement for the record,
    // counted once.
    expect(html).not.toContain('type="radio"');
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(html).toContain("Detach (kept in Data &amp; measures)");
    expect(html).toContain("0 of 1 decided");
    expect(review("en", true)).toContain("1 of 1 decided");
    expect(html).not.toContain("Store name");
    // What follows from the apps is regenerated, not asked about.
    expect(html).toContain("1 part follows your app selection");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Apply as drafts/);
    expect(review("en", true)).not.toMatch(
      /<button[^>]*disabled=""[^>]*>Apply as drafts/,
    );
    // No template version summary for a change of apps.
    expect(html).not.toContain("No changes to measures");
  });

  it("shows the scope plan in German", () => {
    const html = review("de");
    expect(html).toContain("Was sich ändert");
    expect(html).toContain("Alle Apps dieser Verbindungen");
    expect(html).toContain("sie wird nie gelöscht");
    expect(html).toContain("Ablösen (bleibt unter Daten &amp; Kennzahlen)");
    expect(html).toContain("0 von 1 entschieden");
    expect(html).toContain("Als Entwürfe anwenden");
  });

  it("says when the apps are the ones the dashboard already uses (en, de)", () => {
    const unchanged = { ...plan, records: [] };
    for (const [locale, text] of [
      ["en", "These are the apps the dashboard already uses"],
      ["de", "Das sind die Apps, die das Dashboard schon nutzt"],
    ] as const) {
      const html = renderI18n(
        <ScopeReview
          plan={unchanged}
          decisions={{}}
          connections={["Apple team"]}
          app="Focus"
          reloaded={false}
          pending={false}
          onDecide={() => {}}
          onEdit={() => {}}
          onApply={() => {}}
        />,
        locale,
      );
      expect(html).toContain(text);
      expect(html).toContain("Focus");
      expect(html).not.toContain("Apply");
    }
  });
});

// A self-hosted instance on plain HTTP is not a secure context: no
// crypto.randomUUID, no crypto.subtle (#993).
describe("store template form on a plain-HTTP origin (#993)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const render = () =>
    renderI18n(<StoreTemplateForm workspaceId={W} initialOptions={options} />);

  it("opens a new install with only crypto.getRandomValues", () => {
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    expect(render()).toContain("Dashboard name");
  });

  it("opens a new install without any Web Crypto", () => {
    vi.stubGlobal("crypto", undefined);
    const random = vi.spyOn(Math, "random");
    expect(render()).toContain("Dashboard name");
    expect(random).toHaveBeenCalled();
  });
});
