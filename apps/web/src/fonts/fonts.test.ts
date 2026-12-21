import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The brand settles the typeface (Manrope, netrics-so/brand's BRAND.md)
// and the accent (none: ink), decided on 2026-12-21. The gallery's look
// switcher and the three candidate typefaces it loaded were the decision
// aid and are gone; nothing may bring them back through an import.
const src = new URL("../", import.meta.url);

function sources(path: string): string[] {
  return readdirSync(new URL(path, src)).flatMap((name) => {
    const child = `${path}${name}`;
    if (statSync(new URL(child, src)).isDirectory())
      return sources(`${child}/`);
    return /\.(ts|tsx|css)$/.test(name) && !name.endsWith(".test.ts")
      ? [child]
      : [];
  });
}

describe("fonts", () => {
  it("no file imports fonts/candidates or look-switcher", () => {
    const offenders = sources("").filter((file) =>
      /fonts\/candidates|look-switcher/.test(
        readFileSync(new URL(file, src), "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
    expect(existsSync(new URL("fonts/candidates", src))).toBe(false);
  });
});
