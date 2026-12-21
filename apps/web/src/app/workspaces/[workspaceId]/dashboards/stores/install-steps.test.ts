import { describe, expect, it } from "vitest";

import {
  STORE_INSTALL_STEPS,
  installErrorPlace,
  missingItems,
  pageOfApps,
  resolveStoreStep,
  storeStepHref,
  wizardSuggestions,
} from "./install-steps";

const filled = { sources: 2, scopeChosen: true, installed: false };

describe("resolveStoreStep (Review Focus 4)", () => {
  it("step=review with no source resolves to sources", () => {
    expect(resolveStoreStep("review", { ...filled, sources: 0 })).toBe(
      "sources",
    );
  });

  it("step=nope → sources", () => {
    expect(resolveStoreStep("nope", filled)).toBe("sources");
    expect(resolveStoreStep(undefined, filled)).toBe("sources");
  });

  it("step=done before the install → review", () => {
    expect(resolveStoreStep("done", filled)).toBe("review");
  });

  it("never resolves ahead of what is filled in", () => {
    // Sources chosen, the scope not confirmed yet: Scope at most.
    const unconfirmed = { ...filled, scopeChosen: false };
    expect(resolveStoreStep("scope", unconfirmed)).toBe("scope");
    expect(resolveStoreStep("products", unconfirmed)).toBe("scope");
    expect(resolveStoreStep("review", unconfirmed)).toBe("scope");
    expect(resolveStoreStep("done", unconfirmed)).toBe("scope");
    expect(resolveStoreStep("scope", { ...unconfirmed, sources: 0 })).toBe(
      "sources",
    );
    // Everything filled in: each step as asked.
    for (const step of ["sources", "scope", "products", "review"] as const)
      expect(resolveStoreStep(step, filled)).toBe(step);
  });

  it("is done once installed, whatever is asked", () => {
    for (const step of [...STORE_INSTALL_STEPS, "nope", undefined])
      expect(resolveStoreStep(step, { ...filled, installed: true })).toBe(
        "done",
      );
  });
});

describe("storeStepHref", () => {
  it("writes the step and keeps the preselected source", () => {
    expect(storeStepHref("/w/dashboards/stores", "scope", null)).toBe(
      "/w/dashboards/stores?step=scope",
    );
    expect(storeStepHref("/w/dashboards/stores", "review", "c 1")).toBe(
      "/w/dashboards/stores?step=review&connection=c+1",
    );
  });
});

describe("wizardSuggestions (moved from store-template-form)", () => {
  const app = (key: string, name: string, connectorId: string) => ({
    key,
    name,
    connectorId,
    domains: ["focus.app"],
  });

  it("suggests apps on one website domain in the install wizard, whatever their names (#987)", () => {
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
  });

  it("does not suggest an app already in a group", () => {
    expect(
      wizardSuggestions([app("a:1", "x", "ios")], new Set(["a:1"]), "en"),
    ).toEqual([]);
  });
});

describe("missingItems", () => {
  const group = (id: string, name: string, keys: string[]) => ({
    id,
    name,
    keys,
  });

  it("names a blank name and each unfinished product link, in step order", () => {
    expect(
      missingItems({
        name: "  ",
        groups: [
          group("g1", "Focus", ["a:1", "p:1"]),
          group("g2", "", ["a:2"]),
          group("g3", "Timer", []),
        ],
      }),
    ).toEqual([
      { kind: "name", step: "sources" },
      { kind: "groupName", step: "products", groupId: "g2", index: 2 },
      { kind: "groupApps", step: "products", groupId: "g3", index: 3 },
    ]);
  });

  it("names a link that shares an app with an earlier one", () => {
    expect(
      missingItems({
        name: "Apps",
        groups: [
          group("g1", "Focus", ["a:1"]),
          group("g2", "Two", ["a:1", "p:1"]),
        ],
      }),
    ).toEqual([
      { kind: "groupShared", step: "products", groupId: "g2", index: 2 },
    ]);
  });

  it("is empty when everything is filled in", () => {
    expect(
      missingItems({ name: "Apps", groups: [group("g1", "Focus", ["a:1"])] }),
    ).toEqual([]);
  });
});

describe("installErrorPlace", () => {
  it("puts an error the server ties to a choice at that choice's step", () => {
    expect(installErrorPlace("connection_setup_pending")).toEqual({
      step: "sources",
      field: "sources",
    });
    expect(installErrorPlace("connection_not_found")).toEqual({
      step: "sources",
      field: "sources",
    });
    expect(installErrorPlace("store_scope_invalid")).toEqual({
      step: "scope",
      field: "scope",
    });
    expect(installErrorPlace("store_mapping_duplicate")).toEqual({
      step: "products",
      field: "products",
    });
  });

  it("keeps any other failure on the review", () => {
    expect(installErrorPlace("data_operation_failed")).toBeNull();
    expect(installErrorPlace("forbidden")).toBeNull();
  });
});

describe("pageOfApps", () => {
  const apps = Array.from({ length: 120 }, (_, n) => ({
    key: `a:${n}`,
    name: n === 7 ? "Größe" : `App ${n}`,
    appId: `id${n}`,
    account: n % 2 ? "Play account" : "Apple team",
  }));

  it("shows a page of 50, then more, of the apps the search finds", () => {
    expect(pageOfApps(apps, "", 1)).toMatchObject({ total: 120 });
    expect(pageOfApps(apps, "", 1).shown).toHaveLength(50);
    expect(pageOfApps(apps, "", 3).shown).toHaveLength(120);
    // By name, id or account, folded.
    expect(pageOfApps(apps, "grosse", 1).shown.map((app) => app.key)).toEqual([
      "a:7",
    ]);
    // id11 and id110 to id119.
    expect(pageOfApps(apps, "id11", 1).total).toBe(11);
    expect(pageOfApps(apps, "play", 1).total).toBe(60);
  });
});
