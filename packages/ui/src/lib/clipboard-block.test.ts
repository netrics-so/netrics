import { describe, expect, it } from "vitest";

import { isClipboardBlock, parseClipboardBlock } from "./clipboard-block";

describe("parseClipboardBlock", () => {
  it("splits rows by line breaks and cells by tabs", () => {
    expect(parseClipboardBlock("a\tb\r\nc\td\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("reads quoted cells with tabs, line breaks and doubled quotes", () => {
    expect(parseClipboardBlock('"x\ty"\t"line\nbreak"\n"say ""hi"""')).toEqual([
      ["x\ty", "line\nbreak"],
      ['say "hi"'],
    ]);
  });

  it("keeps a cell that only starts with a quote as written", () => {
    expect(parseClipboardBlock('"quoted" text\tb')).toEqual([
      ['"quoted" text', "b"],
    ]);
  });

  it("keeps empty cells and ragged rows", () => {
    expect(parseClipboardBlock("a\t\tc\nd")).toEqual([["a", "", "c"], ["d"]]);
  });

  it("reads one value as one cell, and nothing as one empty cell", () => {
    expect(parseClipboardBlock("value")).toEqual([["value"]]);
    expect(parseClipboardBlock("")).toEqual([[""]]);
  });
});

describe("isClipboardBlock", () => {
  it("is a block with a tab or a line break inside", () => {
    expect(isClipboardBlock("a\tb")).toBe(true);
    expect(isClipboardBlock("a\nb")).toBe(true);
    expect(isClipboardBlock("a\n")).toBe(false);
    expect(isClipboardBlock("one value")).toBe(false);
  });
});
