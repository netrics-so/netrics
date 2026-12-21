import { termsAcceptedValue } from "@netrics/contracts";
import { describe, expect, it } from "vitest";

import { termsAccepted } from "./terms.js";

const terms = {
  termsUrl: "https://example.org/legal/terms-v2",
  privacyUrl: "https://example.org/legal/privacy-v2",
};
const exact = `${terms.termsUrl} ${terms.privacyUrl}`;

describe("termsAccepted", () => {
  it("the exact value passes", () => {
    expect(termsAcceptedValue(terms)).toBe(exact);
    expect(termsAccepted(terms, exact)).toBe(true);
  });

  it.each([
    ["missing (undefined)", undefined],
    ["missing (null)", null],
    ["empty", ""],
    ["the terms address only", terms.termsUrl],
    ["the privacy address only", terms.privacyUrl],
    ["the two swapped", `${terms.privacyUrl} ${terms.termsUrl}`],
    ["a trailing space", `${exact} `],
    ["a leading space", ` ${exact}`],
    ["two spaces between", `${terms.termsUrl}  ${terms.privacyUrl}`],
    ["a comma between", `${terms.termsUrl},${terms.privacyUrl}`],
    [
      "older addresses",
      "https://example.org/legal/terms-v1 https://example.org/legal/privacy-v1",
    ],
    [
      "older terms, current privacy",
      `https://example.org/legal/terms-v1 ${terms.privacyUrl}`,
    ],
    ["the same addresses in another case", exact.toUpperCase()],
    ["a NUL appended", `${exact}\u0000`],
  ])("%s fails", (_case, header) => {
    expect(termsAccepted(terms, header)).toBe(false);
  });
});
