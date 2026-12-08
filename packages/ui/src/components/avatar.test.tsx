import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Avatar, initials } from "./avatar";

describe("initials", () => {
  it("takes the first letters of the first and last word", () => {
    expect(initials("Ada Lovelace")).toBe("AL");
    expect(initials("  grace  brewster   hopper ")).toBe("GH");
  });

  it("takes the first two letters of a single word", () => {
    expect(initials("Ada")).toBe("AD");
    expect(initials("x")).toBe("X");
  });

  it("keeps letters outside the basic plane whole", () => {
    expect(initials("Émile Zola")).toBe("ÉZ");
    expect(initials("𝒜da")).toBe("𝒜D");
  });

  it("upper-cases without the locale, the same on the server and in every browser", () => {
    // A Turkish browser upper-cases "i" to "İ": the initials would not
    // match the server's and hydration would fail.
    const local = vi.spyOn(String.prototype, "toLocaleUpperCase");
    try {
      expect(initials("ida ivy")).toBe("II");
      expect(local).not.toHaveBeenCalled();
    } finally {
      local.mockRestore();
    }
  });
});

describe("Avatar", () => {
  it("shows the initials, named by the full name", () => {
    const html = renderToStaticMarkup(<Avatar name="Ada Lovelace" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Ada Lovelace"');
    expect(html).toContain(">AL<");
    expect(html).toContain('data-size="default"');
  });

  it("has a small size", () => {
    expect(
      renderToStaticMarkup(<Avatar name="Ada Lovelace" size="small" />),
    ).toContain('data-size="small"');
  });

  it("keeps the initials until a picture has loaded", () => {
    const html = renderToStaticMarkup(
      <Avatar name="Ada Lovelace" src="/ada.png" />,
    );
    expect(html).toContain(">AL<");
  });
});
