/*
 * How the guard tests read the classes code gives an element (the old CSS's
 * guards in studio-chrome.test.ts and app/tv-css.test.ts): a class built
 * from a template counts, by its prefix. Test support, read by nothing that
 * renders.
 */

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
 * arguments, and the prefixes a template there builds a class from (a
 * class built from a template counts).
 */
export function classNameTokens(text: string): {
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
      prefixes.push(
        ...[...`\`${value}\``.matchAll(/([\w-]+-)\$\{/g)].map((m) => m[1]!),
      );
      for (const word of value.replace(/\$\{[^}]*\}/g, " ").split(/\s+/))
        // A template's own part ("fx-" of `fx-${kind}`) is a prefix above.
        if (word && !/^-|-$/.test(word)) words.add(word);
    }
  return { words, prefixes };
}
