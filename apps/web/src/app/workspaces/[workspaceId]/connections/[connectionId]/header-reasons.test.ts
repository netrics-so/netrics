import { describe, expect, it } from "vitest";

import { canReloadHistory, editReason, headerReasons } from "./header-reasons";

const editor = {
  canUpdate: true,
  canDelete: true,
  setupPending: false,
  needsReconnect: false,
  oauthProvider: null,
  customApi: false,
};

describe("headerReasons", () => {
  it("has no reason where Sync now and Reload history work", () => {
    expect(headerReasons(editor, "en")).toEqual({
      sync: null,
      reloadHistory: null,
      remove: null,
    });
  });

  it("names the provider of a bundled OAuth connection that needs reconnecting", () => {
    const reasons = headerReasons(
      {
        ...editor,
        needsReconnect: true,
        oauthProvider: "google",
      },
      "en",
    );
    expect(reasons.sync).toBe("Reconnect Google first: syncing waits for it.");
    expect(reasons.reloadHistory).toBe(reasons.sync);
    expect(
      headerReasons(
        {
          ...editor,
          needsReconnect: true,
          oauthProvider: "google",
        },
        "de",
      ).sync,
    ).toBe("Verbinde zuerst Google neu: Die Synchronisierung wartet darauf.");
  });

  it("asks a custom API to sign in again, never naming a provider", () => {
    for (const oauthProvider of ["custom", null]) {
      const en = headerReasons(
        {
          ...editor,
          needsReconnect: true,
          oauthProvider,
          customApi: true,
        },
        "en",
      );
      expect(en.sync).toBe("Sign in again first: syncing waits for it.");
      expect(en.reloadHistory).toBe(en.sync);
      expect(
        headerReasons(
          {
            ...editor,
            needsReconnect: true,
            oauthProvider,
            customApi: true,
          },
          "de",
        ).sync,
      ).toBe(
        "Melde dich zuerst erneut an: Die Synchronisierung wartet darauf.",
      );
    }
  });

  it("without an OAuth grant, asks to repair the sign-in, never naming a provider", () => {
    const reasons = headerReasons({ ...editor, needsReconnect: true }, "en");
    expect(reasons.sync).toBe(
      "Repair the sign-in first: syncing waits for it.",
    );
    expect(reasons.sync).not.toContain("Google");
  });

  it("says an unfinished setup comes first, for every kind", () => {
    for (const kind of [
      { oauthProvider: "google", customApi: false },
      { oauthProvider: null, customApi: true },
      { oauthProvider: null, customApi: false },
    ])
      expect(
        headerReasons(
          {
            ...editor,
            ...kind,
            setupPending: true,
          },
          "en",
        ).sync,
      ).toBe("Finish the setup first: nothing syncs until then.");
  });

  it("gives a role that cannot change or remove sources its reason", () => {
    const viewer = headerReasons(
      {
        ...editor,
        canUpdate: false,
        canDelete: false,
      },
      "en",
    );
    expect(viewer.sync).toBe(
      "Your role cannot change sources. Ask a workspace owner, admin or editor.",
    );
    expect(viewer.reloadHistory).toBe(viewer.sync);
    expect(viewer.remove).toBe(
      "Your role cannot remove sources. Ask a workspace owner or admin.",
    );
  });

  it("decides whether Reload history can run: no reason exactly when an editor may reload", () => {
    for (const canUpdate of [true, false])
      for (const setupPending of [true, false])
        for (const needsReconnect of [true, false])
          for (const customApi of [true, false]) {
            const input = {
              ...editor,
              canUpdate,
              setupPending,
              needsReconnect,
              customApi,
            };
            expect(headerReasons(input, "en").reloadHistory === null).toBe(
              canReloadHistory(input, true),
            );
            expect(canReloadHistory(input, false)).toBe(false);
          }
  });
});

describe("editReason (the Datasets and Sync tabs' settings)", () => {
  it("blocks a role that cannot change sources, and an unfinished setup", () => {
    expect(editReason({ canUpdate: true, setupPending: false }, "en")).toBe(
      null,
    );
    expect(editReason({ canUpdate: false, setupPending: false }, "en")).toBe(
      headerReasons({ ...editor, canUpdate: false }, "en").sync,
    );
    expect(editReason({ canUpdate: true, setupPending: true }, "de")).toBe(
      headerReasons({ ...editor, setupPending: true }, "de").sync,
    );
  });

  it("does not wait for a sign-in to be repaired", () => {
    // Only the sync waits; datasets, retention and the interval apply
    // once it runs again.
    expect(editReason({ canUpdate: true, setupPending: false }, "en")).toBe(
      null,
    );
    expect(
      headerReasons({ ...editor, needsReconnect: true }, "en").sync,
    ).not.toBe(null);
  });
});
