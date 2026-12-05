import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SOURCE_NOT_SYNCED_WARNING,
  type DeviceWidget,
} from "@netrics/contracts";
import { serviceStateCounts } from "@netrics/domain";

import { renderI18n } from "@/lib/i18n/test-render";

import { DeviceScrollWidget } from "../scroll/device-scroll-widget";
import { DeviceWidgetView } from "./device-widget";
import { ItemsWidgetView } from "./items-widget";
import { RowsWidgetView, type RowsViewData } from "./rows-widget";
import { StateWidgetView } from "./state-widget";

// The "not synced" note beyond a measure tile (#1023): items, state and
// rows widgets that read a dataset turned off on its connection say so in
// the Studio and on dashboards (editor wording) and on screens (viewer
// wording), as a measure widget does.

const ID = "00000000-0000-4000-8000-000000001023";
const EDITOR_EN =
  "Not synced: a data table this widget reads is turned off on its connection.";
const VIEWER_EN = "Not synced. Showing earlier data.";
const VIEWER_DE = "Nicht synchronisiert. Zeigt frühere Daten.";
const env = {
  timeZone: "UTC",
  fontScale: 1,
  showHeader: true,
  images: new Map(),
};
const placed = { x: 0, y: 0, w: 6, h: 6 };
const warnings = [SOURCE_NOT_SYNCED_WARNING];

const ITEM = { title: "api", subtitle: null, time: null, imageId: null };
const itemsOptions = {
  layout: "grid" as const,
  count: 3,
  rotateSeconds: 8,
  imageFit: "cover" as const,
  showTime: true,
};
const STATE = {
  name: "api",
  state: "down" as const,
  rolledBack: false,
  changedAt: null,
};
const stateOptions = {
  layout: "list" as const,
  item: null,
  limit: 8,
  showChanged: true,
};
const ROWS: RowsViewData = {
  status: "ok" as const,
  columns: [
    { id: "name", name: "Name", type: "string" as const, format: null },
  ],
  rows: [
    {
      cells: {
        name: { value: "api", type: "string" as const, status: "ok" as const },
      },
    },
  ],
  totalRows: 1,
  distinct: false,
};

const device = (
  type: "items" | "state" | "rows",
  extra: Record<string, unknown> = {},
) => {
  const data =
    type === "items"
      ? { status: "ok", items: [ITEM], ...extra }
      : type === "state"
        ? {
            status: "ok",
            items: [STATE],
            total: 1,
            counts: serviceStateCounts([STATE]),
            ...extra,
          }
        : { ...ROWS, ...extra };
  return {
    type,
    id: ID,
    ...placed,
    label: "Services",
    options:
      type === "items" ? itemsOptions : type === "state" ? stateOptions : {},
    data,
  } as unknown as DeviceWidget & typeof placed;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-11-10T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the not synced note on items, state and rows widgets (#1023)", () => {
  it("says so on a screen (kiosk and scroll view), in English and German", () => {
    for (const type of ["items", "state", "rows"] as const) {
      const kiosk = renderI18n(
        <DeviceWidgetView widget={device(type, { warnings })} env={env} />,
      );
      expect(kiosk, type).toContain(VIEWER_EN);
      const german = renderI18n(
        <DeviceWidgetView widget={device(type, { warnings })} env={env} />,
        "de",
      );
      expect(german, type).toContain(VIEWER_DE);
      const scroll = renderI18n(
        <DeviceScrollWidget
          widget={device(type, { warnings })}
          env={env}
          size={{ width: 360, rootPx: 16 }}
        />,
      );
      expect(scroll, type).toContain(VIEWER_EN);
      // Without the warning (or with codes it does not know): no note.
      const plain = renderI18n(
        <DeviceWidgetView
          widget={device(type, { warnings: ["something_new"] })}
          env={env}
        />,
      );
      expect(plain, type).not.toContain("Not synced");
    }
  });

  it("says so on a stale state widget too", () => {
    const html = renderI18n(
      <DeviceWidgetView
        widget={device("state", { warnings, status: "stale" })}
        env={env}
      />,
    );
    expect(html).toContain(VIEWER_EN);
    expect(html).toContain("sw-notice--stale");
  });

  it("says so in the Studio and on dashboards in the editor's wording", () => {
    const items = renderI18n(
      <ItemsWidgetView
        label="Services"
        items={[{ ...ITEM, image: null }]}
        options={itemsOptions}
        status="ok"
        placement={placed}
        showHeader
        fontScale={1}
        warnings={warnings}
      />,
    );
    const state = renderI18n(
      <StateWidgetView
        label="Services"
        items={[STATE]}
        total={1}
        counts={serviceStateCounts([STATE])}
        options={stateOptions}
        status="ok"
        placement={placed}
        showHeader
        fontScale={1}
        warnings={warnings}
      />,
    );
    const rows = renderI18n(
      <RowsWidgetView
        label="Services"
        data={{ ...ROWS, warnings, error: null, exclusions: [] }}
      />,
    );
    for (const html of [items, state, rows]) expect(html).toContain(EDITOR_EN);
  });
});
