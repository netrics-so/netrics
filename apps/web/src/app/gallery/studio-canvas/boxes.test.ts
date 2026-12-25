import { describe, expect, it } from "vitest";

import { availableFor } from "@/components/studio-editor/stage/format-preview";
import { PREVIEW_DEVICES, frameLayout } from "@/lib/studio-formats";

import {
  HARNESS_BOXES,
  HARNESS_DEVICES,
  isDeviceBox,
  parseHarnessQuery,
} from "./boxes";

const QUERY = { workspace: "w1", dashboard: "d1", box: "values" };

describe("parseHarnessQuery", () => {
  it("reads the workspace, the dashboard and the box", () => {
    expect(parseHarnessQuery(QUERY)).toEqual({
      workspaceId: "w1",
      dashboardId: "d1",
      box: "values",
    });
    expect(parseHarnessQuery({ ...QUERY, box: "device-scroll" })?.box).toBe(
      "device-scroll",
    );
  });

  it("gives null for a missing workspace", () => {
    expect(parseHarnessQuery({ ...QUERY, workspace: undefined })).toBeNull();
    expect(parseHarnessQuery({ ...QUERY, workspace: "" })).toBeNull();
  });

  it("gives null for a missing dashboard", () => {
    expect(parseHarnessQuery({ ...QUERY, dashboard: undefined })).toBeNull();
    expect(parseHarnessQuery({ ...QUERY, dashboard: "" })).toBeNull();
  });

  it("gives null for an unknown box", () => {
    expect(parseHarnessQuery({ ...QUERY, box: "phone" })).toBeNull();
    expect(parseHarnessQuery({ ...QUERY, box: undefined })).toBeNull();
    // Not a key of the boxes' object prototype either.
    expect(parseHarnessQuery({ ...QUERY, box: "toString" })).toBeNull();
  });

  it("gives null for an array value", () => {
    expect(parseHarnessQuery({ ...QUERY, workspace: ["w1", "w2"] })).toBeNull();
    expect(parseHarnessQuery({ ...QUERY, dashboard: ["d1"] })).toBeNull();
    expect(parseHarnessQuery({ ...QUERY, box: ["values"] })).toBeNull();
  });
});

/**
 * The boxes measured on 75de0667 (boxes.ts). The wall check does not see a
 * box moved by whole pixels (a snapshot follows its element), so this pins
 * them: a box moves only with this table, in the same change, for a reason
 * the review accepts.
 */
const MEASURED = {
  empty: [254, 296.734375, 1364, 767.25],
  values: [254, 232.984375, 1364, 767.25],
  widgets: [354, 232.984375, 1764, 756],
  "device-portrait": [735.3125, 267.265625, 401.359375, 713.515625],
  "device-scroll": [773.8125, 274.65625, 324.359375, 701.953125],
} as const;

describe("HARNESS_BOXES", () => {
  it("keeps every box where today's Studio measured it", () => {
    expect(
      Object.fromEntries(
        Object.entries(HARNESS_BOXES).map(([id, box]) => [
          id,
          [box.left, box.top, box.width, box.height],
        ]),
      ),
    ).toEqual(MEASURED);
  });

  it("holds positions and sizes in whole 1/64 px, as layout does", () => {
    for (const box of Object.values(HARNESS_BOXES)) {
      for (const value of [box.left, box.top, box.width, box.height]) {
        expect(Number.isInteger(value * 64)).toBe(true);
      }
    }
  });

  it("places each box inside its layer, on an opaque ground", () => {
    for (const box of Object.values(HARNESS_BOXES)) {
      // An opaque ground: Chromium composites the scroller only then.
      expect(box.ground).toMatch(/^#[0-9a-f]{6}$/);
      expect(box.left).toBeGreaterThanOrEqual(box.layer.left);
      expect(box.top).toBeGreaterThanOrEqual(box.layer.top);
      expect(box.left + box.width).toBeLessThanOrEqual(
        box.layer.left + box.layer.width,
      );
      expect(box.top + box.height).toBeLessThanOrEqual(
        box.layer.top + box.layer.height,
      );
      expect(box.layer.left + box.layer.width).toBe(box.window.width);
    }
  });

  it("gives each canvas the 16:9 or 21:9 shape of its board", () => {
    for (const id of ["empty", "values"] as const) {
      const box = HARNESS_BOXES[id];
      expect(box.height).toBe((box.width * 9) / 16);
    }
    const wide = HARNESS_BOXES.widgets;
    expect(wide.height).toBe((wide.width * 1080) / 2520);
  });

  it("sizes a device box as today's preview sizes its screen in the window", () => {
    for (const id of ["device-portrait", "device-scroll"] as const) {
      expect(isDeviceBox(id)).toBe(true);
      const box = HARNESS_BOXES[id];
      const layout = frameLayout(
        PREVIEW_DEVICES[HARNESS_DEVICES[id].device],
        availableFor(box.window, box.window),
      );
      // The inline size (two decimals) as layout floors it to 1/64 px.
      expect(Math.floor(layout.screen.width * 64) / 64).toBe(box.width);
      expect(Math.floor(layout.screen.height * 64) / 64).toBe(box.height);
    }
    expect(isDeviceBox("values")).toBe(false);
  });
});
