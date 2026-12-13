import { describe, expect, it } from "vitest";

import { isComposing } from "./composing";

describe("isComposing", () => {
  it("is true while an input method composes, and for Safari's late Enter", () => {
    expect(isComposing({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isComposing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isComposing({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(isComposing({})).toBe(false);
  });
});
