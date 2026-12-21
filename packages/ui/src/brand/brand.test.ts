import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { generateBrandModule } from "./generate";

// The brand's files are copies of netrics-so/brand (BRAND.md: use the
// files, never redraw or recolour them). The manifest names the commit
// they were copied from and each copy's checksum; a copy edited here, or
// a generated module out of step with the copies, fails.
const folder = new URL("./", import.meta.url);
const manifest = JSON.parse(
  readFileSync(new URL("manifest.json", folder), "utf8"),
) as {
  repository: string;
  commit: string;
  files: { file: string; source: string; sha256: string }[];
};

const sha256 = (url: URL) =>
  createHash("sha256").update(readFileSync(url)).digest("hex");

describe("the brand's copies", () => {
  it("names the brand repository's commit once, at the top", () => {
    expect(manifest.repository).toBe("netrics-so/brand");
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(Object.keys(manifest)).toEqual(["repository", "commit", "files"]);
  });

  it("every copy's sha256 equals the manifest's", () => {
    expect(manifest.files.length).toBeGreaterThan(0);
    for (const entry of manifest.files) {
      expect(entry.source, entry.file).toMatch(/^assets\//);
      expect(sha256(new URL(entry.file, folder)), entry.file).toBe(
        entry.sha256,
      );
    }
  });

  it("lists every SVG in this folder", () => {
    const svgs = readdirSync(folder).filter((name) => name.endsWith(".svg"));
    expect(svgs.sort()).toEqual(
      manifest.files
        .map((entry) => entry.file)
        .filter((file) => !file.includes("/"))
        .sort(),
    );
  });

  it("generated.ts is what the script writes from the copies", () => {
    const copies = readdirSync(folder)
      .filter((file) => file.endsWith(".svg"))
      .map((file) => ({
        file,
        text: readFileSync(new URL(file, folder), "utf8"),
      }));
    expect(readFileSync(new URL("generated.ts", folder), "utf8")).toBe(
      generateBrandModule(copies),
    );
  });

  it("no file in packages/ui/src outside brand/, logo.tsx, entry-frame.tsx and tokens.css names a --brand- token", () => {
    const src = new URL("../", folder);
    const allowed = new Set([
      "brand",
      "components/logo.tsx",
      "components/entry-frame.tsx",
      "styles/tokens.css",
      // The token test checks the four values.
      "styles/tokens.test.ts",
    ]);
    const offenders: string[] = [];
    const walk = (path: string) => {
      for (const name of readdirSync(new URL(path, src))) {
        const child = path ? `${path}/${name}` : name;
        if (allowed.has(child)) continue;
        if (statSync(new URL(child, src)).isDirectory()) walk(child);
        else if (/--brand-/.test(readFileSync(new URL(child, src), "utf8")))
          offenders.push(child);
      }
    };
    walk("");
    expect(offenders).toEqual([]);
  });
});
