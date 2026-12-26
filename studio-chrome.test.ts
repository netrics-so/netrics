import { readdirSync, readFileSync } from "node:fs";

import ts from "typescript";
import { describe, expect, it } from "vitest";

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
