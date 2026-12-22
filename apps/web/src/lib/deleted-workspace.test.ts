// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import {
  DELETED_WORKSPACE_TTL_MS,
  keepDeletedWorkspace,
  takeDeletedWorkspace,
} from "./deleted-workspace";

afterEach(() => window.sessionStorage.clear());

describe("the deleted workspace's notice value", () => {
  it("is taken once, by the same person", () => {
    keepDeletedWorkspace("Acme", "u1", 1000);
    expect(takeDeletedWorkspace("u1", 2000)).toBe("Acme");
    // Gone: a reload or Back says nothing.
    expect(takeDeletedWorkspace("u1", 3000)).toBeNull();
  });

  it("is never shown to another account, and is dropped by it", () => {
    keepDeletedWorkspace("Acme", "u1", 1000);
    expect(takeDeletedWorkspace("u2", 2000)).toBeNull();
    expect(takeDeletedWorkspace("u1", 2000)).toBeNull();
  });

  it("is dropped when it waited too long", () => {
    keepDeletedWorkspace("Acme", "u1", 0);
    expect(takeDeletedWorkspace("u1", DELETED_WORKSPACE_TTL_MS + 1)).toBeNull();
  });

  it("reads nothing from a value it did not write", () => {
    window.sessionStorage.setItem("netrics.deletedWorkspace", "{nope");
    expect(takeDeletedWorkspace("u1")).toBeNull();
    window.sessionStorage.setItem(
      "netrics.deletedWorkspace",
      JSON.stringify({ name: 3, userId: "u1", at: Date.now() }),
    );
    expect(takeDeletedWorkspace("u1")).toBeNull();
  });
});
