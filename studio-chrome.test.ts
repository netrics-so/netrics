import { existsSync, readdirSync, readFileSync } from "node:fs";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { classNameTokens } from "./apps/web/src/lib/class-name-tokens";

// The Studio's chrome after stage 5 (web UI redesign): every icon is the
// package's Icon with a name and a tooltip, never a Unicode glyph, and no
// element carries a native `title` (spec "What is deleted at the end of the
// stage, and the guards"). Tests aside: they name what they press.
const STUDIO = "apps/web/src/components/studio-editor";

const files = (readdirSync(STUDIO, { recursive: true }) as string[])
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
  .map((file) => `${STUDIO}/${file}`);

/** The Studio's catalogs: the words its bar and panels render. */
const CATALOGS = [
  "apps/web/src/messages/studio/en.ts",
  "apps/web/src/messages/studio/de.ts",
];

/** The glyphs the old Studio drew as icons. */
const GLYPHS = /[↶↷▶⚠✓ℹ←→]/u;

/**
 * JSX text and JSX attribute strings as the browser shows them: the
 * parser keeps character references raw (`&#10003;`, `&rarr;`), so they
 * are decoded before the glyph test (Task 21 re-review, N3). The named
 * ones listed are those that spell a glyph of `GLYPHS`.
 */
const NAMED: Record<string, string> = {
  larr: "←",
  leftarrow: "←",
  LeftArrow: "←",
  rarr: "→",
  rightarrow: "→",
  RightArrow: "→",
  check: "✓",
  checkmark: "✓",
  blacktriangleright: "▶",
};
function decodeReferences(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#[xX]([\da-fA-F]+)|([A-Za-z][A-Za-z\d]*));/g,
    (whole, decimal?: string, hex?: string, name?: string) =>
      decimal
        ? String.fromCodePoint(Number(decimal))
        : hex
          ? String.fromCodePoint(Number.parseInt(hex, 16))
          : (NAMED[name!] ?? whole),
  );
}

/** A source file as the TypeScript parser reads it. */
function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

/**
 * The strings and JSX texts of a source that hold a glyph. The parser's
 * nodes, so a comment never counts and a `//` inside a string or an
 * attribute (`href="https://…"`) hides nothing. The arrow keys in a
 * shortcut's keys ("←↑→↓", shown in a `Kbd` like "⌘Z") are key names, not
 * icons.
 */
function glyphsIn(file: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      const jsx =
        ts.isJsxText(node) ||
        (ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent));
      const value = (jsx ? decodeReferences(node.text) : node.text).replaceAll(
        "←↑→↓",
        "",
      );
      if (GLYPHS.test(value)) found.push(value.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file, text));
  return found;
}

/**
 * The components whose `title` prop is their heading or name, not passed
 * on as a DOM `title` attribute: each takes `title` out of its props
 * before it spreads the rest on an element (checked in packages/ui/src and
 * the app). Where such a heading is cut, `Truncate` gives the cut text a
 * native title (InspectorPanel, MediaCard below): that is the spec's one
 * exception, not the prop passed on.
 * - InspectorSection, InspectorPanel, IssueList, Banner, EmptyState: the
 *   heading's text (InspectorPanel cuts it with `Truncate`, the spec's one
 *   exception).
 * - MediaCard: the card's heading and link name; a cut title is the
 *   native title of its link, as `Truncate` does (media-card.tsx).
 * - GuardedFlyout (the app's, passes FlyoutProps to Flyout): the flyout's
 *   heading.
 * - StudioProblems (the app's): passes `title` to IssueList.
 * Any other element or component fails: Button and IconButton pass the
 * rest of their props to the native `<button>`, so `title` there is the
 * attribute. A `title` a spread can give (`{...{ title }}`,
 * `{...(cut ? { title } : {})}`) fails too; one inside a spread variable
 * (`{...props}`) cannot be seen here. Each allowed tag must be imported
 * under its own name from its module.
 */
const TITLE_IS_A_HEADING: Record<string, (module: string) => boolean> = {
  Banner: (module) => module === "@netrics/ui/components/banner",
  EmptyState: (module) => module === "@netrics/ui/components/empty-state",
  GuardedFlyout: (module) => module === "@/components/guarded-flyout",
  InspectorPanel: (module) =>
    module === "@netrics/ui/components/inspector-panel",
  InspectorSection: (module) =>
    module === "@netrics/ui/components/inspector-section",
  IssueList: (module) => module === "@netrics/ui/components/issue-list",
  MediaCard: (module) => module === "@netrics/ui/components/media-card",
  StudioProblems: (module) =>
    module.startsWith(".") && module.endsWith("/studio-problems"),
};

/**
 * The components a file imports under their own name, with the module
 * they come from: an allow-listed tag counts only when it is that
 * component (Task 21 re-review, N2), not a local one or an alias
 * (`import { Button as Banner }`).
 */
function importedComponents(source: ts.SourceFile): Map<string, string> {
  const found = new Map<string, string>();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements)
      if (!element.propertyName)
        found.set(element.name.text, statement.moduleSpecifier.text);
  }
  return found;
}

/** A property's name as written (`title`, `"title"`, `['title']`). */
function propertyName(name: ts.PropertyName | undefined): string | null {
  if (!name) return null;
  if (
    ts.isIdentifier(name) ||
    ts.isStringLiteralLike(name) ||
    ts.isNumericLiteral(name)
  )
    return name.text;
  if (
    ts.isComputedPropertyName(name) &&
    ts.isStringLiteralLike(name.expression)
  )
    return name.expression.text;
  return null;
}

/**
 * Whether a spread's expression can give a `title`: an object literal
 * with one, through parentheses, `as`, either branch of `? :` and either
 * side of `&&`, `||` and `??` (Task 21 re-review, N1:
 * `{...(cut ? { title: name } : {})}`). A variable (`{...props}`) cannot
 * be seen here.
 */
function spreadsTitle(expression: ts.Expression): boolean {
  if (
    ts.isParenthesizedExpression(expression) ||
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isNonNullExpression(expression)
  )
    return spreadsTitle(expression.expression);
  if (ts.isConditionalExpression(expression))
    return (
      spreadsTitle(expression.whenTrue) || spreadsTitle(expression.whenFalse)
    );
  if (
    ts.isBinaryExpression(expression) &&
    [
      ts.SyntaxKind.AmpersandAmpersandToken,
      ts.SyntaxKind.BarBarToken,
      ts.SyntaxKind.QuestionQuestionToken,
    ].includes(expression.operatorToken.kind)
  )
    return spreadsTitle(expression.left) || spreadsTitle(expression.right);
  if (ts.isObjectLiteralExpression(expression))
    return expression.properties.some((property) =>
      ts.isSpreadAssignment(property)
        ? spreadsTitle(property.expression)
        : propertyName(property.name) === "title",
    );
  return false;
}

/** The elements that get a `title` the guard does not allow. */
function titledElements(file: string, text: string): string[] {
  const source = parse(file, text);
  const imported = importedComponents(source);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const titled = node.attributes.properties.some(
        (attribute) =>
          (ts.isJsxAttribute(attribute) &&
            attribute.name.getText(source) === "title") ||
          (ts.isJsxSpreadAttribute(attribute) &&
            spreadsTitle(attribute.expression)),
      );
      const module = imported.get(tag);
      const heading =
        module !== undefined && TITLE_IS_A_HEADING[tag]?.(module) === true;
      if (titled && !heading) found.push(`<${tag} title>`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("the Studio's chrome", () => {
  it("draws no glyph as an icon (↶ ↷ ▶ ⚠ ✓ ℹ ← →)", () => {
    const found = [...files, ...CATALOGS].flatMap((file) =>
      glyphsIn(file, readFileSync(file, "utf8")).map(
        (value) => `${file}: ${value}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("sets no title attribute on an element", () => {
    const found = files.flatMap((file) =>
      titledElements(file, readFileSync(file, "utf8")).map(
        (element) => `${file}: ${element}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("finds a glyph where it is", () => {
    expect(
      glyphsIn(
        "x.tsx",
        'const undo = "↶ Undo";\n// a → b\n/* ✓ */\nconst a = <a href="https://x.dev">→</a>;\n',
      ),
    ).toEqual(["↶ Undo", "→"]);
    expect(glyphsIn("x.ts", "const a = `${n} ✓ Saved`;\n")).toEqual([
      "✓ Saved",
    ]);
    expect(glyphsIn("x.tsx", 'const keys = ["←↑→↓", "⇧←↑→↓"];\n')).toEqual([]);
    // Character references are what the browser shows (N3).
    expect(
      glyphsIn(
        "x.tsx",
        'const a = <span>&#10003;</span>;\nconst b = <span>&rarr; next</span>;\nconst c = <i aria-label="&#x2190;" />;\nconst d = <span>&amp; more</span>;\n',
      ),
    ).toEqual(["✓", "→ next", "←"]);
  });

  it("finds a title where it is", () => {
    expect(
      titledElements(
        "x.tsx",
        [
          'import { Banner } from "@netrics/ui/components/banner";',
          'import { InspectorSection } from "@netrics/ui/components/inspector-section";',
          'const a = <button title="Save" />;',
          'const b = <IconButton icon="undo" label="Undo" title="Undo" />;',
          'const c = <Button title="Save">Save</Button>;',
          "const d = <span\n  title={name}\n>x</span>;",
          "const e = <span {...{ title }} />;",
          'const f = <Banner tone="info" title="Saved" />;',
          'const g = <InspectorSection title="Look">x</InspectorSection>;',
          // N1: through parentheses and branches, quoted names.
          'const h = <IconButton icon="x" label="X" {...(cut ? { title: name } : {})} />;',
          "const i = <span {...({ title })} />;",
          'const j = <span {...{ "title": x }} />;',
          "const k = <span {...(cut && { ...{ title } })} />;",
          "const l = <span {...props} />;",
        ].join("\n"),
      ),
    ).toEqual([
      "<button title>",
      "<IconButton title>",
      "<Button title>",
      "<span title>",
      "<span title>",
      "<IconButton title>",
      "<span title>",
      "<span title>",
      "<span title>",
    ]);
  });

  it("allows a heading's title only for the component imported under its name", () => {
    // N2: an alias or a local component of the same name is not the one
    // the allow-list vouches for.
    expect(
      titledElements(
        "x.tsx",
        [
          'import { Banner } from "@netrics/ui/components/banner";',
          'import { Button as EmptyState } from "@netrics/ui/components/button";',
          'import { StudioProblems } from "./studio-problems";',
          'const a = <Banner tone="info" title="Saved" />;',
          'const b = <EmptyState title="Nothing" />;',
          'const c = <StudioProblems title="Before you save" />;',
          "function IssueList(p: { title: string }) { return <p {...p} />; }",
          'const d = <IssueList title="x" />;',
        ].join("\n"),
      ),
    ).toEqual(["<EmptyState title>", "<IssueList title>"]);
  });
});

// The old Studio CSS (app/styles/studio.css, and the Studio's sections of
// globals.css) went in stage 5; globals.css itself in stage 6. These
// guards, from the deleted globals-css.test.ts, keep it gone.

/**
 * The classes app/styles/studio.css styled, deleted with it (stage 5): the
 * Studio's chrome before the rebuild.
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

/** The .ts and .tsx files under a folder, tests included or not. */
function sources(root: string, tests: boolean): string[] {
  return (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .filter((file) => tests || !/\.test\.tsx?$/.test(file))
    .map((file) => `${root}/${file}`);
}

/**
 * Whether a string literal or template of the code (the TypeScript parser's,
 * so comments, JSX text and apostrophes in them are not literals) names
 * `studio-page` as a class word.
 */
function carriesStudioPage(file: string, text: string): boolean {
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
  visit(parse(file, text));
  return found;
}

/**
 * The classes the rules of a stylesheet's section "Moved from globals.css"
 * name, comments aside: what globals.css left to tv.css, not limited to a
 * surface root, so a Studio element carrying one would take its look.
 */
function movedSectionClasses(css: string): string[] {
  const heading = "/* ─── Moved from globals.css (stage 6)";
  const at = css.indexOf(heading);
  if (at < 0) return [];
  const next = css.indexOf("/* ─── ", at + heading.length);
  const section = css
    .slice(at, next < 0 ? css.length : next)
    .replace(/\/\*[\s\S]*?\*\//g, "");
  return [
    ...new Set(
      [...section.matchAll(/([^{}]+)\{/g)].flatMap((match) =>
        [...match[1]!.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]!),
      ),
    ),
  ];
}

/**
 * The device screens are surface markup the Studio's format preview renders
 * on purpose (`.device-screen` > `.device-viewport`, se/stage/
 * format-preview.tsx).
 */
const DEVICE_SCREEN_CLASSES = [
  "device-screen",
  "device-viewport",
  "device-viewport--scroll",
];

describe("the old Studio CSS stays gone", () => {
  it("no file under se/ names a class of the old Studio CSS", () => {
    // The Studio's old stylesheet, and every class globals.css left to
    // tv.css's moved section but the device screens.
    const moved = movedSectionClasses(
      readFileSync("apps/web/src/app/tv.css", "utf8"),
    ).filter((name) => !DEVICE_SCREEN_CLASSES.includes(name));
    const old = new Set([...STUDIO_CSS_CLASSES, ...moved]);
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

  it("reads the classes of tv.css's moved section", () => {
    const moved = movedSectionClasses(
      readFileSync("apps/web/src/app/tv.css", "utf8"),
    );
    for (const name of [
      "muted",
      "tile",
      "tile-skeleton",
      "sparkline",
      "visually-hidden",
      "primary",
      "theme-preview",
      "tp-label",
      ...DEVICE_SCREEN_CLASSES,
    ])
      expect(moved, name).toContain(name);
    // Only that section: a class of another section is not read.
    expect(moved).not.toContain("tv");
    expect(
      movedSectionClasses(
        "/* .a {} */\n.b { x: 1 }\n/* ─── Moved from globals.css (stage 6): x */\n/* .c {} */\n.d > .e, f.g:hover { x: 1 }\n/* ─── Next */\n.h { x: 1 }\n",
      ),
    ).toEqual(["d", "e", "g"]);
    expect(movedSectionClasses(".a { x: 1 }")).toEqual([]);
  });

  it("reads className values, props, templates and cn arguments", () => {
    const tokens = classNameTokens(
      'a = <p className="tile muted" />; b = { className: "x" }; ' +
        "c = <p className={cn(`fx-${kind}`, open && 'y')} />; d = t(\"label\");",
    );
    expect([...tokens.words].sort()).toEqual(["muted", "tile", "x", "y"]);
    expect(new Set(tokens.prefixes)).toEqual(new Set(["fx-"]));
  });

  it("no element in web/ carries studio-page", () => {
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

  it("web/app/styles/ does not exist", () => {
    expect(existsSync("apps/web/src/app/styles")).toBe(false);
  });
});

// The Studio's lines and chrome come from the package (#1468, #1469): a
// note, a warning or an error under a field or in a panel is an
// InlineMessage, never a hand-built line with its own role and type, and
// an icon link or a stand-in icon button is an IconButton. These guards
// read the parser's nodes, so a comment never counts.

/** The words a role attribute can give: its string, or any string in its expression. */
function roleWords(initializer: ts.JsxAttributeValue | undefined): string[] {
  if (!initializer) return [];
  if (ts.isStringLiteral(initializer)) return [initializer.text];
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(initializer);
  return found;
}

/** Whether an element's className holds the word `sr-only` (a hidden announcer). */
function screenReaderOnly(
  attributes: ts.JsxAttributes,
  source: ts.SourceFile,
): boolean {
  return attributes.properties.some(
    (attribute) =>
      ts.isJsxAttribute(attribute) &&
      attribute.name.getText(source) === "className" &&
      attribute.initializer !== undefined &&
      roleWords(attribute.initializer).some((value) =>
        value.split(/\s+/).includes("sr-only"),
      ),
  );
}

/**
 * The native elements (`<p>`, `<span>`, `<div>`) a file gives the role
 * "alert" or "status", as a string or a branch of its expression
 * (`role={cut ? "status" : undefined}`): a hand-built live line. A hidden
 * announcer (`sr-only`, it shows nothing) is not a line. A role a
 * variable carries (`role={role}`) cannot be seen here.
 */
function handBuiltLiveLines(file: string, text: string): string[] {
  const source = parse(file, text);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (/^[a-z]/.test(tag) && !screenReaderOnly(node.attributes, source))
        for (const attribute of node.attributes.properties)
          if (
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText(source) === "role"
          )
            for (const word of roleWords(attribute.initializer))
              if (word === "alert" || word === "status")
                found.push(`<${tag} role="${word}">`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * The raw 13 px and 11 px type a file names in its strings and templates
 * (`text-[13px]`, `max-phone:text-[11px]`, `text-[13px]/5`, `text-[11px]!`):
 * the sizes the Studio styled its lines and chrome with by hand. A line
 * is an InlineMessage (12 px); other text takes a step of the package's
 * type scale (`text-xs`, `text-sm`, `text-2xs`) or the package part that
 * sets it.
 */
function rawSmallType(file: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      for (const match of node.text.matchAll(
        /(?:^|[\s:])!?(text-\[1[13]px\])(?=[\s/!]|$)/g,
      ))
        found.push(match[1]!);
    ts.forEachChild(node, visit);
  };
  visit(parse(file, text));
  return found;
}

/** Where a source names `iconButtonClasses` in its code (an import, a call). */
function namesIconButtonClasses(file: string, text: string): number {
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === "iconButtonClasses") count++;
    ts.forEachChild(node, visit);
  };
  visit(parse(file, text));
  return count;
}

describe("the Studio's lines and chrome are the package's", () => {
  it("no hand-built paragraph with role alert or status in se/", () => {
    const found = files.flatMap((file) =>
      handBuiltLiveLines(file, readFileSync(file, "utf8")).map(
        (line) => `${file}: ${line}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("finds a hand-built live line where it is", () => {
    expect(
      handBuiltLiveLines(
        "x.tsx",
        [
          '// <p role="alert">x</p>',
          'const a = <p role="alert" className="text-bad">x</p>;',
          "const b = <span\n  role='status'\n/>;",
          'const c = <div role={cut ? "status" : undefined}>x</div>;',
          'const d = <p role="status" className="sr-only">{said}</p>;',
          'const e = <InlineMessage tone="bad" live="alert">x</InlineMessage>;',
          'const f = <Banner role="status" title="x" />;',
          'const g = <div role="group" aria-label="x" />;',
          "const h = <p role={role}>x</p>;",
          'const i = <p className={cn("m-0", "sr-only")} role="status" />;',
        ].join("\n"),
      ),
    ).toEqual([
      '<p role="alert">',
      '<span role="status">',
      '<div role="status">',
    ]);
  });

  it("no text-[13px] or text-[11px] in se/", () => {
    const found = sources(STUDIO, false).flatMap((file) =>
      rawSmallType(file, readFileSync(file, "utf8")).map(
        (size) => `${file}: ${size}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("finds raw 13 px and 11 px type where it is", () => {
    expect(
      rawSmallType(
        "x.tsx",
        [
          "// text-[13px] in a comment",
          'const a = <p className="m-0 text-[13px] text-ink-muted" />;',
          "const b = cn(TILE, `h-auto ${x} max-phone:text-[11px]`);",
          'const c = { className: "text-[11px] leading-4" };',
          'const d = <p className="text-xs text-2xs text-[12px] text-[130px]" />;',
          // With a line height, and important (Tailwind v4's suffix and
          // its old prefix).
          'const f = <p className="text-[13px]/5 text-[11px]! !text-[13px]" />;',
          "const e = <p>Use text-[13px] here</p>;",
        ].join("\n"),
      ),
    ).toEqual([
      "text-[13px]",
      "text-[11px]",
      "text-[11px]",
      "text-[13px]",
      "text-[11px]",
      "text-[13px]",
    ]);
  });

  it("iconButtonClasses is used only inside the package", () => {
    const found = [...sources("apps/web/src", true), ...sources("e2e", true)]
      .filter((file) =>
        namesIconButtonClasses(file, readFileSync(file, "utf8")),
      )
      .map((file) => file);
    expect(found).toEqual([]);
  });

  it("finds iconButtonClasses where it is named", () => {
    expect(
      namesIconButtonClasses(
        "x.tsx",
        [
          'import { IconButton, iconButtonClasses } from "@netrics/ui/components/icon-button";',
          "// iconButtonClasses in a comment",
          'const a = <Link className={iconButtonClasses("ghost")} />;',
          'const b = "iconButtonClasses";',
        ].join("\n"),
      ),
    ).toBe(2);
    expect(
      namesIconButtonClasses(
        "x.tsx",
        'const a = <IconButton asChild icon="chevron-left" label="Back"><Link href="/" /></IconButton>;\n',
      ),
    ).toBe(0);
  });
});
