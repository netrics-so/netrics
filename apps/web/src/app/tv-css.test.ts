import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { classNameTokens } from "@/lib/class-name-tokens";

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

// What a wall display still read of globals.css moved here unchanged in
// stage 6 of the web UI redesign (one section, not limited to a root), and
// the file went. These guards replace the ones that pinned globals.css.
const MOVED_HEADING =
  "/* ─── Moved from globals.css (stage 6): not limited to a root";

/** The rule selectors of a CSS text, comments removed, spaces collapsed. */
function selectorsOf(text: string): string[] {
  return [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].map(
    (match) => match[1]!.trim().replace(/\s+/g, " "),
  );
}

/** The moved section's text: from its heading to the next "─── " heading. */
function movedSection(text: string): string {
  const at = text.indexOf(MOVED_HEADING);
  if (at < 0) return "";
  const next = text.indexOf("/* ─── ", at + MOVED_HEADING.length);
  return text.slice(at, next < 0 ? text.length : next);
}

/**
 * True when a rule of the CSS text names the class (a name ending in "-"
 * is a prefix). `.theme-` names only the preview's classes, which stay.
 */
function definesClass(text: string, name: string): boolean {
  const pattern = name.endsWith("-")
    ? new RegExp(`\\.${name}[a-z0-9-]*`, "g")
    : new RegExp(`\\.${name}(?![a-z0-9_-])`, "g");
  return selectorsOf(text).some((selector) =>
    [...selector.matchAll(pattern)].some(
      (match) => !match[0].startsWith(".theme-preview"),
    ),
  );
}

/**
 * Classes the old admin CSS defined and stage 3 to 5 removed with their
 * last reader (globals-css.test.ts's list, which went with globals.css).
 */
const REMOVED_ADMIN_CLASSES = [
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
  "nav",
  "nav-brand",
  "nav-links",
  "projects-",
  "section-label",
  "brand-dot",
  "copy-link",
  "page-header",
  "page-meta",
  "dot",
  "meta",
  "subtitle",
  "card",
  "row",
  "value",
  "role-badge",
  "container",
  "stack",
  "inline",
  "checkbox",
  "table",
  "link-button",
  "notice",
  "actions",
  "danger",
];

/**
 * Of the list above, the classes tv.css keeps as a copy limited to the
 * surface roots (`:where(.tv, …)`, see the header): a surface reads them.
 */
const ROOT_LIMITED_COPIES = ["row"];

/** The Studio's sections stage 5 deleted, by heading, with their classes. */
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

/** The classes the rules of a CSS text name, comments aside. */
function classesOf(text: string): string[] {
  return [
    ...new Set(
      selectorsOf(text).flatMap((selector) =>
        [...selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
      ),
    ),
  ];
}

/**
 * The files that render the dashboard surfaces: DASHBOARD_SURFACES_WEB
 * (eslint.config.mjs, read as text: apps/web's project does not reach the
 * repository root), its folders walked, and the Studio's format preview
 * and device screen, which render the device screens (`.device-screen` >
 * `.device-viewport`).
 */
function surfaceFiles(): string[] {
  const config = readFileSync("eslint.config.mjs", "utf8");
  const at = config.indexOf("export const DASHBOARD_SURFACES_WEB = [");
  const list = config.slice(at, config.indexOf("];", at));
  const entries = [...list.matchAll(/^\s*"([^"]+)",/gm)].map((m) => m[1]!);
  const files = [
    "apps/web/src/components/studio-editor/stage/format-preview.tsx",
    // The device's screen (`.device-screen` > `.device-viewport`), drawn
    // by the stage's previews and review mode.
    "apps/web/src/components/studio-editor/shared/device-screen.tsx",
  ];
  for (const entry of entries) {
    const path = entry.replaceAll("\\", "");
    if (!path.endsWith("/**")) {
      files.push(path);
      continue;
    }
    const root = path.slice(0, -3);
    for (const file of readdirSync(root, { recursive: true }) as string[])
      if (/\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file))
        files.push(`${root}/${file}`);
  }
  return files.filter((file) => statSync(file).isFile());
}

/** The classes of `css` that no element of the `sources` is given. */
function unread(css: string, sources: string[]): string[] {
  const words = new Set<string>();
  const prefixes: string[] = [];
  for (const source of sources) {
    const tokens = classNameTokens(source);
    for (const word of tokens.words) words.add(word);
    prefixes.push(...tokens.prefixes);
  }
  return classesOf(css).filter(
    (name) =>
      !words.has(name) && !prefixes.some((prefix) => name.startsWith(prefix)),
  );
}

describe("tv.css after globals.css", () => {
  it("globals.css does not exist", () => {
    expect(existsSync(new URL("./globals.css", import.meta.url))).toBe(false);
  });

  it("layout.tsx imports exactly ./admin.css then ./tv.css", () => {
    const layout = readFileSync(
      new URL("./layout.tsx", import.meta.url),
      "utf8",
    );
    expect(
      [...layout.matchAll(/^import\s+"([^"]+\.css)";/gm)].map(
        (match) => match[1],
      ),
    ).toEqual(["./admin.css", "./tv.css"]);
  });

  // A wall display renders with these, outside every surface root too
  // (TV mode's loading state, the kiosk's buttons): the list is what moved,
  // in globals.css's order; a rule joins or leaves it only on purpose.
  it("the moved section holds exactly the moved selectors", () => {
    const themePreview = [
      ".theme-preview",
      ".theme-preview-header",
      ".theme-preview-title",
      ".theme-preview-clock",
      ".theme-preview-grid",
      ".theme-preview-widget",
      ".theme-preview-metric",
      ".theme-preview-line",
      ".theme-preview-bar",
      ".theme-preview-grid > .theme-preview-metric:nth-child(1)",
      ".theme-preview-grid > .theme-preview-metric:nth-child(2)",
      ".theme-preview .tp-label",
      ".theme-preview .tp-muted",
      ".theme-preview .tp-value",
      ".theme-preview .tp-up, .theme-preview .tp-down, .theme-preview .tp-warning",
      ".theme-preview .tp-up",
      ".theme-preview .tp-down",
      ".theme-preview .tp-warning",
      ".theme-preview .tp-spark",
      ".theme-preview .tp-spark polyline",
      ".theme-preview .tp-chart",
      ".theme-preview .tp-area",
      ".theme-preview .tp-line",
      ".theme-preview .tp-previous",
      ".theme-preview .tp-axis",
      ".theme-preview .tp-axis-label",
      ".theme-preview .tp-bars",
      ".theme-preview .tp-bars li",
      ".theme-preview .tp-bar-label",
      ".theme-preview .tp-bar-track",
      ".theme-preview .tp-bar",
      ".theme-preview .tp-bar-value",
    ];
    expect(selectorsOf(movedSection(tv))).toEqual([
      ":root",
      ".visually-hidden",
      "button.primary",
      "button.primary:hover:not(:disabled)",
      ".muted",
      ".tile-grid",
      ".tile",
      ".tile-skeleton",
      ".sparkline",
      ".sparkline svg",
      ...themePreview,
      ".device-screen",
      ".device-viewport",
      ".device-viewport--scroll",
    ]);
  });

  // The old tokens outside a surface root: what a moved rule reads (TV
  // mode's loading state: --muted, --raised, --border, --size-13; the
  // kiosk's button: --accent-fill) and --font-mono, which Tailwind's
  // font-mono in the admin reads (this unlayered rule beats its theme
  // layer). Inside a surface every old token is declared on its root.
  it("the moved :root block declares exactly the tokens still read outside a root", () => {
    const root = /:root\s*\{([^}]*)\}/.exec(
      movedSection(tv).replace(/\/\*[\s\S]*?\*\//g, ""),
    )?.[1];
    expect(
      [...(root ?? "").matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]),
    ).toEqual([
      "--raised",
      "--border",
      "--muted",
      "--accent-fill",
      "--size-13",
      "--font-mono",
    ]);
  });

  it("defines no class of the old removed list and no heading of the old REMOVED_SECTIONS", () => {
    const found = REMOVED_ADMIN_CLASSES.filter(
      (name) => !ROOT_LIMITED_COPIES.includes(name),
    ).filter((name) => definesClass(tv, name));
    expect(found).toEqual([]);
    // A kept copy is named only in selectors limited to a surface root.
    for (const name of ROOT_LIMITED_COPIES)
      for (const selector of selectorsOf(tv).filter((s) =>
        new RegExp(`\\.${name}(?![a-z0-9_-])`).test(s),
      ))
        expect(selector, name).toMatch(/:where\(\s*\.tv,/);
    for (const { heading, classes } of REMOVED_SECTIONS) {
      expect(tv, heading).not.toContain(heading);
      for (const name of classes)
        expect(definesClass(tv, name), name).toBe(false);
    }
  });

  // A rule whose last reader went would linger: every class the moved
  // section names is given to an element by a file of the surfaces.
  it("every class of the moved section has a reader in the dashboard surfaces", () => {
    const files = surfaceFiles();
    expect(files.length).toBeGreaterThan(20);
    expect(
      unread(
        movedSection(tv),
        files.map((file) => readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });

  it("finds a class with no reader", () => {
    const css = ".a, .b-x > .c { margin: 0; } /* .d {} */ .e { margin: 0; }";
    expect(classesOf(css)).toEqual(["a", "b-x", "c", "e"]);
    expect(
      unread(css, [
        'const a = <p className="a c" />;',
        "const b = <p className={`b-${kind}`} />;",
        'const t = t("e");',
      ]),
    ).toEqual(["e"]);
  });

  it("the selector reader finds a class where it is", () => {
    const fixture = [
      "/* .ghost { color: red } */",
      ":root { --x: 1px; }",
      ".a { color: red; }",
      "/* ─── Moved from globals.css (stage 6): not limited to a root ─── */",
      ".fx-badge,",
      ".fx-badge--warn > p { margin: 0; }",
      "/* .ghost-in-section { margin: 0 } */",
      ".theme-preview .tp-x { margin: 0; }",
      "/* ─── Next ─── */",
      ".after { margin: 0; }",
    ].join("\n");
    expect(selectorsOf(movedSection(fixture))).toEqual([
      ".fx-badge, .fx-badge--warn > p",
      ".theme-preview .tp-x",
    ]);
    expect(definesClass(fixture, "fx-badge")).toBe(true);
    expect(definesClass(fixture, "fx-")).toBe(true);
    expect(definesClass(fixture, "after")).toBe(true);
    expect(definesClass(fixture, "ghost")).toBe(false);
    expect(definesClass(fixture, "fx")).toBe(false);
    // `.theme-` does not count the preview's own classes.
    expect(definesClass(fixture, "theme-")).toBe(false);
    expect(movedSection(".a { color: red; }")).toBe("");
  });
});
