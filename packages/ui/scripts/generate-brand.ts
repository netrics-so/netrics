/*
 * `pnpm --filter @netrics/ui brand:generate`: rewrites
 * src/brand/generated.ts from the SVG copies in src/brand/ (README
 * "Logo"). Run it after copying a file from netrics-so/brand again.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

import { generateBrandModule } from "../src/brand/generate.ts";

const folder = new URL("../src/brand/", import.meta.url);
const copies = readdirSync(folder)
  .filter((file) => file.endsWith(".svg"))
  .map((file) => ({
    file,
    text: readFileSync(new URL(file, folder), "utf8"),
  }));
writeFileSync(
  new URL("generated.ts", folder),
  generateBrandModule(copies),
  "utf8",
);
console.log(`Wrote src/brand/generated.ts from ${copies.length} copies.`);
