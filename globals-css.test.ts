import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The old CSS of the admin shrinks stage by stage (milestone 18). After
// stage 3 (the Build area) globals.css keeps only what TV mode, the kiosk,
// the Studio and the stage 4 pages still read. The lists follow the stage 3
// spec, "How the legacy CSS shrinks".
const css = readFileSync("apps/web/src/app/globals.css", "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The selectors of every rule, comments removed. */
const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((match) =>
  match[1]!.trim(),
);

/** True when a rule's selector names the class (a prefix ends in "-"). */
function defines(name: string): boolean {
  const pattern = name.endsWith("-")
    ? new RegExp(`\\.${name}[a-z0-9-]*`, "g")
    : new RegExp(`\\.${name}(?![a-z0-9_-])`, "g");
  return selectors.some((selector) =>
    [...selector.matchAll(pattern)].some(
      // `.theme-` names only the preview's classes, which stay.
      (match) => !match[0].startsWith(".theme-preview"),
    ),
  );
}

// Gone with the Build area. `.tile-grid` and `.tile-skeleton` are not here:
// TV mode's and the Studio's `[dashboardId]/loading.tsx` still reads them,
// and they go when `tv/` and `studio/` get their own boundaries.
const removed = [
  "dashboard-header",
  "dashboard-name-input",
  "device-mode-fixed",
  "pairing-",
  "theme-",
  "contrast-badge",
  "new-dashboard-",
  "data-badge",
  "publish-impact-list",
  "page-actions",
  "overview-",
  "quick-actions",
  "table-scroll",
  "app-picker",
  "app-picker-list",
  "checkbox-row",
  "store-template-",
  "developer-products-list",
  "store-product-",
  "viewer-hint",
  "nowrap",
  "tile-placeholder",
  "tile-unconverted",
  "device-list",
  "device-error",
  "workspace-list",
  "health-badge",
  "studio-link",
];

// Read by the dashboard surfaces, the Studio and the stage 4 pages.
const kept = [
  "theme-preview",
  "tp-",
  "tile",
  "sparkline",
  "device-screen",
  "studio-dialog",
  "assign-list",
  "measure-fields",
  "group-by-choice",
  "studio-update-note",
  "role-badge",
  "section-label",
  "page-header",
];

describe("globals.css after the Build area", () => {
  it.each(removed)("defines no .%s any more", (name) => {
    expect(defines(name)).toBe(false);
  });

  it.each(kept)("keeps .%s", (name) => {
    expect(
      selectors.some((selector) =>
        new RegExp(
          name.endsWith("-") ? `\\.${name}` : `\\.${name}(?![a-z0-9_-])`,
        ).test(selector),
      ),
    ).toBe(true);
  });
});
