// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConnectionItemImages as StreamItemImages } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import { ConnectionItemImages } from "./connection-item-images";

// A custom API connection's item images (#809) on the Sync tab (plan Task
// 14), in English and German.

const NOW = Date.parse("2026-11-20T12:10:00Z");

const stream = (
  overrides: Partial<StreamItemImages> = {},
): StreamItemImages => ({
  streamKey: "photos",
  streamName: "Photos",
  checkedAt: "2026-11-20T12:00:00Z",
  stored: 2,
  unchanged: 7,
  skipped: 0,
  skippedReasons: {},
  ...overrides,
});

const broken = stream({
  stored: 0,
  unchanged: 0,
  skipped: 7,
  skippedReasons: {
    invalid_url: 1,
    host_not_allowed: 1,
    fetch_failed: 1,
    too_large: 1,
    unsupported_type: 1,
    invalid_image: 1,
    quota_exceeded: 1,
  },
});

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  vi.useRealTimers();
  document.body.innerHTML = "";
});

/** The card (a region named by its heading) and its lines, as read. */
async function card(locale: Locale, streams: StreamItemImages[]) {
  await unmount?.();
  ({ unmount } = await mountI18n(
    <ConnectionItemImages streams={streams} />,
    locale,
  ));
  // A titled Card is a <section> named by its heading.
  const region = byRole(
    "heading",
    locale === "de" ? "Bilder" : "Images",
  ).closest("section")!;
  const text = (element: Element) =>
    (element.textContent ?? "").replace(/\s+/g, " ").trim();
  const [summaries, ...reasons] = allByRole("list", undefined, region);
  return {
    region,
    heading: text(region.querySelector("h2")!),
    // Each stream's line, then its reasons.
    streams: allByRole("listitem", undefined, summaries).filter(
      (item) => item.parentElement === summaries,
    ),
    reasons: reasons.flatMap((list) =>
      allByRole("listitem", undefined, list).map(text),
    ),
    text,
  };
}

/** A stream's first line: its summary, before the reasons. */
const summary = (item: Element) =>
  (item.firstElementChild?.textContent ?? "").replace(/\s+/g, " ").trim();

describe("connection item images (#809)", () => {
  it("summarises the stored images per stream in English", async () => {
    const shown = await card("en", [stream()]);
    expect(shown.heading).toBe("Images");
    expect(shown.streams.map(summary)).toEqual([
      "9 images stored for Photos · checked 10 minutes ago",
    ]);
    const one = await card("en", [stream({ stored: 1, unchanged: 0 })]);
    expect(one.streams.map(summary)).toEqual([
      "1 image stored for Photos · checked 10 minutes ago",
    ]);
  });

  it("lists each skip reason in English", async () => {
    const shown = await card("en", [broken]);
    expect(shown.streams.map(summary)).toEqual([
      "0 images stored for Photos · checked 10 minutes ago · 7 images skipped",
    ]);
    expect(shown.reasons).toEqual([
      "1 × Not a valid https link",
      "1 × Host not in the definition's image hosts",
      "1 × Could not be downloaded",
      "1 × Larger than 2 MB",
      "1 × Not a PNG, JPEG or WebP image",
      "1 × Damaged, animated or too large in pixels",
      "1 × The workspace's image storage for custom APIs is full",
    ]);
  });

  it("speaks German", async () => {
    const one = await card("de", [stream({ stored: 1, unchanged: 0 })]);
    expect(one.streams.map(summary)).toEqual([
      "1 Bild für Photos gespeichert · geprüft vor 10 Minuten",
    ]);
    const shown = await card("de", [broken]);
    expect(shown.streams.map(summary)).toEqual([
      "0 Bilder für Photos gespeichert · geprüft vor 10 Minuten · 7 Bilder übersprungen",
    ]);
    expect(shown.reasons).toEqual([
      "1 × Kein gültiger https-Link",
      "1 × Host steht nicht in den Bild-Hosts der Definition",
      "1 × Konnte nicht geladen werden",
      "1 × Größer als 2 MB",
      "1 × Kein PNG-, JPEG- oder WebP-Bild",
      "1 × Beschädigt, animiert oder zu viele Pixel",
      "1 × Der Bildspeicher deines Workspace für eigene APIs ist voll",
    ]);
  });

  it("renders nothing for an empty list", async () => {
    expect(renderI18n(<ConnectionItemImages streams={[]} />)).toBe("");
    await card("en", [stream()]);
    expect(queryByRole("heading", "Images")).not.toBeNull();
  });
});
