import { describe, expect, it } from "vitest";
import { leavesPage } from "@/lib/leave-guard";

// The Studio's session (web UI redesign, stage 5, Task 3: the session
// cases of studio-editor.test.tsx, unchanged). Rewritten with the session
// (Task 8).

describe("leave guard", () => {
  const location = {
    href: "https://netrics.example/workspaces/w/dashboards/d/studio",
    origin: "https://netrics.example",
  };
  const click = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
  };
  const anchor = (href: string, target = "", download = false) => ({
    href,
    target,
    hasAttribute: (name: string) => name === "download" && download,
  });

  it("asks only for links that leave the page in this tab", () => {
    expect(leavesPage(anchor("/workspaces/w"), click, location)).toBe(true);
    expect(
      leavesPage(
        anchor("/workspaces/w/dashboards/d/studio#x"),
        click,
        location,
      ),
    ).toBe(false);
    expect(leavesPage(anchor("/workspaces/w", "_blank"), click, location)).toBe(
      false,
    );
    expect(
      leavesPage(
        anchor("/workspaces/w"),
        { ...click, metaKey: true },
        location,
      ),
    ).toBe(false);
    expect(leavesPage(anchor("/x", "", true), click, location)).toBe(false);
  });
});
