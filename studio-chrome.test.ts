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

/** The glyphs the old Studio drew as icons. */
const GLYPHS = /[↶↷▶⚠✓ℹ←→]/u;

/**
 * The places a source names a glyph, comments aside. The arrow keys in a
 * shortcut's keys ("←↑→↓", shown in a `Kbd` like "⌘Z") are key names, not
 * icons.
 */
function glyphsIn(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  return code
    .split("\n")
    .map((line) => line.replaceAll("←↑→↓", ""))
    .filter((line) => GLYPHS.test(line))
    .map((line) => line.trim());
}

/** The intrinsic elements (`<span>`, not `<Banner>`) with a `title`. */
function titledElements(file: string, text: string): string[] {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      const titled = node.attributes.properties.some(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(source) === "title",
      );
      if (/^[a-z]/.test(tag) && titled) found.push(`<${tag} title>`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("the Studio's chrome", () => {
  it("draws no glyph as an icon (↶ ↷ ▶ ⚠ ✓ ℹ ← →)", () => {
    const found = files.flatMap((file) =>
      glyphsIn(readFileSync(file, "utf8")).map((line) => `${file}: ${line}`),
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

  it("finds a glyph and a title where they are", () => {
    // A component's `title` prop is not the attribute; a comment is not code.
    expect(glyphsIn('const undo = "↶ Undo";\n// a → b\n')).toEqual([
      'const undo = "↶ Undo";',
    ]);
    expect(glyphsIn('const keys = ["←↑→↓"];\n')).toEqual([]);
    expect(
      titledElements(
        "x.tsx",
        'const a = <button title="Save" />;\nconst b = <Banner title="Saved" />;\nconst c = <span\n  title={name}\n>x</span>;\n',
      ),
    ).toEqual(["<button title>", "<span title>"]);
  });
});
