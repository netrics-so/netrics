import { existsSync, readdirSync, readFileSync } from "node:fs";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { LEGACY_WEB } from "./eslint.config.mjs";

// The old CSS of the admin shrinks stage by stage (milestone 18). After
// stage 5 (the Studio) globals.css keeps only the Signal tokens, the bare
// shared classes outside the Studio's sections (some read by TV mode's
// boundaries and the kiosk, some by nothing but left for stage 6), the
// tiles and the sparkline, the theme preview, `a.button` and the device
// screens: stage 6's (spec "What is deleted at the end of the stage, and
// the guards"). The lists follow the stage 3, 4 and 5 specs.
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
  // (stage 4, Tasks 18 and 19). `.label` stays for stage 6: it lies outside
  // the Studio's sections.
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
  // The old format and measure editors' text button, orphaned in stage 5
  // and deleted with the Studio's sections (Task 21).
  "link-button",
  // Bare classes of the section "A status board's chosen sources" that no
  // className names any more (stage 5, Task 21, review I2); `.notice`'s
  // paragraph and link rules went with it.
  "notice",
  "actions",
  "danger",
];

/**
 * The Studio's sections that stage 5 deleted (Task 21), by their heading,
 * each with the classes its rules named: neither comes back.
 */
const REMOVED_SECTIONS: Array<{ heading: string; classes: string[] }> = [
  {
    heading: "Boolean settings",
    classes: ["studio-inspector", "rail-slide"],
  },
  { heading: "A status board's chosen sources", classes: ["status-sources"] },
  {
    heading: "Studio slides",
    classes: [
      "studio-slide-enter",
      "slide-tab",
      "slide-frame",
      "slide-viewer-bar",
    ],
  },
  {
    heading: "Display modes and scroll view",
    classes: ["format-switcher", "format-chip", "accent-row"],
  },
  { heading: "Custom layouts per format", classes: ["format-"] },
  {
    heading: "Device frames",
    // The frame and its modifiers (`device-frame--phone`, …).
    classes: ["device-frame", "device-frame-"],
  },
  {
    heading: "The help line's own colour",
    classes: ["contrast-", "image-picker-"],
  },
  { heading: "Use app icon", classes: ["studio-dialog", "assign-list"] },
  {
    heading: "Studio inspector",
    classes: ["label-preview", "text-preview", "image-library", "inspector-"],
  },
  {
    heading: "The Studio's measure fields",
    classes: ["measure-fields", "group-by-choice"],
  },
  {
    heading: "A store-template update concerning this dashboard",
    classes: ["studio-update-note"],
  },
];

/**
 * The sections that stay for stage 6, by their heading, in the file's
 * order: together they are the whole file (checked below: the first starts
 * the file, every "─── " heading is one of them, and the last holds only
 * `a.button`'s rules).
 */
const KEPT_SECTIONS = [
  "Signal tokens",
  "Dashboards",
  "Themes",
  "Device screens",
  "Links that look like buttons",
] as const;

/** What each kept section styles: stage 6's list (spec "What stage 6 takes"). */
const KEPT_CLASSES: Record<(typeof KEPT_SECTIONS)[number], string[]> = {
  "Signal tokens": [
    "error",
    "field",
    "field-error",
    "help",
    "label",
    "muted",
    "primary",
    "tv",
    "visually-hidden",
  ],
  Dashboards: ["sparkline", "tile", "tile-grid", "tile-skeleton"],
  Themes: [
    "theme-preview",
    "theme-preview-bar",
    "theme-preview-clock",
    "theme-preview-grid",
    "theme-preview-header",
    "theme-preview-line",
    "theme-preview-metric",
    "theme-preview-title",
    "theme-preview-widget",
    "tp-area",
    "tp-axis",
    "tp-axis-label",
    "tp-bar",
    "tp-bar-label",
    "tp-bar-track",
    "tp-bar-value",
    "tp-bars",
    "tp-chart",
    "tp-down",
    "tp-label",
    "tp-line",
    "tp-muted",
    "tp-previous",
    "tp-spark",
    "tp-up",
    "tp-value",
    "tp-warning",
  ],
  "Device screens": [
    "device-screen",
    "device-viewport",
    "device-viewport--scroll",
  ],
  "Links that look like buttons": ["button", "primary"],
};

/**
 * The classes app/styles/studio.css styled, deleted with it (stage 5,
 * Task 21): the Studio's chrome before the rebuild.
 */
const STUDIO_CSS_CLASSES = [
  "add-widget",
  "add-widget-label",
  "canvas-check--ok",
  "canvas-check--warn",
  "canvas-head",
  "canvas-head-checks",
  "canvas-head-title",
  "data-builder",
  "data-builder-currency",
  "data-builder-group",
  "data-builder-heading",
  "data-builder-inline",
  "data-builder-list",
  "data-builder-row",
  "data-builder-switch",
  "data-builder-value",
  "data-builder-views",
  "data-expression-editor",
  "data-form-actions",
  "data-formula-hint",
  "data-formula-suggestions",
  "data-reference-buttons",
  "field-pair",
  "field-swatch",
  "field-swatch-row",
  "filter-add",
  "filter-chip",
  "filter-chip-remove",
  "filter-chips",
  "filter-group",
  "filter-pickers",
  "fit-check",
  "fit-check--cut",
  "fit-check--fits",
  "fit-check--partial",
  "format-chip",
  "format-devices",
  "format-overview-toggle",
  "format-pages",
  "inspector-actions",
  "inspector-head",
  "inspector-head-meta",
  "rail-actions",
  "rail-add",
  "rail-confirm",
  "rail-foot",
  "rail-handle",
  "rail-head",
  "rail-head-title",
  "rail-item",
  "rail-item--dragged",
  "rail-item--drop-after",
  "rail-item--drop-before",
  "rail-item--off",
  "rail-item--selected",
  "rail-list",
  "rail-list--dragging",
  "rail-meta",
  "rail-problem",
  "rail-seconds",
  "rail-select",
  "rail-slide",
  "rail-text",
  "rail-thumb",
  "rail-thumb-widget",
  "rail-title",
  "rail-unreadable",
  "studio",
  "studio-actions",
  "studio-banner",
  "studio-body",
  "studio-breadcrumb",
  "studio-discard",
  "studio-history",
  "studio-inspector",
  "studio-live",
  "studio-live-dot",
  "studio-live-text",
  "studio-page",
  "studio-rail",
  "studio-stage",
  "studio-state",
  "studio-state--attention",
  "studio-state--dirty",
  "studio-status",
  "studio-status-keys",
  "studio-status-swatch",
  "studio-title",
  "studio-toolbar",
  "widget-clipboard",
  // Its bare classes, scoped under .studio there.
  "actions",
  "check",
  "field",
  "field-label",
  "help",
  "icon-button",
  "inspector-section",
  "label",
  "primary",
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

/** The source text of the section under `heading`, to the next kept one. */
function section(heading: string): string {
  const starts = KEPT_SECTIONS.map((name) => source.indexOf(name));
  const at = starts[KEPT_SECTIONS.indexOf(heading)]!;
  const next = starts.filter((start) => start > at).sort((a, b) => a - b)[0];
  return source.slice(at, next ?? source.length);
}

/** The classes the rules of a CSS text name. */
function classesOf(text: string): string[] {
  const rules = text.replace(/\/\*[\s\S]*?\*\//g, "");
  return [
    ...new Set(
      [...rules.matchAll(/([^{}]+)\{/g)].flatMap((match) =>
        [...match[1]!.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
      ),
    ),
  ];
}

/** The text from `start` (a "{" or "(") to its matching close. */
function balanced(text: string, start: number): string {
  const open = text[start]!;
  const close = open === "{" ? "}" : ")";
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0)
      return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/**
 * The class names a source text gives an element: the words of the string
 * literals in its `className` values and props and its cn and clsx
 * arguments, and the prefixes a template there builds a class from
 * (stage 3's rule: a class built from a template counts).
 */
function classNameTokens(text: string): {
  words: Set<string>;
  prefixes: string[];
} {
  const expressions: string[] = [];
  for (const match of text.matchAll(/className\s*=\s*(["'])[^"']*\1/g))
    expressions.push(match[0]);
  for (const match of text.matchAll(/className\s*=\s*\{|\bcn\(|\bclsx\(/g))
    expressions.push(balanced(text, match.index + match[0].length - 1));
  for (const match of text.matchAll(/className:\s*/g)) {
    const at = match.index + match[0].length;
    expressions.push(
      text[at] === "{" || text[at] === "("
        ? balanced(text, at)
        : text.slice(at).split(/[,\n}]/)[0]!,
    );
  }
  const words = new Set<string>();
  const prefixes: string[] = [];
  for (const expression of expressions)
    for (const literal of expression.matchAll(
      /"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g,
    )) {
      const value = literal[1] ?? literal[2] ?? literal[3]!;
      prefixes.push(...templateParts(`\`${value}\``).prefixes);
      for (const word of value.replace(/\$\{[^}]*\}/g, " ").split(/\s+/))
        // A template's own part ("fx-" of `fx-${kind}`) is a prefix above.
        if (word && !/^-|-$/.test(word)) words.add(word);
    }
  return { words, prefixes };
}

/** The .ts and .tsx files under a folder, tests included or not. */
function sources(root: string, tests: boolean): string[] {
  return (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .filter((file) => tests || !/\.test\.tsx?$/.test(file))
    .map((file) => `${root}/${file}`);
}

describe("globals.css after the Studio", () => {
  it("defines no class that no code names", () => {
    // Every class, with no exemption list (stage 5's leaving classes went).
    const names = classNames();
    expect(classesOf(source).filter((name) => !named(names, name))).toEqual([]);
  });

  it("counts a class a className template builds as named", () => {
    // An inline fixture, not the Studio's files (stage 5 rebuilt them).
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

  it("defines no attention notice and no replace-key form rules", () => {
    // The old attention notice and the old key card's form rules have no
    // reader.
    expect(
      selectors.filter((s) => /\.notice\.warning|#replace-key/.test(s)),
    ).toEqual([]);
  });

  it.each(removed)("defines no .%s any more", (name) => {
    expect(defines(name)).toBe(false);
  });

  it.each(REMOVED_SECTIONS)(
    "the Studio's section $heading stays removed",
    ({ heading, classes }) => {
      expect(source).not.toContain(heading);
      for (const name of classes) expect(defines(name), name).toBe(false);
    },
  );

  it.each(KEPT_SECTIONS)(
    "the kept section %s still has a reader",
    (heading) => {
      expect(source).toContain(heading);
      const given = { words: new Set<string>(), prefixes: [] as string[] };
      for (const root of ["apps/web/src", "packages/ui/src"])
        for (const file of sources(root, false)) {
          const tokens = classNameTokens(readFileSync(file, "utf8"));
          for (const word of tokens.words) given.words.add(word);
          given.prefixes.push(...tokens.prefixes);
        }
      expect(
        classesOf(section(heading)).filter(
          (name) =>
            given.words.has(name) ||
            given.prefixes.some((prefix) => name.startsWith(prefix)),
        ),
      ).not.toEqual([]);
    },
  );

  it("the kept sections together are the whole file", () => {
    // The first starts the file; every "─── " heading is a kept one, in
    // order; the last (no "─── " heading of its own) holds only `a.button`.
    expect(source.indexOf(KEPT_SECTIONS[0]!)).toBeLessThan(10);
    const starts = KEPT_SECTIONS.map((name) => source.indexOf(name));
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    const headings = [...source.matchAll(/\/\* ─── (.+?) [─(]/g)].map(
      (match) => match[1]!,
    );
    expect(
      headings.filter(
        (heading) => !KEPT_SECTIONS.some((kept) => heading.startsWith(kept)),
      ),
    ).toEqual([]);
    expect(classesOf(section(KEPT_SECTIONS.at(-1)!)).sort()).toEqual([
      "button",
      "primary",
    ]);
  });

  it.each(Object.entries(KEPT_CLASSES))(
    "the kept section %s styles only its listed classes",
    (heading, classes) => {
      // A rule added under a kept heading (or a new section opened by a
      // plain comment inside one) changes this list (Task 21 re-review,
      // N4): stage 6 moves or deletes these, nothing joins them.
      expect(classesOf(section(heading)).sort()).toEqual(classes);
    },
  );

  it("reads className values, props, templates and cn arguments", () => {
    const tokens = classNameTokens(
      'a = <p className="tile muted" />; b = { className: "x" }; ' +
        "c = <p className={cn(`fx-${kind}`, open && 'y')} />; d = t(\"label\");",
    );
    expect([...tokens.words].sort()).toEqual(["muted", "tile", "x", "y"]);
    expect(new Set(tokens.prefixes)).toEqual(new Set(["fx-"]));
  });
});

/**
 * Whether a string literal or template of the code (the TypeScript parser's,
 * so comments, JSX text and apostrophes in them are not literals) names
 * `studio-page` as a class word.
 */
function carriesStudioPage(file: string, text: string): boolean {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  let found = false;
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      found ||= node.text.split(/[\s.]+/).includes("studio-page");
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("the Studio's files after stage 5", () => {
  const STUDIO = "apps/web/src/components/studio-editor";

  it("no file under components/studio-editor names a class of globals.css or studio.css", () => {
    // The device screens are surface markup (`.device-screen` >
    // `.device-viewport`, call 28): the preview renders them, kept.
    const screens = new Set(classesOf(section("Device screens")));
    const old = new Set([
      ...classesOf(source).filter((name) => !screens.has(name)),
      ...STUDIO_CSS_CLASSES,
    ]);
    const found = sources(STUDIO, true).flatMap((file) => {
      const tokens = classNameTokens(readFileSync(file, "utf8"));
      return [
        ...[...tokens.words].filter((word) => old.has(word)),
        ...[...old].filter((name) =>
          tokens.prefixes.some((prefix) => name.startsWith(prefix)),
        ),
      ].map((name) => `${file}: ${name}`);
    });
    expect(found).toEqual([]);
  });

  it("app/styles/studio.css and its folder are gone", () => {
    expect(existsSync("apps/web/src/app/styles")).toBe(false);
  });

  it("no element in apps/web carries studio-page", () => {
    // Any string literal of the code (comments aside), as a class word.
    const carriers = sources("apps/web/src", false).filter((file) =>
      carriesStudioPage(file, readFileSync(file, "utf8")),
    );
    expect(carriers).toEqual([]);
  });

  it("finds studio-page in a literal, not in comments or text", () => {
    // An apostrophe in a comment or in JSX text does not hide a literal.
    expect(
      carriesStudioPage(
        "x.tsx",
        "f(); // it's\nconst a = <p>Don't</p>;\nconst b = <div className=\"studio-page\" />;\n",
      ),
    ).toBe(true);
    expect(
      carriesStudioPage(
        "x.tsx",
        '// className="studio-page"\n/* `.studio-page` */\nconst a = <p>studio-page</p>;\n',
      ),
    ).toBe(false);
    expect(
      carriesStudioPage("x.ts", "const a = `x ${b} .studio-page`;\n"),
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

describe("LEGACY_WEB after stage 5", () => {
  it("is empty: every page and editor was rebuilt", () => {
    // The constant stays, empty, with this test; stage 6 removes both.
    expect(LEGACY_WEB).toEqual([]);
  });
});
