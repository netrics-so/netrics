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
  // --canvas-shadow the frame rule reads (stage 6 took out the variable
  // nothing read). Today's text, pasted.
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
    const variables = `/* The canvas's shadow, which the frame rule in the section "Canvas" reads.
   The overlay's grid lines take the package's --canvas-grid tokens. */
.editor-canvas {
  --canvas-shadow: 0 1px 2px rgb(0 0 0 / 8%), 0 8px 24px rgb(28 27 25 / 8%);
}
`;
    expect(tv.split(frame)).toHaveLength(2);
    expect(tv.split(variables)).toHaveLength(2);
  });

  // Rules no element could match: no class literal names them, and no
  // place in DASHBOARD_SURFACES_WEB that composes a class string can
  // produce them (read for each one in stage 6 of the web UI redesign).
  // The bare classes were copies of old admin rules limited to the
  // surface roots; the filter rules served the Studio's old filter bar.
  it("defines none of the rules stage 6 removed", () => {
    const rules = tv.replace(/\/\*[\s\S]*?\*\//g, "");
    const removed = [
      "play-controls",
      "dashboard-shared-filters",
      "dashboard-filter-browser",
      "dashboard-filter-chips",
      "dashboard-filter-control",
      "dashboard-filter-controls",
      "dashboard-filter-entry",
      "dashboard-filter-options",
      "dashboard-filter-popover",
      "dashboard-filter-popover-head",
      "dashboard-filter-range",
      "dashboard-filter-sheet",
      "dashboard-filter-sheet-slot",
      "dashboard-filter-trigger",
      "freshness-list",
      "freshness-overdue",
      "card",
      "nav",
      "subtitle",
      "value",
      "table",
      "meta",
      "choice",
      "label",
      "field",
      "help",
      "actions",
      "notice",
    ];
    const found = removed.filter((name) =>
      new RegExp(`\\.${name}(?![\\w-])`).test(rules),
    );
    expect(found).toEqual([]);
    // The canvas grid's pair is the package's tokens (ui/styles/tokens.css),
    // read by the overlay beside the canvas, never inside it.
    for (const variable of [
      "--selection-ring-strong",
      "--canvas-grid",
      "--canvas-grid-strong",
    ])
      expect(rules).not.toContain(`${variable}:`);
  });

  // Review focus 1 of stage 6: the renderers build these classes from
  // data, so no search for a literal finds their readers and no visual
  // check pictures every value. The tones: `ChangeTone` (good, bad;
  // lib/format-metric.ts) on .tile-change and .sw-change, `StatusTone`
  // (lib/studio-status.ts) and `ServiceStateTone` (@netrics/domain) (up,
  // warning, down, muted) on .sw-status-row, .sw-status-more, .sw-svc-row
  // and .sw-svc--single.
  it("keeps a rule for every class the surfaces build from data", () => {
    const rules = tv.replace(/\/\*[\s\S]*?\*\//g, "");
    const built = [
      ".tile-change.good",
      ".tile-change.bad",
      ".sw-change.good",
      ".sw-change.bad",
      ".sw-status-row.up",
      ".sw-status-row.warning",
      ".sw-status-row.down",
      ".sw-status-row.muted .sw-status-dot",
      ".sw-status-more.warning .sw-status-name",
      ".sw-status-more.down .sw-status-name",
      ".sw-svc-row.muted .sw-svc-text",
      ".sw-svc--single.up",
      ".sw-svc--single.warning",
      ".sw-svc--single.down",
      ".sw-svc--single.muted .sw-svc-word",
    ];
    const missing = built.filter(
      (selector) => !rules.split("\n").includes(`${selector} {`),
    );
    expect(missing).toEqual([]);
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

  it("names what the file holds today: no editing overlay, no studio.css", () => {
    expect(header).toContain(
      "the Studio canvas, the scroll view, theme previews and device screens.",
    );
    expect(header).not.toContain("canvas and its editing overlay");
    expect(tv).not.toContain("styles/studio.css");
  });

  it("keeps .editor-* in the header's list of surface classes", () => {
    // `.editor-canvas` is still one; change 2 leaves this list alone.
    expect(header).toContain(
      "rules on the surfaces' own classes (.tv-*, .kiosk-*, .studio-*, .sw-*, .editor-*, …) moved here unchanged;",
    );
  });
});
