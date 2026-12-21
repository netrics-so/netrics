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

  it("the flip keeps the brand's motion: its two curves, each half of --dur-flip, one after the other", () => {
    // The brand's file loops every 4 s: the top half falls from 70 % to
    // 80 %, the bottom half lands from 80 % to 90 %: 0.4 s each, 0.8 s in
    // all, which is --dur-flip.
    const motion = readFileSync(
      new URL("motion/netrics-flip.svg", folder),
      "utf8",
    );
    const curve = (name: string, text: string) =>
      new RegExp(`${name}[^}]*?cubic-bezier\\(([^)]*)\\)`)
        .exec(text)![1]!
        .split(",")
        .map(Number);
    expect(motion).toContain(
      "@keyframes fall{0%,70%{transform:scaleY(1)}80%,100%{transform:scaleY(0)}}",
    );
    expect(motion).toContain(
      "@keyframes land{0%,80%{transform:scaleY(0)}90%,100%{transform:scaleY(1)}}",
    );
    expect(motion).toMatch(/\.fall\{animation:fall 4s /);
    expect(motion).toMatch(/\.land\{animation:land 4s /);
    const styles = readFileSync(
      new URL("../styles/styles.css", folder),
      "utf8",
    );
    const fall = /@keyframes flip-fall \{[\s\S]*?\n {2}\}/.exec(styles)![0];
    const land = /@keyframes flip-land \{[\s\S]*?\n {2}\}/.exec(styles)![0];
    expect(curve("animation-timing-function:", fall)).toEqual(
      curve("\\.fall\\{animation:fall 4s", motion),
    );
    expect(curve("animation-timing-function:", land)).toEqual(
      curve("\\.land\\{animation:land 4s", motion),
    );
    expect(fall).toMatch(/0% \{\s*scale: 1 1;/);
    expect(fall).toMatch(/50%,\s*100% \{\s*scale: 1 0;/);
    expect(land).toMatch(/0%,\s*50% \{\s*scale: 1 0;/);
    expect(land).toMatch(/100% \{\s*scale: 1 1;/);
    expect(styles).toContain(
      "--animate-flip-fall: flip-fall var(--dur-flip) both;",
    );
    expect(styles).toContain(
      "--animate-flip-land: flip-land var(--dur-flip) both;",
    );
    // Reduced motion shows the still symbol: the bottom flap folded.
    expect(motion).toContain(
      "@media (prefers-reduced-motion:reduce){.fall,.land{animation:none}.land{transform:scaleY(0)}}",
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
      // EntryFrame's test checks that its brand surface reads them.
      "components/entry-frame.test.tsx",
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
