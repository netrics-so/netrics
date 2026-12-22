import { readdirSync, readFileSync } from "node:fs";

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
  // Read by nothing since the Data area and the old settings were rebuilt
  // (stage 3 close-out review).
  "setup-guide",
  "key-paste",
  "key-file-row",
  "file-button",
  "key-file-loaded",
  "choice",
  "choice-group",
  "choice-row",
  "choice-title",
  "confirm-panel",
  "disconnect-result",
  "break-anywhere",
  "project-save-status",
  "retention-dataset",
  "retention-dataset-fields",
  "freshness-list",
  "freshness-overdue",
  "toggle",
  // The slim top bar of the pages outside a workspace, replaced by the
  // site frame (stage 4, Task 10).
  "nav",
  "nav-brand",
  "nav-links",
  // The old Projects list and its archived heading, replaced by the
  // Projects table (stage 4, Task 22).
  "projects-",
  "section-label",
  // The old sign-in card's brand dot, gone with `(auth)/layout.tsx`
  // (stage 4, Task 15).
  "brand-dot",
  // The old invitation link's field, replaced by the invite flyout's
  // CodeBlock (stage 4, Task 21).
  "copy-link",
  // The old Settings page's hand-written header, the last that read them
  // (stage 4, Task 23).
  "page-header",
  "page-meta",
  // The old status page's coloured dots and its "Checked at" line,
  // replaced by StatusChips and the page header (stage 4, Task 19).
  "dot",
  "meta",
  // The old account and status pages' cards and rows, gone with both
  // (stage 4, Tasks 18 and 19). `.label` stays: the expression editor and
  // the Studio's data builder still name it.
  "subtitle",
  "card",
  "row",
  "value",
  // The old account page's role chip, its last reader, gone with Task 18
  // (found while rebasing Task 19).
  "role-badge",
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
  // Built from a template in a className, not written whole: the Studio
  // inspector's accent hint is `help contrast-${level}` (pass, warn, fail).
  "contrast-warn",
  "contrast-fail",
];

/**
 * How the code that renders (apps/web and @netrics/ui, tests and CSS aside)
 * names classes: every word it contains, and the prefixes and suffixes
 * that a className builds at run time, such as `contrast-` in
 * `className={`help contrast-${level}`}` or `--x` in `${base}--x`.
 */
type ClassNames = {
  words: Set<string>;
  prefixes: string[];
  suffixes: string[];
};

/** The prefixes and suffixes one class-building template literal yields. */
function templateParts(template: string) {
  return {
    prefixes: [...template.matchAll(/([\w-]+-)\$\{/g)].map((m) => m[1]!),
    suffixes: [...template.matchAll(/\}(-[\w-]+)/g)].map((m) => m[1]!),
  };
}

function classNames(): ClassNames {
  const names: ClassNames = { words: new Set(), prefixes: [], suffixes: [] };
  for (const root of ["apps/web/src", "packages/ui/src"])
    for (const file of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.(ts|tsx)$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      const text = readFileSync(`${root}/${file}`, "utf8");
      for (const word of text.match(/[\w-]+/g) ?? []) names.words.add(word);
      // A template literal that is a className's value or a cn or clsx
      // argument (an id or key template beside it names no class).
      for (const match of text.matchAll(
        /(?:className=\{|className:\s*|cn\(\s*|clsx\(\s*)(`[^`]*`)/g,
      )) {
        const parts = templateParts(match[1]!);
        names.prefixes.push(...parts.prefixes);
        names.suffixes.push(...parts.suffixes);
      }
    }
  return names;
}

/** True when the code names `name` whole or builds it from a template. */
function named(names: ClassNames, name: string): boolean {
  return (
    names.words.has(name) ||
    names.prefixes.some((prefix) => name.startsWith(prefix)) ||
    names.suffixes.some((suffix) => name.endsWith(suffix))
  );
}

describe("globals.css after the Build area", () => {
  it("defines no class that no code names", () => {
    const names = classNames();
    const classes = new Set(
      selectors.flatMap((selector) =>
        [...selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
      ),
    );
    expect([...classes].filter((name) => !named(names, name))).toEqual([]);
  });

  it("counts a class a className template builds as named", () => {
    const names = classNames();
    // inspector.tsx: `help contrast-${hint.level}`; format-preview.tsx:
    // `device-frame device-frame--${device.kind}`.
    for (const name of ["contrast-fail", "contrast-warn", "device-frame--tv"])
      expect(named(names, name)).toBe(true);
    expect(templateParts("`help contrast-${level}`").prefixes).toEqual([
      "contrast-",
    ]);
    expect(templateParts("`${base}--wide x`").suffixes).toEqual(["--wide"]);
    // A removed class is not named by accident.
    expect(named(names, "break-anywhere")).toBe(false);
  });

  it("colours the Studio's contrast hint over its help line (#1327)", () => {
    // `.studio .help` (studio.css) loads later with the same weight: the
    // hint's rules must name .help as well to win.
    for (const level of ["fail", "warn"])
      expect(selectors).toContain(`.studio .help.contrast-${level}`);
  });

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
