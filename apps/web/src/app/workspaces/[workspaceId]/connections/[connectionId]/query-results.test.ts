import { describe, expect, it } from "vitest";

import { connectionQueryResults } from "./query-results";

const plain = {
  oauthProvider: "google",
  customApiVersion: null,
  setupPending: false,
};

describe("connectionQueryResults", () => {
  it("is nothing without a result in the query", () => {
    expect(connectionQueryResults({}, plain, "en")).toEqual({
      notices: [],
      banners: [],
      reconnectFailure: null,
    });
  });

  it("tells a reconnect once, and keeps an OAuth failure as a banner", () => {
    const ok = connectionQueryResults({ oauth: "reauthorized" }, plain, "en");
    expect(ok.notices).toEqual([
      expect.objectContaining({
        param: "oauth",
        value: "reauthorized",
        kind: "success",
        title: "Google reconnected",
      }),
    ]);
    expect(ok.banners).toEqual([]);

    const failed = connectionQueryResults({ oauth: "denied" }, plain, "de");
    expect(failed.notices).toEqual([]);
    expect(failed.banners).toEqual([
      expect.objectContaining({
        param: "oauth",
        tone: "error",
        title: "Nicht mit Google verbunden",
      }),
    ]);
  });

  it("ignores an outcome it does not know", () => {
    expect(connectionQueryResults({ oauth: "<script>" }, plain, "en")).toEqual({
      notices: [],
      banners: [],
      reconnectFailure: null,
    });
  });

  it("tells a finished setup, only once it is finished", () => {
    expect(
      connectionQueryResults({ setup: "finished" }, plain, "en").notices,
    ).toEqual([
      expect.objectContaining({
        param: "setup",
        value: "finished",
        title: "Setup finished",
      }),
    ]);
    expect(
      connectionQueryResults(
        { setup: "finished" },
        { ...plain, setupPending: true },
        "en",
      ).notices,
    ).toEqual([]);
  });

  it("tells a custom API update with the version it uses now, not the URL's", () => {
    const result = connectionQueryResults(
      { updated: "99" },
      { ...plain, customApiVersion: 3 },
      "en",
    );
    expect(result.notices).toEqual([
      expect.objectContaining({
        param: "updated",
        title: "Update done",
        detail: "The connection uses version 3 now.",
      }),
    ]);
    expect(
      connectionQueryResults({ updated: "2" }, plain, "en").notices,
    ).toEqual([]);
  });

  it("with the reconnect banner showing, a failed return goes into that banner: no notice, no second banner", () => {
    const result = connectionQueryResults(
      { oauth: "denied" },
      { ...plain, reconnectBanner: true },
      "en",
    );
    expect(result.banners).toEqual([]);
    expect(result.notices).toEqual([]);
    expect(result.reconnectFailure).toEqual({
      param: "oauth",
      title: "Not connected to Google",
      detail:
        "You cancelled at Google, so nothing was changed. Start again whenever you are ready.",
      dismissLabel: "Dismiss",
    });
    // Without the reconnect banner, it stays its own banner.
    expect(
      connectionQueryResults({ oauth: "denied" }, plain, "en").reconnectFailure,
    ).toBeNull();
  });
});
