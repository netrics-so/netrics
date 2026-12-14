import { describe, expect, it } from "vitest";

import { isFullHex, parseHex } from "./hex-color";

describe("parseHex", () => {
  it("takes the short and the long form, with or without #, in any case", () => {
    expect(parseHex("#abc")).toBe("#aabbcc");
    expect(parseHex("abc")).toBe("#aabbcc");
    expect(parseHex("#AABBCC")).toBe("#aabbcc");
    expect(parseHex("aabbcc")).toBe("#aabbcc");
    expect(parseHex("#1F2a3B")).toBe("#1f2a3b");
  });

  it("ignores spaces around a pasted value", () => {
    expect(parseHex("  #ABC\n")).toBe("#aabbcc");
  });

  it("refuses anything else", () => {
    expect(parseHex("#12")).toBeNull();
    expect(parseHex("#ggg")).toBeNull();
    expect(parseHex("")).toBeNull();
    expect(parseHex("#")).toBeNull();
    expect(parseHex("#1234")).toBeNull();
    expect(parseHex("#12345678")).toBeNull();
    expect(parseHex("##abc")).toBeNull();
    expect(parseHex("rgb(1, 2, 3)")).toBeNull();
    expect(parseHex("red")).toBeNull();
    expect(parseHex("#ab c")).toBeNull();
  });
});

describe("isFullHex", () => {
  it("is true only for six digits, the form typing ends on", () => {
    expect(isFullHex("#123456")).toBe(true);
    expect(isFullHex("123456")).toBe(true);
    expect(isFullHex("#123")).toBe(false);
    expect(isFullHex("#12345")).toBe(false);
  });
});
