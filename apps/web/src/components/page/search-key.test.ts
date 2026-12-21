import { describe, expect, it } from "vitest";

import { searchKey } from "./search-key";

describe("searchKey", () => {
  it("folds case, ß, composed letters, full width and the final sigma", () => {
    expect(searchKey(" STRASSE ")).toBe(searchKey("Straße"));
    expect(searchKey("Café")).toBe(searchKey("Café"));
    expect(searchKey("ＡＢＣ")).toBe("abc");
    expect(searchKey("ΟΔΟΣ")).toBe(searchKey("οδος"));
  });

  it('folds accents, so every list finds the same ("kuche" finds "Küche")', () => {
    expect(searchKey("Küche")).toBe("kuche");
    expect(searchKey("Café visits")).toBe("cafe visits");
    expect(searchKey("Größe")).toBe("grosse");
    expect(searchKey("Cafe\u0301")).toBe(searchKey("Café"));
  });
});
