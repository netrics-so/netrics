import { describe, expect, it } from "vitest";

import { roleReason } from "./role-reason";

const reasons = { viewer: "Ask an editor.", other: "Your role cannot." };

describe("roleReason", () => {
  it("is null for a role that may", () => {
    expect(roleReason("owner", "dashboards:update", reasons)).toBeNull();
    expect(roleReason("editor", "dashboards:create", reasons)).toBeNull();
  });

  it("gives a viewer the viewer hint and any other role the page's reason", () => {
    expect(roleReason("viewer", "dashboards:update", reasons)).toBe(
      reasons.viewer,
    );
    expect(roleReason("editor", "devices:manage", reasons)).toBe(reasons.other);
  });
});
