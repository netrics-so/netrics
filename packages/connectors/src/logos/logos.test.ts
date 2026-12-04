import { readFileSync, readdirSync } from "node:fs";

import { logoProblems } from "@netrics/connector-sdk";
import { describe, expect, it } from "vitest";

import { hetznerCloudManifest } from "../hetzner-cloud/index.js";
import { httpCheckManifest } from "../http-check/index.js";
import { posthogManifest } from "../posthog/index.js";
import { railwayManifest } from "../railway/index.js";
import {
  HETZNER_CLOUD_LOGO,
  HTTP_CHECK_LOGO,
  LOGO_FILES,
  POSTHOG_LOGO,
  RAILWAY_LOGO,
} from "./index.js";

const folder = new URL("./", import.meta.url);
const svgFiles = readdirSync(folder).filter((name) => name.endsWith(".svg"));
const notice = readFileSync(new URL("LOGOS.md", folder), "utf8");

describe("connector logos (#965)", () => {
  it("embeds every SVG file of the folder word for word", () => {
    expect(Object.keys(LOGO_FILES).sort()).toEqual([...svgFiles].sort());
    for (const file of svgFiles) {
      expect(LOGO_FILES[file]).toBe(
        readFileSync(new URL(file, folder), "utf8").trim(),
      );
    }
  });

  it.each(svgFiles)("%s passes the SDK logo check", (file) => {
    expect(logoProblems(LOGO_FILES[file]!)).toEqual([]);
  });

  it.each(svgFiles)("%s has its source and terms in LOGOS.md", (file) => {
    expect(notice).toContain(`| \`${file}\``);
  });

  it("is the logo of its connector", () => {
    expect(posthogManifest.logo).toBe(POSTHOG_LOGO);
    expect(railwayManifest.logo).toBe(RAILWAY_LOGO);
    expect(hetznerCloudManifest.logo).toBe(HETZNER_CLOUD_LOGO);
    expect(httpCheckManifest.logo).toBe(HTTP_CHECK_LOGO);
  });
});
