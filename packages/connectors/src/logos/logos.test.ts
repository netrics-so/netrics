import { readFileSync, readdirSync } from "node:fs";

import { logoProblems } from "@netrics/connector-sdk";
import { describe, expect, it } from "vitest";

import { appleAdsManifest } from "../apple-ads/index.js";
import { appStoreConnectManifest } from "../app-store-connect/index.js";
import { googlePlayManifest } from "../google-play/index.js";
import { searchConsoleManifest } from "../google-search-console/index.js";
import { hetznerCloudManifest } from "../hetzner-cloud/index.js";
import { httpCheckManifest } from "../http-check/index.js";
import { posthogManifest } from "../posthog/index.js";
import { railwayManifest } from "../railway/index.js";
import { vercelManifest } from "../vercel/index.js";
import {
  GOOGLE_PLAY_LOGO,
  GOOGLE_SEARCH_CONSOLE_LOGO,
  HETZNER_CLOUD_LOGO,
  HTTP_CHECK_LOGO,
  LOGO_FILES,
  POSTHOG_LOGO,
  RAILWAY_LOGO,
  VERCEL_LOGO,
} from "./index.js";

const folder = new URL("./", import.meta.url);
const svgFiles = readdirSync(folder).filter((name) => name.endsWith(".svg"));
const table = readFileSync(new URL("LOGOS.md", folder), "utf8");
const packageRoot = new URL("../../", import.meta.url);
const notice = readFileSync(new URL("NOTICE", packageRoot), "utf8");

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
    expect(table).toContain(`| \`${file}\``);
  });

  it.each([
    [vercelManifest.id, vercelManifest.logo, VERCEL_LOGO],
    [
      searchConsoleManifest.id,
      searchConsoleManifest.logo,
      GOOGLE_SEARCH_CONSOLE_LOGO,
    ],
    [googlePlayManifest.id, googlePlayManifest.logo, GOOGLE_PLAY_LOGO],
    [posthogManifest.id, posthogManifest.logo, POSTHOG_LOGO],
    [railwayManifest.id, railwayManifest.logo, RAILWAY_LOGO],
    [hetznerCloudManifest.id, hetznerCloudManifest.logo, HETZNER_CLOUD_LOGO],
    [httpCheckManifest.id, httpCheckManifest.logo, HTTP_CHECK_LOGO],
  ])("%s carries its logo", (_, logo, expected) => {
    expect(logo).toBe(expected);
  });

  // No official SVG to be had (see LOGOS.md): the initials tile.
  it.each([
    [appStoreConnectManifest.id, appStoreConnectManifest.logo],
    [appleAdsManifest.id, appleAdsManifest.logo],
  ])("%s has no logo yet", (_, logo) => {
    expect(logo).toBeUndefined();
  });
});

// #965 review: the notices the logos' terms require ship with the package
// (its `files`), so they reach the server image self-hosters run.
describe("connector logo notices", () => {
  it("ships NOTICE with the package", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("package.json", packageRoot), "utf8"),
    ) as { files: string[] };
    expect(manifest.files).toContain("NOTICE");
  });

  it.each([
    [
      "the Lucide ISC licence",
      "Copyright (c) 2026 Lucide Icons and Contributors",
    ],
    [
      "the ISC permission notice",
      "provided that the above\ncopyright notice and this permission notice appear in all copies.",
    ],
    [
      "Vercel's trademark attribution",
      "Vercel and related marks are trademarks of Vercel, Inc. or its affiliates\nin the US and other countries.",
    ],
    [
      "Google's trademark attribution",
      "Google Search Console and Google Play are trademarks of Google LLC.",
    ],
    [
      "Hetzner as the source of its mark",
      "Source of the mark: Hetzner Online GmbH",
    ],
  ])("carries %s", (_, text) => {
    expect(notice).toContain(text);
  });
});
