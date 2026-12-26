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
      const value = node.text.replaceAll("←↑→↓", "");
      if (GLYPHS.test(value)) found.push(value.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file, text));
  return found;
}

/**
 * The components whose `title` prop is their heading or name and never a
 * DOM `title` attribute: each takes `title` out of its props before it
 * spreads the rest on an element (checked in packages/ui/src and the app).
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
 * attribute. A `title` inside a spread object literal (`{...{ title }}`)
 * fails too; one inside a spread variable (`{...props}`) cannot be seen
 * here.
 */
const TITLE_IS_A_HEADING = new Set([
  "Banner",
  "EmptyState",
  "GuardedFlyout",
  "InspectorPanel",
  "InspectorSection",
  "IssueList",
  "MediaCard",
  "StudioProblems",
]);

/** The elements that get a `title` the guard does not allow. */
function titledElements(file: string, text: string): string[] {
  const source = parse(file, text);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const titled = node.attributes.properties.some(
        (attribute) =>
          (ts.isJsxAttribute(attribute) &&
            attribute.name.getText(source) === "title") ||
          (ts.isJsxSpreadAttribute(attribute) &&
            ts.isObjectLiteralExpression(attribute.expression) &&
            attribute.expression.properties.some(
              (property) => property.name?.getText(source) === "title",
            )),
      );
      if (titled && !TITLE_IS_A_HEADING.has(tag)) found.push(`<${tag} title>`);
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
  });

  it("finds a title where it is", () => {
    expect(
      titledElements(
        "x.tsx",
        [
          'const a = <button title="Save" />;',
          'const b = <IconButton icon="undo" label="Undo" title="Undo" />;',
          'const c = <Button title="Save">Save</Button>;',
          "const d = <span\n  title={name}\n>x</span>;",
          "const e = <span {...{ title }} />;",
          'const f = <Banner tone="info" title="Saved" />;',
          'const g = <InspectorSection title="Look">x</InspectorSection>;',
        ].join("\n"),
      ),
    ).toEqual([
      "<button title>",
      "<IconButton title>",
      "<Button title>",
      "<span title>",
      "<span title>",
    ]);
  });
});
