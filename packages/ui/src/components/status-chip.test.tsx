import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusChip } from "./status-chip";

describe("StatusChip", () => {
  it("renders its tone as data-tone, with its text", () => {
    for (const tone of ["ok", "warning", "error", "neutral"] as const) {
      const html = renderToStaticMarkup(
        <StatusChip tone={tone}>Healthy</StatusChip>,
      );
      expect(html).toContain(`data-tone="${tone}"`);
      expect(html).toContain("Healthy");
    }
  });

  it("colours each tone with its own token pair", () => {
    const html = (tone: "ok" | "warning" | "error" | "neutral") =>
      renderToStaticMarkup(<StatusChip tone={tone}>x</StatusChip>);
    expect(html("ok")).toContain("bg-ok-tint");
    expect(html("warning")).toContain("bg-warn-tint");
    expect(html("error")).toContain("bg-bad-tint");
    expect(html("neutral")).toContain("bg-fill");
  });
});
