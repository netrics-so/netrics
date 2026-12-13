import { describe, expect, it } from "vitest";

import { searchKey } from "./search-key";

describe("searchKey", () => {
  it("folds case, ß, composed letters, full width and the final sigma", () => {
    expect(searchKey(" STRASSE ")).toBe(searchKey("Straße"));
    expect(searchKey("Café")).toBe(searchKey("Café"));
    expect(searchKey("ＡＢＣ")).toBe("abc");
    expect(searchKey("ΟΔΟΣ")).toBe(searchKey("οδος"));
  });
});
