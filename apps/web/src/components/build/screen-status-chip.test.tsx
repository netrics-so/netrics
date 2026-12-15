import { describe, expect, it } from "vitest";

import { chipLeastWidth } from "@netrics/ui/components/data-table";

import { webTranslator } from "@/lib/i18n/catalogs";
import { renderI18n } from "@/lib/i18n/test-render";

import { ScreenStatusChip, screenStatusLabels } from "./screen-status-chip";

const SEEN = "2026-10-04T10:00:00Z";

describe("ScreenStatusChip", () => {
  it("says Online in the ok tone and Offline in the error tone", () => {
    const online = renderI18n(
      <ScreenStatusChip state="online" lastSeenAt={SEEN} locale="en" />,
    );
    expect(online).toContain("Online");
    expect(online).toContain("text-ok");
    const offline = renderI18n(
      <ScreenStatusChip state="offline" lastSeenAt={SEEN} locale="en" />,
    );
    expect(offline).toContain("Offline");
    expect(offline).toContain("text-bad");
  });

  it("says when a handheld was last opened, neutral, with the time as a <time>", () => {
    const away = renderI18n(
      <ScreenStatusChip state="away" lastSeenAt={SEEN} locale="en" />,
    );
    expect(away).toContain("text-ink-muted");
    expect(away).toMatch(
      /Last opened <time[^>]*dateTime="2026-10-04T10:00:00Z"/,
    );
    const never = renderI18n(
      <ScreenStatusChip state="away" lastSeenAt={null} locale="en" />,
    );
    expect(never).toContain("Never opened");
    expect(never).not.toContain("<time");
  });

  it("says Revoked, neutral", () => {
    const revoked = renderI18n(
      <ScreenStatusChip state="revoked" lastSeenAt={SEEN} locale="en" />,
    );
    expect(revoked).toContain("Revoked");
    expect(revoked).toContain("text-ink-muted");
  });

  it("speaks German", () => {
    const html = (state: "online" | "offline" | "away" | "revoked") =>
      renderI18n(
        <ScreenStatusChip state={state} lastSeenAt={SEEN} locale="de" />,
        "de",
      );
    expect(html("online")).toContain("Online");
    expect(html("offline")).toContain("Offline");
    expect(html("revoked")).toContain("Widerrufen");
    expect(html("away")).toContain("Zuletzt geöffnet <time");
  });
});

describe("screenStatusLabels", () => {
  it("lists every word the chip can say, the time at its longest", () => {
    for (const locale of ["en", "de"] as const) {
      const t = webTranslator(locale, "screens");
      const labels = screenStatusLabels(t);
      expect(labels).toEqual(
        expect.arrayContaining([
          t("status.online"),
          t("status.offline"),
          t("status.revoked"),
          t("status.neverOpened"),
        ]),
      );
      const opened = labels.find((label) =>
        label.startsWith(t("status.lastOpened", { time: "" }).trim()),
      );
      // "Last opened" and the longest relative words (15 characters).
      expect(opened!.length).toBeGreaterThanOrEqual(
        t("status.lastOpened", { time: "" }).length + 15,
      );
      // Wider than any short state: the chip goes under the name on a
      // phone (#1180, spec "The chip goes below the name … for Screens").
      expect(chipLeastWidth(labels)).toBeGreaterThan(
        chipLeastWidth([t("status.offline")]),
      );
    }
  });
});
