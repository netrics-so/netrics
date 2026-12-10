import { describe, expect, it } from "vitest";

import { connectionProblem } from "./problem";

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
