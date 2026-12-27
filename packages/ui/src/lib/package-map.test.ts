import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// packages/ui is consumed as source (ADR 0033). Its exports and imports
// resolve .tsx and .ts files in components and lib: bundlers through
// the extensionless "default" target, TypeScript through the "types" list.
// Test files are never exposed.
const manifest = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as {
  exports: Record<string, unknown>;
  imports: Record<string, unknown>;
};

describe("@netrics/ui package map", () => {
  it("maps no other folder (hooks live in lib)", () => {
    expect(Object.keys(manifest.imports).sort()).toEqual(
      ["#components/*", "#components/*.test", "#lib/*", "#lib/*.test"].sort(),
    );
    expect(
      Object.keys(manifest.exports).filter((key) => key !== "./styles.css"),
    ).toEqual([
      "./components/*.test",
      "./components/field-message",
      "./components/input-code",
      "./components/pane-divider",
      "./components/reveal-toggle",
      "./components/*",
      "./lib/*.test",
      "./lib/*",
    ]);
  });

  it("keeps the shared parts of labelled controls internal", () => {
    // Pages get other forms of field from Field's props (labelHidden,
    // actions), not by rebuilding one from its parts.
    expect(manifest.exports["./components/field-message"]).toBeNull();
  });

  it("exports InlineMessage and MediaField to pages, the field's own lines staying internal", async () => {
    for (const name of ["inline-message", "media-field"]) {
      expect(manifest.exports[`./components/${name}`]).toBeUndefined();
      const loaded = (await load(`#components/${name}`)) as Record<
        string,
        unknown
      >;
      expect(Object.keys(loaded)).toEqual(
        name === "inline-message" ? ["InlineMessage"] : ["MediaField"],
      );
    }
  });

  it("keeps Input's client part internal (pages use Input variant=code)", () => {
    expect(manifest.exports["./components/input-code"]).toBeNull();
  });

  it("keeps the pane divider internal (pages use SplitPane and StageFrame)", () => {
    expect(manifest.exports["./components/pane-divider"]).toBeNull();
  });

  it("keeps the show/hide fields' shared toggle internal (pages use the fields)", () => {
    expect(manifest.exports["./components/reveal-toggle"]).toBeNull();
  });

  it.each(["components", "lib"])(
    "maps %s to .tsx and .ts sources and hides tests",
    (dir) => {
      const target = {
        types: [`./src/${dir}/*.tsx`, `./src/${dir}/*.ts`],
        default: `./src/${dir}/*`,
      };
      expect(manifest.exports[`./${dir}/*`]).toEqual(target);
      expect(manifest.exports[`./${dir}/*.test`]).toBeNull();
      expect(manifest.imports[`#${dir}/*`]).toEqual(target);
      expect(manifest.imports[`#${dir}/*.test`]).toBeNull();
    },
  );

  // Specifiers in variables: resolved at run time by Vite, as a bundler
  // would, and not by the type checker (which refuses the test file too).
  const load = (specifier: string) => import(/* @vite-ignore */ specifier);

  it("resolves a module through the map", async () => {
    const { cn } = (await load("#lib/cn")) as typeof import("./cn");
    expect(cn("rounded-card", "rounded-control")).toBe("rounded-control");
  });

  it("refuses test files", async () => {
    await expect(load("#lib/cn.test")).rejects.toThrow();
  });
});
