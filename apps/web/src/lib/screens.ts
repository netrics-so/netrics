import type {
  Dashboard,
  DashboardListResponse,
  Device,
  WorkspaceTheme,
} from "@netrics/contracts";
import {
  SCREEN_FORMATS,
  type DashboardFilterValue,
  type ScreenFormat,
  type WidgetType,
} from "@netrics/domain";
import type {
  SlideColors,
  SlideStub,
} from "@netrics/ui/components/slide-thumbnail";

import { isScreenOnline } from "./app-nav";
import { isHandheld } from "./device-platform";
import { resolveDashboardTheme } from "./studio-theme";

// What the Build pages say about screens (stage 3, spec "Screens"): a
// screen's state, and the schematic of the slide a dashboard starts with,
// for SlideThumbnail on screens and dashboard cards alike.

/**
 * A screen as the pages name it. "away": an iPad or iPhone that is not
 * open now; it is not expected to be on all the time, so it is not
 * offline (#406).
 */
export type ScreenState = "online" | "offline" | "away" | "revoked";

/** Before #406 a handheld said what it was only in its app version. */
const HANDHELD_APP = /^(ipados|ios)(?=\s|$)/i;

/**
 * Revoked, else online when seen within the online window (15 minutes,
 * as the shell and the Overview count), else away for a handheld and
 * offline for anything else.
 */
export function screenState(
  device: Pick<Device, "platform" | "lastSeenAt" | "revokedAt" | "heartbeat">,
  now: number,
): ScreenState {
  if (device.revokedAt !== null) return "revoked";
  if (isScreenOnline(device, now)) return "online";
  const handheld =
    isHandheld(device.platform) ||
    (device.platform === null &&
      device.heartbeat !== null &&
      HANDHELD_APP.test(device.heartbeat.appVersion.trim()));
  return handheld ? "away" : "offline";
}

/** A slide as SlideThumbnail draws it (its props but the badge and overlay). */
export type SlideDrawing = {
  /** The primary format's width over its height (16 / 9, 9 / 16). */
  aspectRatio: number;
  colors: SlideColors;
  stubs: SlideStub[];
};

type DashboardSummary = DashboardListResponse["dashboards"][number];

/** What a widget's stub shows inside: a line, bars, text or nothing. */
function stubOf(type: WidgetType | string): Pick<SlideStub, "kind" | "quiet"> {
  switch (type) {
    case "line":
      return { kind: "chart" };
    case "bar":
      return { kind: "bars" };
    case "text":
      return { kind: "text", quiet: true };
    case "image":
      return { kind: "plain", quiet: true };
    case "table":
    case "rows":
    case "items":
    case "review":
      return { kind: "text" };
    default:
      return { kind: "plain" };
  }
}

/** Percent, to three decimals: the same markup on server and client. */
const percent = (part: number, whole: number) =>
  Math.round((part / whole) * 100_000) / 1000;

/** A widget's place on its format's grid. */
type Placed = { type: string; x: number; y: number; w: number; h: number };

/**
 * One slide's widgets, drawn as SlideThumbnail draws them: on the grid of
 * `format` (missing or unknown: 16:9), in percent, in the given colours.
 * The Studio's rail draws each slide of the draft with it; `slideStubs`
 * draws a dashboard's first slide.
 */
export function slideDrawing(
  format: ScreenFormat | string | undefined,
  colors: SlideColors,
  widgets: readonly Placed[],
): SlideDrawing {
  const grid =
    SCREEN_FORMATS[(format ?? "16x9") as ScreenFormat] ??
    SCREEN_FORMATS["16x9"];
  return {
    aspectRatio: grid.reference.width / grid.reference.height,
    colors,
    stubs: widgets.map((widget): SlideStub => ({
      left: percent(widget.x, grid.columns),
      top: percent(widget.y, grid.rows),
      width: percent(widget.w, grid.columns),
      height: percent(widget.h, grid.rows),
      ...stubOf(widget.type),
    })),
  };
}

/**
 * The slide a dashboard starts with, drawn as SlideThumbnail draws it:
 * the widgets of its first enabled slide on its primary format's grid,
 * in percent, in its theme's colours with its accent. One function for
 * the dashboard list's `preview` (which the server builds by the same
 * rule, apps/server/src/dashboards/summaries.ts) and for a full
 * dashboard (with its custom theme, `theme`, when it has one; without it
 * the built-in it names, as the server falls back). Null for a dashboard
 * without a slide; an empty slide when none is enabled.
 */
export function slideStubs(
  source: DashboardSummary | Dashboard,
  theme?: WorkspaceTheme | null,
): SlideDrawing | null {
  if ("preview" in source) {
    if (source.slideCount === 0) return null;
    const { background, surface, border, widgets } = source.preview;
    return slideDrawing(
      source.primaryFormat,
      { background, surface, border, accent: source.accent },
      widgets,
    );
  }
  if (source.slides.length === 0) return null;
  const custom = theme && source.settings.themeId === theme.id ? theme : null;
  const tokens = resolveDashboardTheme(source.settings, custom).tokens;
  const first = source.slides
    .filter((slide) => slide.enabled)
    .toSorted((a, b) => a.position - b.position)[0];
  return slideDrawing(
    source.primaryFormat,
    {
      background: tokens.background,
      surface: tokens.surface,
      border: tokens.border,
      accent: tokens.accent,
    },
    first?.widgets ?? [],
  );
}

/** The dashboards the active screens show, each once. */
export function assignedDashboardIds(
  devices: readonly Pick<Device, "dashboardId" | "revokedAt">[],
): string[] {
  return [
    ...new Set(
      devices
        .filter((device) => device.revokedAt === null)
        .flatMap((device) => (device.dashboardId ? [device.dashboardId] : [])),
    ),
  ];
}

/** One screen's new dashboard, as "Show on screens" sends it. */
export type AssignmentChange = {
  deviceId: string;
  dashboardId: string | null;
  /** Only for a screen with a fixed scope: the move removes it. */
  scope?: null;
};

/**
 * The screens whose assignment changes when `checked` should show
 * `dashboardId`: newly ticked ones move here, unticked ones that showed it
 * show nothing. A screen with a fixed scope (#500) carries `scope: null`:
 * its scope belongs to the dashboard it leaves, and the server refuses to
 * move it without (409 `device_scope_dashboard_changed`). Other changes
 * have no `scope` key, so their request leaves it alone.
 */
export function assignmentChanges(
  devices: ReadonlyArray<
    Pick<Device, "id" | "dashboardId"> & { scope?: Device["scope"] }
  >,
  dashboardId: string,
  checked: ReadonlySet<string>,
): AssignmentChange[] {
  return devices.flatMap((device) => {
    const shows = device.dashboardId === dashboardId;
    const wanted = checked.has(device.id);
    if (shows === wanted) return [];
    return [
      {
        deviceId: device.id,
        dashboardId: wanted ? dashboardId : null,
        ...(device.scope ? { scope: null } : {}),
      },
    ];
  });
}

type ScopeValue = NonNullable<Device["scope"]>["values"][string];

/** One filter's part of a scope: "DE, FR", "2026-01-01 – …". */
function scopeValueText(
  value: ScopeValue,
  booleans: { true: string; false: string; missing: string },
): string {
  const text = (raw: unknown) =>
    raw === null
      ? booleans.missing
      : typeof raw === "boolean"
        ? booleans[raw ? "true" : "false"]
        : String(raw);
  return value.kind === "values"
    ? value.values.map(text).join(", ")
    : `${value.from === null ? "…" : text(value.from)} – ${
        value.to === null ? "…" : text(value.to)
      }`;
}

/**
 * A screen's fixed scope (#500) in one line, by filter name: "Country: DE,
 * FR · Date: 2026-01-01 – …"; null for a screen without one. A scoped
 * filter the dashboard no longer has keeps its id, so the line never hides
 * part of the scope.
 */
export function scopeSummary(
  filters: ReadonlyArray<{ id: string; name: string }>,
  scope: Device["scope"],
  booleans: { true: string; false: string; missing: string },
): string | null {
  if (!scope) {
    return null;
  }
  const parts = Object.entries(scope.values).map(([id, value]) => {
    const name = filters.find((filter) => filter.id === id)?.name ?? id;
    return `${name}: ${scopeValueText(value, booleans)}`;
  });
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * What a fixed scope keeps, its values only ("DE, FR · 2026-01-01 – …"),
 * for a sentence that names the limit where the filters' names are not
 * loaded ("Show on screens"); null for a screen without one.
 */
export function scopeLimits(
  scope: Device["scope"],
  booleans: { true: string; false: string; missing: string },
): string | null {
  if (!scope) return null;
  const parts = Object.values(scope.values).map((value) =>
    scopeValueText(value, booleans),
  );
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Whether a choice restricts anything: an empty list or an open range
 * does not, so it is never saved as a fixed scope (#500): the server
 * refuses it, and it would read as "everything".
 */
export function restricts(
  value: DashboardFilterValue,
): value is Exclude<DashboardFilterValue, null> {
  return (
    value !== null &&
    (value.kind === "values"
      ? value.values.length > 0
      : value.from !== null || value.to !== null)
  );
}
