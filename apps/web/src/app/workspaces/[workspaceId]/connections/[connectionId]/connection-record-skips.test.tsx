// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConnectionRecordSkips as StreamRecordSkips } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, hasText } from "@/test/roles";

import { ConnectionRecordSkips } from "./connection-record-skips";

// A custom API connection's skipped records per stream (#834 review) on
// the Sync tab (plan Task 14), in English and German: the gate's 3
// records dropped silently for an empty prompt now show, with the field
// that skipped them.

const NOW = Date.parse("2026-11-20T12:10:00Z");

const stream = (
  overrides: Partial<StreamRecordSkips> = {},
): StreamRecordSkips => ({
  streamKey: "records",
  streamName: "Records",
  checkedAt: "2026-11-20T12:00:00Z",
  skipped: 0,
  skippedFields: [],
  ...overrides,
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

async function card(locale: Locale, streams: StreamRecordSkips[]) {
  await unmount?.();
  ({ unmount } = await mountI18n(
    <ConnectionRecordSkips streams={streams} />,
    locale,
  ));
  // A titled Card is a <section> named by its heading.
  return byRole(
    "heading",
    locale === "de" ? "Übersprungene Einträge" : "Skipped records",
  ).closest("section")!;
}

const items = (region: HTMLElement) =>
  allByRole("listitem", undefined, region).map((item) =>
    (item.firstElementChild?.textContent ?? item.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  );

describe("ConnectionRecordSkips", () => {
  it("shows skipped records with the fields that skipped them", async () => {
    const skipped = stream({
      skipped: 3,
      skippedFields: [{ path: "image.prompt", count: 3 }],
    });
    const en = await card("en", [skipped]);
    expect(items(en)).toEqual([
      "Records: 3 records skipped in the last sync · 10 minutes ago",
      "image.prompt was empty or unreadable in 3 records",
    ]);
    // What to do about it, under the title.
    expect(
      hasText("A field that may not be empty skips the whole record", en),
    ).toBe(true);
    const de = await card("de", [skipped]);
    expect(items(de)).toContain(
      "image.prompt war in 3 Einträgen leer oder nicht lesbar",
    );
  });

  it("says when nothing was skipped, and shows nothing before the first sync", async () => {
    const none = await card("en", [stream()]);
    expect(items(none)).toEqual([
      "Records: no records skipped in the last sync · 10 minutes ago",
    ]);
    expect(hasText("A field that may not be empty", none)).toBe(false);
    expect(renderI18n(<ConnectionRecordSkips streams={[]} />)).toBe("");
  });
});
