import { describe, expect, it } from "vitest";

import { cn } from "./cn";

// cn joins classes and resolves conflicts; our theme names (styles.css) must
// be understood as the utilities they are.
describe("cn", () => {
  it("joins conditional classes", () => {
    expect(cn("px-2", false, undefined, { "py-1": true, hidden: false })).toBe(
      "px-2 py-1",
    );
  });

  it("lets the later of two conflicting token utilities win", () => {
    expect(cn("bg-surface", "bg-subtle")).toBe("bg-subtle");
    expect(cn("text-ink", "text-ink-muted")).toBe("text-ink-muted");
    expect(cn("border-line", "border-line-strong")).toBe("border-line-strong");
    expect(cn("rounded-card", "rounded-control")).toBe("rounded-control");
    expect(cn("rounded-small", "rounded-full")).toBe("rounded-full");
    expect(cn("phone:px-2", "phone:px-4")).toBe("phone:px-4");
    expect(cn("duration-fast", "duration-slow")).toBe("duration-slow");
    expect(cn("duration-150", "duration-base")).toBe("duration-base");
    expect(cn("ease-standard", "ease-linear")).toBe("ease-linear");
  });

  it("keeps a text colour and a text size together", () => {
    expect(cn("text-sm", "text-ink-muted")).toBe("text-sm text-ink-muted");
  });

  it("knows the theme's own type sizes as sizes, not colours", () => {
    expect(cn("text-title", "text-ink")).toBe("text-title text-ink");
    expect(cn("text-2xs", "text-ink-muted")).toBe("text-2xs text-ink-muted");
    expect(cn("text-xs", "text-2xs")).toBe("text-2xs");
    expect(cn("text-title", "text-sm")).toBe("text-sm");
  });
});
