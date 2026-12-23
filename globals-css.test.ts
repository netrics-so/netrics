import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { LEGACY_WEB } from "./eslint.config.mjs";

// The old CSS of the admin shrinks stage by stage (milestone 18). After
// stage 4 (the Admin area, sign-in and the first run) globals.css keeps
// only the Signal tokens and what TV mode, the kiosk, the Studio and its
// editors (the goal form, the expression builder, the format editor) still
// read. The lists follow the stage 3 and stage 4 specs, "How the legacy CSS
// shrinks".
const source = readFileSync("apps/web/src/app/globals.css", "utf8");
const css = source.replace(/\/\*[\s\S]*?\*\//g, "");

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
  // Read by nothing at the stage 4 close-out (Task 24): the old pages'
  // column, their two form layouts, the workspace-creation checkbox, the
  // attention notice and the old tables.
  "container",
  "stack",
  "inline",
  "checkbox",
  "table",
];

// Read by the dashboard surfaces, the Studio and its editors (stage 5):
// one class per section of the file, and the shared bare classes they
// still name.
const kept = [
  // Dashboards: TV mode's and the Studio's loading.tsx, and the tiles.
  "tile-grid",
  "tile-skeleton",
  "tile",
  "sparkline",
  // Themes: the theme preview.
  "theme-preview",
  "tp-",
  // Studio slides.
  "studio-slide-enter",
  "slide-tabs",
  // Display modes and scroll view.
  "format-switcher",
  "device-screen",
  // Studio inspector.
  "inspector-section",
  "studio-dialog",
  "assign-list",
  "measure-fields",
  "group-by-choice",
  "studio-update-note",
  // Shared bare classes the Studio, the goal form, the expression builder
  // and the format editor still name.
  "field",
  "help",
  "label",
  "notice",
  "error",
  "muted",
  "actions",
  "primary",
  "danger",
  "link-button",
  "visually-hidden",
  // Built from a template in a className, not written whole: the Studio
  // inspector's accent hint is `help contrast-${level}` (pass, warn, fail).
  "contrast-warn",
  "contrast-fail",
];

/**
 * Stage 5 (the Studio) rebuilds, moves or deletes every file that reads
 * these classes of globals.css (by `named()` below: `components/studio-editor/`,
 * the Studio's page, the dashboard's slide viewer, loading and error
 * boundaries, the six legacy data editor files, the goal form, the
 * connector icon, the project select, the shared filter bar, and the
 * format field's import of `../format-editor`). Their rules stay in the
 * file until Task 21 deletes them and this list (plan "Shared files");
 * meanwhile a class here may lose its last reader without failing the
 * reader check. A later task that orphans a class not listed appends it
 * with its task number.
 */
const STAGE_5_LEAVING = [
  "accent-row",
  "assign-list",
  "contrast-fail",
  "contrast-warn",
  "device-frame--monitor",
  "device-frame--phone",
  "device-frame--tablet",
  "device-frame--tv",
  "device-screen",
  "device-viewport",
  "device-viewport--scroll",
  "format-blocked",
  "format-chip",
  "format-chip--custom",
  "format-chip--primary",
  "format-chip-badge--attention",
  "format-chip-badge--review",
  "format-chip-head",
  "format-chip-layout",
  "format-chip-name",
  "format-chip-ratio",
  "format-chip-screens",
  "format-chip-state",
  "format-chips",
  "format-devices",
  "format-editor",
  "format-glyph",
  "format-hidden",
  "format-layout-actions",
  "format-move-page",
  "format-overview",
  "format-overview-grid",
  "format-overview-item",
  "format-overview-open",
  "format-overview-thumb",
  "format-overview-toggle",
  "format-pages",
  "format-pages-group",
  "format-preview",
  "format-preview-bar",
  "format-preview-stage",
  "format-review",
  "format-scope-note",
  "format-switcher",
  "format-warning",
  "format-warning--attention",
  "format-warning--info",
  "format-warning-mark",
  "format-warnings",
  "format-widget-bar",
  "group-by-choice",
  "image-library",
  "image-picker-icon",
  "image-picker-preview",
  "image-picker-row",
  "image-picker-upload",
  "image-picker-upload--drop",
  "inspector-problems",
  "inspector-section",
  "label-preview",
  "link-button",
  "measure-fields",
  "rail-slide",
  "slide-frame",
  "slide-fullscreen",
  "slide-tab",
  "slide-tab-off",
  "slide-tabs",
  "slide-viewer-bar",
  "status-sources",
  "studio-dialog",
  "studio-slide-enter",
  "studio-update-note",
  "text-preview",
  "tile-grid",
  "tile-skeleton",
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

/** Adds the class names one source text names to `names`. */
function addNames(names: ClassNames, text: string): ClassNames {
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
  return names;
}

function classNames(): ClassNames {
  const names: ClassNames = { words: new Set(), prefixes: [], suffixes: [] };
  for (const root of ["apps/web/src", "packages/ui/src"])
    for (const file of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.(ts|tsx)$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      addNames(names, readFileSync(`${root}/${file}`, "utf8"));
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

describe("globals.css after the Admin area", () => {
  it("defines no class that no code names", () => {
    const names = classNames();
    const classes = new Set(
      selectors.flatMap((selector) =>
        [...selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
      ),
    );
    // Stage 5's leaving classes may lose their readers before Task 21
    // deletes them (STAGE_5_LEAVING); no other class may.
    const leaving = new Set(STAGE_5_LEAVING);
    expect(
      [...classes].filter((name) => !named(names, name) && !leaving.has(name)),
    ).toEqual([]);
  });

  it("counts a class a className template builds as named", () => {
    // An inline fixture, not the Studio's files (stage 5 rebuilds them).
    const fixture = addNames(
      { words: new Set(), prefixes: [], suffixes: [] },
      "<span className={`fx-badge fx-badge--${kind}`} />",
    );
    for (const name of ["fx-badge", "fx-badge--warn", "fx-badge--fail"])
      expect(named(fixture, name)).toBe(true);
    expect(named(fixture, "fx-other")).toBe(false);
    expect(templateParts("`help contrast-${level}`").prefixes).toEqual([
      "contrast-",
    ]);
    expect(templateParts("`${base}--wide x`").suffixes).toEqual(["--wide"]);
    // A removed class is not named by accident.
    expect(named(classNames(), "break-anywhere")).toBe(false);
  });

  it("colours the Studio's contrast hint over its help line (#1327)", () => {
    // `.studio .help` (studio.css) loads later with the same weight: the
    // hint's rules must name .help as well to win.
    for (const level of ["fail", "warn"])
      expect(selectors).toContain(`.studio .help.contrast-${level}`);
  });

  it("defines no attention notice and no replace-key form rules", () => {
    // `.notice` stays for the Studio's "unsaved" line; its `.warning`
    // variant and the old key card's form rules have no reader.
    expect(
      selectors.filter((s) => /\.notice\.warning|#replace-key/.test(s)),
    ).toEqual([]);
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

describe("the Signal tokens", () => {
  it("keeps their :root block", () => {
    const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const token of [
      "--paper",
      "--surface",
      "--text",
      "--muted",
      "--accent",
      "--danger",
      "--radius-control",
      "--font-admin",
      "--font-tv",
    ])
      expect(root).toContain(`${token}:`);
    expect(source).toContain("Signal tokens");
  });
});

describe("LEGACY_WEB after stage 4", () => {
  // The legacy list in eslint.config.mjs, from its declaration to its end.
  const config = readFileSync("eslint.config.mjs", "utf8");
  const block = /export const LEGACY_WEB = \[([\s\S]*?)\n\];/.exec(config)?.[1];

  it("LEGACY_WEB holds no entry marked stage 4", () => {
    expect(block).toBeDefined();
    expect(block).not.toMatch(/stage 4/i);
  });

  it("every LEGACY_WEB entry is one of today's twelve", () => {
    // The Studio's page and the two boundaries beside it, the six data
    // editor files, the goal form, the connector icon, the project select:
    // stage 5 takes them off one by one (a removal needs no edit here),
    // and nothing joins them.
    const twelve = [
      "apps/web/src/app/workspaces/\\[workspaceId\\]/dashboards/\\[dashboardId\\]/error.tsx",
      "apps/web/src/app/workspaces/\\[workspaceId\\]/dashboards/\\[dashboardId\\]/loading.tsx",
      "apps/web/src/app/workspaces/\\[workspaceId\\]/dashboards/\\[dashboardId\\]/studio/page.tsx",
      "apps/web/src/components/data/calculation-builder.tsx",
      "apps/web/src/components/data/condition-builder.tsx",
      "apps/web/src/components/data/expression-editor.tsx",
      "apps/web/src/components/data/format-editor.tsx",
      "apps/web/src/components/data/formula-input.tsx",
      "apps/web/src/components/data/literal-field.tsx",
      "apps/web/src/components/goals/goal-form.tsx",
      "apps/web/src/components/sources/connector-icon.tsx",
      "apps/web/src/components/project-select.tsx",
    ];
    expect(LEGACY_WEB.filter((entry) => !twelve.includes(entry))).toEqual([]);
  });
});
