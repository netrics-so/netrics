// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { freeCells } from "./canvas-geometry";
import { CanvasLine, StatusLine } from "./status-line";

// What the stage says around the canvas (design 3b; web UI redesign,
// stage 5: Task 3's cases of studio-status.test.tsx, rewritten on roles
// with the stage, Task 11; the clipboard group: status-line.test.tsx).

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  document.body.innerHTML = "";
});

describe("studio status (design 3b)", () => {
  it("says what the canvas shows and whether it reads well", async () => {
    view = await mountI18n(
      <CanvasLine number={2} name="Sales" hasProblems={false} cutOff={0} />,
    );
    expect(document.body.textContent).toBe("Slide 2 · Sales");
    expect(document.querySelector('[data-slot="status-chip"]')).toBeNull();
    await view.unmount();
    view = await mountI18n(
      <CanvasLine number={1} name={null} hasProblems cutOff={2} />,
      "de",
    );
    expect(
      [...document.querySelectorAll('[data-slot="status-chip"]')].map(
        (chip) => chip.textContent,
      ),
    ).toEqual(["Prüfen", "2 abgeschnitten"]);
    expect(document.body.textContent).toContain("Folie 1");
  });

  it("lists theme, accent and header below the canvas, and its children", async () => {
    view = await mountI18n(
      <StatusLine themeName="netrics Dark" accent="#e5572f" showHeader>
        <button type="button">Copy</button>
      </StatusLine>,
    );
    expect(document.body.textContent).toBe(
      "netrics Dark·accent #e5572fHeader onCopy",
    );
    expect(document.querySelectorAll("button")).toHaveLength(1);
  });

  it("draws grid lines only where no widget covers the grid", () => {
    const cells = freeCells([{ x: 0, y: 0, w: 2, h: 2 }], 3, 2);
    expect(cells).toEqual([
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]);
    expect(freeCells([], 12, 8)).toHaveLength(96);
  });
});
