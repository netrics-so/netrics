import { describe, expect, it } from "vitest";
import { leavesPage } from "@/lib/leave-guard";

// The Studio's session (web UI redesign, stage 5, Task 3: the session
// cases of studio-editor.test.tsx, unchanged): which links the leave
// guard asks for. Task 8's guard (useUnsavedWork, with the browser's Back)
// is tested in use-unsaved-work.test.tsx and studio-guard-journey.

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

  it("leaves a click with any modifier, or another button, to the browser (a new tab, window or download)", () => {
    for (const changed of [
      { metaKey: true },
      { ctrlKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ])
      expect(
        leavesPage(anchor("/workspaces/w"), { ...click, ...changed }, location),
        JSON.stringify(changed),
      ).toBe(false);
  });
});
