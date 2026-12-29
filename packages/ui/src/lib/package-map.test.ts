import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import ts from "typescript";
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
      ["components", "lib"]
        .flatMap((dir) =>
          ["", ".test", ".test.ts", ".test.tsx"].map(
            (end) => `#${dir}/*${end}`,
          ),
        )
        .sort(),
    );
    expect(
      Object.keys(manifest.exports).filter((key) => key !== "./styles.css"),
    ).toEqual([
      "./components/*.test",
      "./components/*.test.ts",
      "./components/*.test.tsx",
      "./components/field-message",
      "./components/input-code",
      "./components/pane-divider",
      "./components/reveal-toggle",
      "./components/*",
      "./lib/*.test",
      "./lib/*.test.ts",
      "./lib/*.test.tsx",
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
      expect(manifest.imports[`#${dir}/*`]).toEqual(target);
      for (const end of [".test", ".test.ts", ".test.tsx"]) {
        expect(manifest.exports[`./${dir}/*${end}`]).toBeNull();
        expect(manifest.imports[`#${dir}/*${end}`]).toBeNull();
      }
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

  // Resolved by Node's own resolver (the "default" target a bundler
  // follows), not imported: importing a test file throws anyway.
  const resolve = createRequire(
    new URL("../../package.json", import.meta.url),
  ).resolve;

  it("resolves a module and the package's own name through the map", () => {
    expect(resolve("#lib/cn.ts")).toMatch(/src\/lib\/cn\.ts$/);
    expect(resolve("@netrics/ui/components/button.tsx")).toMatch(
      /src\/components\/button\.tsx$/,
    );
  });

  it.each([
    "#lib/cn.test.ts",
    "#components/button.test.tsx",
    "@netrics/ui/lib/cn.test.ts",
    "@netrics/ui/components/button.test.tsx",
  ])("refuses a test file named with its extension: %s", (specifier) => {
    expect(() => resolve(specifier)).toThrow();
  });
});

// Consumed as source, never from a build: checking its types writes
// nothing (no `dist` of declarations nobody reads).
describe("@netrics/ui type check", () => {
  const read = (path: string) => {
    const file = new URL(path, import.meta.url);
    const config = ts.getParsedCommandLineOfConfigFile(
      file.pathname,
      {},
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
    );
    if (!config) throw new Error(`cannot read ${path}`);
    return config;
  };

  it("emits nothing and is no project reference of the root", () => {
    const { options } = read("../../tsconfig.json");
    expect(options.noEmit).toBe(true);
    expect(options.composite).toBeFalsy();
    expect(options.outDir).toBeUndefined();
    const root = read("../../../../tsconfig.json");
    expect(
      (root.projectReferences ?? []).map((reference) => reference.path),
    ).not.toContainEqual(expect.stringMatching(/packages\/ui$/));
  });

  it("is still type-checked by the root typecheck", () => {
    const scripts = (
      JSON.parse(
        readFileSync(
          new URL("../../../../package.json", import.meta.url),
          "utf8",
        ),
      ) as { scripts: Record<string, string> }
    ).scripts;
    expect(scripts.typecheck).toContain("tsc -p packages/ui");
  });
});
