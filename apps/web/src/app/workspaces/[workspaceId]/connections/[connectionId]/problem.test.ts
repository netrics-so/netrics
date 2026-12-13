import { describe, expect, it } from "vitest";

import { connectionProblem, outageFacts } from "./problem";

const none = {
  setupPending: false,
  authState: "ok",
  customApiUpdate: false,
  historyNote: null,
} as const;

describe("connectionProblem", () => {
  it("is null when nothing needs attention", () => {
    expect(connectionProblem(none)).toBeNull();
  });

  it("names each problem on its own", () => {
    expect(connectionProblem({ ...none, setupPending: true })).toBe("setup");
    expect(
      connectionProblem({ ...none, authState: "needs_reauthorization" }),
    ).toBe("reconnect");
    expect(connectionProblem({ ...none, authState: "auth_failed" })).toBe(
      "auth-failed",
    );
    expect(connectionProblem({ ...none, customApiUpdate: true })).toBe(
      "update-available",
    );
    expect(connectionProblem({ ...none, historyNote: "loading" })).toBe(
      "history",
    );
  });

  it("picks setup over reconnect over auth-failed over update over history", () => {
    const all = {
      setupPending: true,
      authState: "needs_reauthorization",
      customApiUpdate: true,
      historyNote: "failed",
    };
    expect(connectionProblem(all)).toBe("setup");
    expect(connectionProblem({ ...all, setupPending: false })).toBe(
      "reconnect",
    );
    expect(
      connectionProblem({
        ...all,
        setupPending: false,
        authState: "auth_failed",
      }),
    ).toBe("auth-failed");
    expect(
      connectionProblem({ ...all, setupPending: false, authState: "ok" }),
    ).toBe("update-available");
    expect(
      connectionProblem({
        ...all,
        setupPending: false,
        authState: "ok",
        customApiUpdate: false,
      }),
    ).toBe("history");
  });

  it("does not count other auth states as a problem", () => {
    expect(connectionProblem({ ...none, authState: "unknown" })).toBeNull();
  });
});

describe("an outage (syncs keep failing, the sign-in is fine)", () => {
  it("is a problem of its own, after the sign-in problems and before an update or the history", () => {
    expect(connectionProblem({ ...none, health: "outage" })).toBe("outage");
    expect(
      connectionProblem({ ...none, health: "outage", authState: "outage" }),
    ).toBe("outage");
    expect(
      connectionProblem({
        ...none,
        health: "outage",
        authState: "auth_failed",
      }),
    ).toBe("auth-failed");
    expect(
      connectionProblem({
        ...none,
        health: "outage",
        customApiUpdate: true,
        historyNote: "failed",
      }),
    ).toBe("outage");
    expect(connectionProblem({ ...none, health: "ok" })).toBeNull();
  });

  it("one failed sync is the same problem, worded as one (#1193)", () => {
    expect(
      connectionProblem({
        ...none,
        health: "sync_failed",
        authState: "outage",
      }),
    ).toBe("outage");
  });

  it("says how many syncs failed in a row, since when, and the last error", () => {
    const run = (
      startedAt: string,
      status: "failed" | "succeeded" | "running",
      errorMessage: string | null = null,
    ) => ({
      startedAt,
      status,
      errorClass: status === "failed" ? ("transient" as const) : null,
      errorMessage,
      errorCode: null,
    });
    const runs = [
      run("2026-12-10T09:00:00Z", "running"),
      run("2026-12-10T08:00:00Z", "failed", "Apple answered 503."),
      run("2026-12-10T07:00:00Z", "failed", "Apple answered 502."),
      run("2026-12-10T06:00:00Z", "failed", "Apple answered 500."),
      run("2026-12-10T05:00:00Z", "succeeded"),
      run("2026-12-10T04:00:00Z", "failed", "older"),
    ];
    expect(
      outageFacts(runs, { consecutiveFailures: 3, lastSuccessAt: null }),
    ).toEqual({
      failures: 3,
      since: "2026-12-10T06:00:00Z",
      lastError: runs[1],
      neverSucceeded: false,
    });
    // More failures than the listed runs hold: since the last success.
    expect(
      outageFacts(runs.slice(0, 3), {
        consecutiveFailures: 9,
        lastSuccessAt: "2026-12-09T05:00:00Z",
      }),
    ).toEqual({
      failures: 9,
      since: "2026-12-09T05:00:00Z",
      lastError: runs[1],
      neverSucceeded: false,
    });
    expect(
      outageFacts([], { consecutiveFailures: 0, lastSuccessAt: null }),
    ).toEqual({
      failures: 0,
      since: null,
      lastError: null,
      neverSucceeded: false,
    });
  });

  it("does not count rate-limited runs, and knows when no sync ever succeeded", () => {
    const run = (
      startedAt: string,
      status: "failed" | "succeeded",
      errorClass: "transient" | "rate_limited" | null = null,
    ) => ({
      startedAt,
      status,
      errorClass,
      errorMessage: errorClass ? `${errorClass} at ${startedAt}` : null,
      errorCode: null,
    });
    const limited = run("2026-12-10T08:00:00Z", "failed", "rate_limited");
    const newest = run("2026-12-10T07:00:00Z", "failed", "transient");
    const first = run("2026-12-10T06:00:00Z", "failed", "transient");
    // A rate limit is neither the last error nor a failure of the streak.
    expect(
      outageFacts([limited, newest, first], {
        consecutiveFailures: 2,
        lastSuccessAt: null,
      }),
    ).toEqual({
      failures: 2,
      since: "2026-12-10T06:00:00Z",
      lastError: newest,
      neverSucceeded: false,
    });
    // Longer than the listed runs and never a success: the first failure
    // is not known, so no later one stands in for it.
    expect(
      outageFacts([newest, first], {
        consecutiveFailures: 30,
        lastSuccessAt: null,
      }),
    ).toEqual({
      failures: 30,
      since: null,
      lastError: newest,
      neverSucceeded: true,
    });
  });
});
