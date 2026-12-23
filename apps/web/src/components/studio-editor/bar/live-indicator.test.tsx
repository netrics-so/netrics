import { describe, expect, it } from "vitest";
import { renderI18n } from "@/lib/i18n/test-render";
import { LiveIndicator } from "../studio-status";

// The bar's live indicator (design 3b; web UI redesign, stage 5, Task 3:
// from studio-status.test.tsx, unchanged). Rewritten with the bar (Task 8).

describe("studio status (design 3b)", () => {
  it("names the screens the dashboard is live on", () => {
    const html = renderI18n(
      <LiveIndicator screens={["Office wall", "Kitchen"]} />,
    );
    expect(html).toContain('class="studio-live-dot"');
    expect(html).toContain("Live on Office wall and Kitchen");
    expect(renderI18n(<LiveIndicator screens={[]} />)).toContain(
      '<span class="studio-live studio-live--off">Not on any screen</span>',
    );
    expect(renderI18n(<LiveIndicator screens={["Flur"]} />, "de")).toContain(
      "Live auf Flur",
    );
  });
});
