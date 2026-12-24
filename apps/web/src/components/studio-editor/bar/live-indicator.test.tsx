import { describe, expect, it } from "vitest";
import { renderI18n } from "@/lib/i18n/test-render";
import { LiveIndicator } from "./live-indicator";

// The bar's live indicator (design 3b; web UI redesign, stage 5, Task 8:
// a StatusChip from 1,280 px, the screens' names for screen readers and in
// its tooltip).

describe("the live indicator", () => {
  it("counts the screens the dashboard is live on and names them", () => {
    const html = renderI18n(
      <LiveIndicator screens={["Office wall", "Kitchen"]} />,
    );
    expect(html).toContain('data-tone="ok"');
    expect(html).toContain("Live on 2 screens");
    expect(html).toContain("Live on Office wall and Kitchen");
    expect(renderI18n(<LiveIndicator screens={["Flur"]} />, "de")).toContain(
      "Live auf 1 Bildschirm",
    );
  });

  it("says when no screen shows it, without a dot of success", () => {
    const html = renderI18n(<LiveIndicator screens={[]} />);
    expect(html).toContain('data-tone="neutral"');
    expect(html).toContain("Not on any screen");
    expect(html).not.toContain("Live on");
  });
});
