import { afterEach, describe, expect, it, vi } from "vitest";

import { copyText } from "./clipboard";

// A fake document: one hidden text field and the copy command.
function fakeDocument(copies: boolean) {
  const field = {
    value: "",
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    select: vi.fn(),
    remove: vi.fn(),
  };
  const document = {
    createElement: vi.fn(() => field),
    body: { appendChild: vi.fn() },
    execCommand: vi.fn(() => copies),
  };
  return { document, field };
}

describe("copyText (#993)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the Clipboard API where there is one", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyText("abc")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("abc");
  });

  it("copies through a hidden field on plain HTTP (no navigator.clipboard)", async () => {
    vi.stubGlobal("navigator", {});
    const { document, field } = fakeDocument(true);
    vi.stubGlobal("document", document);
    expect(await copyText("abc")).toBe(true);
    expect(field.value).toBe("abc");
    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(field.remove).toHaveBeenCalled();
  });

  it("falls back when the Clipboard API refuses", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn(async () => Promise.reject(new Error())) },
    });
    const { document } = fakeDocument(true);
    vi.stubGlobal("document", document);
    expect(await copyText("abc")).toBe(true);
  });

  it("says when nothing could copy", async () => {
    vi.stubGlobal("navigator", {});
    const { document, field } = fakeDocument(false);
    vi.stubGlobal("document", document);
    expect(await copyText("abc")).toBe(false);
    expect(field.remove).toHaveBeenCalled();
  });
});
