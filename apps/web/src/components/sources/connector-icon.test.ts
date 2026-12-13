import { describe, expect, it } from "vitest";

import { iconTileStyle } from "./connector-icon";

describe("the connector icon tile", () => {
  it("picks readable initials on the brand colour, neutral without one", () => {
    expect(iconTileStyle("#000000")).toEqual({
      background: "#000000",
      color: "#ffffff",
    });
    expect(iconTileStyle("#4285f4").color).toBe("#ffffff");
    expect(iconTileStyle("#fbbc05").color).toBe("var(--text)");
    expect(iconTileStyle(null)).toEqual({
      background: "var(--chip)",
      color: "var(--text-2)",
    });
    expect(iconTileStyle("red").background).toBe("var(--chip)");
  });
});
