import { describe, expect, it, vi } from "vitest";

import type { ConnectionDataset } from "@netrics/contracts";

import { DatasetSettings } from "./dataset-settings";
import { freshnessLines } from "./connection-freshness";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// Which datasets a connection syncs (#964), in English and German. The
// switching itself (impact dialog, save) is the browser journey's.

const installs: ConnectionDataset = {
  key: "install_rows",
  name: "Install rows",
  optional: false,
  enabled: true,
  sourceId: null,
  hasData: true,
};
const earnings: ConnectionDataset = {
  key: "earning_rows",
  name: "Earnings rows",
  optional: true,
  enabled: false,
  sourceId: "00000000-0000-4000-8000-000000000001",
  hasData: true,
};
const ratings: ConnectionDataset = {
  key: "rating_rows",
  name: "Rating rows",
  optional: true,
  enabled: true,
  sourceId: null,
  hasData: false,
};

/** The switch of one dataset's row: its input tag. */
function switchOf(html: string, key: string): string {
  const row = html.split(`data-testid="dataset-${key}"`)[1]!.split("</li>")[0]!;
  return row.match(/<input[^>]*>/)![0];
}

describe("dataset settings (#964)", () => {
  it("lists required datasets as always synced and optional ones with a switch", () => {
    const html = renderI18n(
      <DatasetSettings
        workspaceId="w"
        connectionId="c"
        datasets={[installs, earnings, ratings]}
        canUpdate
      />,
    );
    expect(html).toContain("Always synced");
    expect(html).toContain(
      "Not synced (turned off). Stored data stays readable.",
    );
    expect(switchOf(html, "install_rows")).toContain("disabled");
    expect(switchOf(html, "earning_rows")).not.toContain("checked");
    expect(switchOf(html, "earning_rows")).not.toContain("disabled");
    expect(switchOf(html, "rating_rows")).toContain("checked");
  });

  it("speaks German", () => {
    const html = renderI18n(
      <DatasetSettings
        workspaceId="w"
        connectionId="c"
        datasets={[installs, earnings]}
        canUpdate
      />,
      "de",
    );
    expect(html).toContain("Wird immer synchronisiert");
    expect(html).toContain("Nicht synchronisiert (ausgeschaltet).");
  });

  it("keeps a custom API's last stream on, and is read-only without connections:update", () => {
    const streams = renderI18n(
      <DatasetSettings
        workspaceId="w"
        connectionId="c"
        datasets={[
          { ...ratings, key: "orders", name: "Orders" },
          { ...earnings, key: "refunds", name: "Refunds" },
        ]}
        canUpdate
        streams
      />,
    );
    expect(streams).toContain("Synced (one stream stays on)");
    expect(switchOf(streams, "orders")).toContain("disabled");
    const viewer = renderI18n(
      <DatasetSettings
        workspaceId="w"
        connectionId="c"
        datasets={[installs, ratings]}
        canUpdate={false}
      />,
    );
    expect(switchOf(viewer, "rating_rows")).toContain("disabled");
    expect(viewer).toContain("Only members who can edit connections");
  });
});

describe("freshness of a stream turned off (#964)", () => {
  it("says not synced instead of a date or a late warning", () => {
    const stream = {
      key: "earnings",
      name: "Earnings",
      kind: "periodic" as const,
      period: "month" as const,
      off: true,
      entries: [
        {
          resource: null,
          dataThrough: "2026-10-31",
          nextExpectedAt: "2026-11-05T00:00:00.000Z",
          checkedAt: "2026-12-01T00:00:00.000Z",
          advancedAt: null,
          late: false,
          overdue: false,
        },
      ],
    };
    const clock = {
      locale: "en" as const,
      now: Date.parse("2026-12-05T00:00:00Z"),
      timeZone: "UTC",
    };
    expect(freshnessLines([stream], null, {}, clock)).toEqual([
      {
        key: "earnings",
        resource: null,
        text: "Earnings not synced (turned off)",
        overdue: false,
      },
    ]);
    expect(
      freshnessLines([stream], null, {}, { ...clock, locale: "de" })[0]!.text,
    ).toBe("Earnings wird nicht synchronisiert (ausgeschaltet)");
  });
});
