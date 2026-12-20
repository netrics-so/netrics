import { describe, expect, it } from "vitest";

import type { Device } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { projectScope } from "@/lib/project-scope";

import {
  NO_DASHBOARD,
  screenDashboardOptions,
  screenDraft,
  screenFormProblem,
  screenPatch,
  type ScreenDraft,
} from "./use-screen-form";

/*
 * The screen flyout's one Save (spec "Screens", Review Focus 2): only what
 * changed goes into the one PATCH; a new dashboard always clears the
 * fixed scope (the server requires it for a scoped screen, and the new
 * dashboard's filters are other filters); the scope is sent on its own
 * dashboard only.
 */

const DASH = "00000000-0000-4000-8000-0000000000d1";
const OTHER = "00000000-0000-4000-8000-0000000000d2";

function device(extra: Partial<Device> = {}): Device {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Lobby TV",
    dashboardId: DASH,
    rotation: 0,
    displayMode: "screen",
    screen: null,
    platform: "web",
    scope: null,
    createdAt: "2026-09-01T10:00:00.000Z",
    lastSeenAt: "2026-12-15T10:00:00.000Z",
    revokedAt: null,
    heartbeat: null,
    ...extra,
  };
}

const SCOPED = device({
  scope: {
    dashboardId: DASH,
    values: { country: { kind: "values", values: ["DE"] } },
  },
});

const draft = (from: Device, change: Partial<ScreenDraft>): ScreenDraft => ({
  ...screenDraft(from),
  ...change,
});

describe("screenDraft", () => {
  it("starts from the screen as saved, its scope by filter", () => {
    expect(screenDraft(SCOPED)).toEqual({
      name: "Lobby TV",
      dashboardId: DASH,
      rotation: 0,
      displayMode: "screen",
      scope: { country: { kind: "values", values: ["DE"] } },
    });
    expect(screenDraft(device()).scope).toEqual({});
  });
});

describe("screenPatch", () => {
  it("nothing changed → null", () => {
    expect(screenPatch(SCOPED, screenDraft(SCOPED))).toBeNull();
    // Spaces around the same name are no change.
    expect(screenPatch(SCOPED, draft(SCOPED, { name: "  Lobby TV " }))).toBe(
      null,
    );
  });

  it("an untouched name stored with spaces is no change", () => {
    const spaced = device({ name: " Lobby TV " });
    expect(screenPatch(spaced, screenDraft(spaced))).toBeNull();
  });

  it("only the name → { name }", () => {
    expect(
      screenPatch(SCOPED, draft(SCOPED, { name: " Lobby TV left " })),
    ).toEqual({ name: "Lobby TV left" });
  });

  it("a changed dashboard on a scoped screen → { dashboardId, scope: null }", () => {
    expect(
      screenPatch(
        SCOPED,
        draft(SCOPED, {
          dashboardId: OTHER,
          // Never the draft's scope: it belongs to the old dashboard.
          scope: { country: { kind: "values", values: ["FR"] } },
        }),
      ),
    ).toEqual({ dashboardId: OTHER, scope: null });
  });

  it("on an unscoped screen the same", () => {
    expect(
      screenPatch(device(), draft(device(), { dashboardId: OTHER })),
    ).toEqual({ dashboardId: OTHER, scope: null });
    expect(
      screenPatch(device(), draft(device(), { dashboardId: null })),
    ).toEqual({ dashboardId: null, scope: null });
  });

  it("a changed scope on the same dashboard → { scope: { values } }", () => {
    expect(
      screenPatch(
        SCOPED,
        draft(SCOPED, {
          scope: {
            country: { kind: "values", values: ["DE", "AT"] },
            day: { kind: "range", from: "2026-01-01", to: null },
          },
        }),
      ),
    ).toEqual({
      scope: {
        values: {
          country: { kind: "values", values: ["DE", "AT"] },
          day: { kind: "range", from: "2026-01-01", to: null },
        },
      },
    });
    // The same scope in another key order is no change.
    const two = device({
      scope: {
        dashboardId: DASH,
        values: {
          a: { kind: "values", values: [1] },
          b: { kind: "values", values: [2] },
        },
      },
    });
    expect(
      screenPatch(
        two,
        draft(two, {
          scope: {
            b: { kind: "values", values: [2] },
            a: { kind: "values", values: [1] },
          },
        }),
      ),
    ).toBeNull();
  });

  it("every filter unticked → { scope: null }", () => {
    expect(screenPatch(SCOPED, draft(SCOPED, { scope: {} }))).toEqual({
      scope: null,
    });
    // Nothing to untick on an unscoped screen: no change.
    expect(screenPatch(device(), draft(device(), { scope: {} }))).toBeNull();
  });

  it("a name, a mode and a scope go together", () => {
    expect(
      screenPatch(
        SCOPED,
        draft(SCOPED, {
          name: "Atrium",
          displayMode: "scroll",
          scope: {},
        }),
      ),
    ).toEqual({ name: "Atrium", displayMode: "scroll", scope: null });
  });

  it("rotation is never sent for an iPad", () => {
    for (const platform of ["ipados", "ios"] as const) {
      const handheld = device({ platform });
      expect(
        screenPatch(handheld, draft(handheld, { rotation: 90 })),
      ).toBeNull();
    }
    const tv = device({ platform: "tvos" });
    expect(screenPatch(tv, draft(tv, { rotation: 90 }))).toEqual({
      rotation: 90,
    });
  });

  it("the mode is never sent for an Apple TV", () => {
    const tv = device({ platform: "tvos" });
    expect(screenPatch(tv, draft(tv, { displayMode: "scroll" }))).toBeNull();
    const reported = device({
      platform: null,
      heartbeat: {
        at: "2026-12-15T10:00:00.000Z",
        appVersion: "tvos 1.4.0",
        uptimeSeconds: 1,
        lastError: null,
      },
    });
    expect(
      screenPatch(reported, draft(reported, { displayMode: "scroll" })),
    ).toBeNull();
  });
});

describe("screenFormProblem", () => {
  const problem = (code: string, status = 400) =>
    screenFormProblem(new ApiError(status, code), "en");

  it("puts a problem with the dashboard at the Dashboard field", () => {
    for (const code of [
      "dashboard_not_found",
      "dashboard_archived",
      "project_archived",
      "device_scope_dashboard_changed",
    ])
      expect(problem(code, 409).field).toBe("dashboard");
  });

  it("puts a problem with the scope at the scope", () => {
    for (const code of [
      "device_scope_filter_unknown",
      "device_scope_value_invalid",
      "device_scope_not_applicable",
      "device_scope_dashboard_required",
    ])
      expect(problem(code).field).toBe("scope");
  });

  it("says a screen that is gone as the form's error, and anything else too", () => {
    expect(problem("device_not_found", 404)).toEqual({
      field: "form",
      message: expect.stringContaining("no longer"),
    });
    // Revoked elsewhere (#1271): its own words, not "no longer exists".
    expect(problem("device_revoked", 409)).toEqual({
      field: "form",
      message: "This screen was revoked elsewhere. Your changes are not saved.",
    });
    expect(
      screenFormProblem(new ApiError(409, "device_revoked"), "de"),
    ).toEqual({
      field: "form",
      message:
        "Dieser Bildschirm wurde anderswo widerrufen. Deine Änderungen sind nicht gespeichert.",
    });
    expect(problem("internal_error", 500).field).toBe("form");
    expect(screenFormProblem(new TypeError("Failed to fetch"), "en")).toEqual({
      field: "form",
      message: "Failed to fetch",
    });
  });
});

describe("screenDashboardOptions", () => {
  const A = "00000000-0000-4000-8000-0000000000aa";
  const B = "00000000-0000-4000-8000-0000000000bb";
  const projects = [
    { id: A, archivedAt: null },
    { id: B, archivedAt: null },
  ];
  const dashboards = [
    { id: "d-a", name: "In A", projectId: A },
    { id: "d-b", name: "In B", projectId: B },
    { id: "d-none", name: "Unassigned", projectId: null },
  ];

  it("offers the active project's dashboards, unassigned ones, the current one and No dashboard last", () => {
    expect(
      screenDashboardOptions(
        dashboards,
        projectScope(A, projects),
        "d-b",
        "No dashboard",
      ),
    ).toEqual([
      { value: "d-a", label: "In A" },
      { value: "d-b", label: "In B" },
      { value: "d-none", label: "Unassigned" },
      { value: NO_DASHBOARD, label: "No dashboard" },
    ]);
    expect(
      screenDashboardOptions(
        dashboards,
        projectScope(A, projects),
        null,
        "No dashboard",
      ).map((option) => option.label),
    ).toEqual(["In A", "Unassigned", "No dashboard"]);
  });
});
