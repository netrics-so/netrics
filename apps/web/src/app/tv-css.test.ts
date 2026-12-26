import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// TV mode, kiosks and the Studio canvas keep their own look (tv.css): the
// admin body's `antialiased` (admin.css) is undone for them, in every
// browser, so dashboard text renders as it did before the redesign.
const tv = readFileSync(new URL("./tv.css", import.meta.url), "utf8");

describe("tv.css", () => {
  it("resets both font smoothing properties that `antialiased` sets", () => {
    expect(tv).toContain("-webkit-font-smoothing: initial;");
    // Firefox on macOS reads only this one.
    expect(tv).toContain("-moz-osx-font-smoothing: initial;");
  });

  // The tv.css exception, change 1 (web UI redesign, stage 5, Task 9):
  // the Studio's editing overlay left this file for the app's overlay
  // component (se/stage/editor-overlay.tsx), drawn with the package's
  // tokens. Comments aside, no rule names its classes.
  it("defines no .editor-overlay, .editor-grid*, .editor-widget*, .editor-handle*, .editor-outline*, .editor-readout, .editor-badge*, .editor-review, .editor-empty rule", () => {
    const rules = tv.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(
      rules.match(
        /\.editor-(?:overlay|grid|widget|handle|outline|readout|badge|review|empty)[\w-]*/g,
      ),
    ).toBeNull();
  });

  // What the wall's canvas reads stays (change 1 keeps them): the frame
  // rule at the top of the section "Canvas" and the variable block, whose
  // --canvas-shadow the frame rule reads. Today's text, pasted.
  it("keeps the .editor-canvas frame rule and its variable block byte for byte", () => {
    const frame = `/* ─── Canvas ──────────────────────────────────────────────────────────── */

.editor-canvas {
  position: relative;
  flex: none;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: var(--canvas-shadow);
}
`;
    const variables = `/* The Studio's canvas colours (styles/studio.css declares them on .studio
   for its chrome), again on the canvas: --selection-ring-strong takes
   --accent where it is declared, and the canvas has the old accent. */
.editor-canvas {
  --canvas-grid: rgb(138 145 156 / 12%);
  --canvas-grid-strong: rgb(138 145 156 / 40%);
  --canvas-shadow: 0 1px 2px rgb(0 0 0 / 8%), 0 8px 24px rgb(28 27 25 / 8%);
  --selection-ring-strong: 0 0 0 3px
    color-mix(in srgb, var(--accent) 35%, transparent);
}
`;
    expect(tv.split(frame)).toHaveLength(2);
    expect(tv.split(variables)).toHaveLength(2);
  });

  // The tv.css exception, change 2 (stage 5, Task 21): the Studio's root
  // entry left once no element carried the class.
  it("no .studio-page anywhere", () => {
    expect(tv).not.toContain("studio-page");
  });

  // The header comment, its " * " margins taken out.
  const header = (/^\/\*([\s\S]*?)\*\//.exec(tv)?.[1] ?? "")
    .replace(/^\s*\* ?/gm, "")
    .replace(/\s+/g, " ");

  it("names the roots without the Studio's page, as change 2 words it", () => {
    expect(header).toContain(
      "The roots: .tv, .screen-rotation, .slide-screen, .kiosk-scroll, .kiosk-message, .play-mode, .slide-player, .studio-canvas, .editor-canvas, .scroll-view, .theme-preview and .device-screen. The Studio's editing overlay left this file in stage 5 of the web UI redesign. A new root joins every list.",
    );
  });

  it("keeps .editor-* in the header's list of surface classes", () => {
    // `.editor-canvas` is still one; change 2 leaves this list alone.
    expect(header).toContain(
      "rules on the surfaces' own classes (.tv-*, .kiosk-*, .studio-*, .sw-*, .editor-*, …) moved here unchanged;",
    );
  });
});
