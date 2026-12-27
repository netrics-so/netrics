import { describe, expect, it } from "vitest";

import { valueProblem } from "./reference-logic";

// The editor stops a blank key before sending by the rule the API refuses
// it by (#1170): zero-width, non-breaking and other invisible characters
// alone are no key.
describe("a key cell of invisible characters only", () => {
  const field = {
    id: "code",
    name: "Code",
    type: "string" as const,
    nullable: false,
  };
  it("is marked as a missing key", () => {
    for (const blank of ["​", " ", "﻿", " ​ "])
      expect(valueProblem(field, blank, true), JSON.stringify(blank)).toEqual({
        kind: "keyMissing",
      });
  });
  it("leaves a key with real characters, and a value that is no key", () => {
    expect(valueProblem(field, "a​b", true)).toBeNull();
    expect(valueProblem(field, "​", false)).toBeNull();
  });
});
