"use client";

import { useCallback, useRef, useState } from "react";

import {
  DEVICE_REVOKED,
  type Device,
  type DeviceRotation,
  type DisplayMode,
  type UpdateDeviceRequest,
} from "@netrics/contracts";
import type { DashboardFilterValue, Locale } from "@netrics/domain";
import type { ComboboxOption } from "@netrics/ui/components/combobox";

import { ApiError, apiErrorMessage, updateDevice } from "@/lib/api";
import { isAppleTv } from "@/lib/device-heartbeat";
import { hasRotationSetting } from "@/lib/device-platform";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { pickableDashboards } from "@/lib/project-pickers";
import type { ProjectScope } from "@/lib/project-scope";
import { restricts } from "@/lib/screens";

import type { ScreenRow } from "./screen-rows";

/*
 * A screen's settings and fixed scope as one form with one Save (spec
 * "Screens", screen flyout; "One Save for a screen's settings and scope"
 * in the owner's decisions). The draft starts from the screen as saved;
 * Save sends one PATCH with only what changed (screenPatch), or nothing
 * when nothing did. A new dashboard always clears the scope in the same
 * request: the scope belongs to the old dashboard's filters, and the
 * server refuses a new dashboard for a scoped screen without it (Review
 * Focus 2). A failure keeps the draft and says where it belongs
 * (screenFormProblem).
 */

/** The Dashboard choice "No dashboard" (dashboard ids are UUIDs). */
export const NO_DASHBOARD = "none";

export type ScreenDraft = {
  name: string;
  dashboardId: string | null;
  rotation: DeviceRotation;
  displayMode: DisplayMode;
  /**
   * Per shared filter of the dashboard, what the screen may show; a key
   * is a ticked filter (its value may not restrict anything yet).
   */
  scope: Record<string, DashboardFilterValue>;
};

/** Where a problem with a save is said: at a field, or for the form. */
export type ScreenFormProblem = {
  field: "name" | "dashboard" | "scope" | "form";
  message: string;
};

/** The Apple TV app shows Screen view only (ADR 0017 section 7). */
export function isAppleTvScreen(
  device: Pick<Device, "platform" | "heartbeat">,
): boolean {
  return device.platform === "tvos" || isAppleTv(device.heartbeat);
}

export function screenDraft(device: Device): ScreenDraft {
  return {
    name: device.name,
    dashboardId: device.dashboardId,
    rotation: device.rotation,
    displayMode: device.displayMode,
    scope: { ...(device.scope?.values ?? {}) },
  };
}

/** JSON with the keys of every object in order: the same scope, the same text. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );
}

type ScopeValues = NonNullable<UpdateDeviceRequest["scope"]>["values"];

/**
 * The one PATCH for `draft` against the screen as saved: only what
 * changed, null when nothing did. A changed dashboard always sends
 * `scope: null` (never the draft's scope). On the same dashboard the
 * scope is sent when it changed: `{ values }`, or null when every filter
 * was unticked. Rotation is never sent for an iPad or iPhone, the mode
 * never for an Apple TV (neither has the setting). The name is sent
 * trimmed; an empty one is sent as it is (the caller refuses it first).
 */
export function screenPatch(
  device: Device,
  draft: ScreenDraft,
): UpdateDeviceRequest | null {
  const patch: UpdateDeviceRequest = {};
  // An untouched name is no change, whatever spaces it was stored with.
  const name = draft.name.trim();
  if (draft.name !== device.name && name !== device.name) patch.name = name;
  if (draft.dashboardId !== device.dashboardId) {
    patch.dashboardId = draft.dashboardId;
    patch.scope = null;
  } else {
    const before = device.scope?.values ?? {};
    if (stable(draft.scope) !== stable(before)) {
      patch.scope =
        Object.keys(draft.scope).length === 0
          ? null
          : { values: draft.scope as ScopeValues };
      // Nothing was limited and nothing is: no change.
      if (patch.scope === null && Object.keys(before).length === 0)
        delete patch.scope;
    }
  }
  if (hasRotationSetting(device.platform) && draft.rotation !== device.rotation)
    patch.rotation = draft.rotation;
  if (!isAppleTvScreen(device) && draft.displayMode !== device.displayMode)
    patch.displayMode = draft.displayMode;
  return Object.keys(patch).length > 0 ? patch : null;
}

const DASHBOARD_CODES = new Set([
  "dashboard_not_found",
  "dashboard_archived",
  "project_archived",
  "device_scope_dashboard_changed",
]);

/**
 * Where a failed save's problem belongs: a problem with the chosen
 * dashboard at the Dashboard field, one with the scope at the scope, and
 * anything else (the screen gone or revoked elsewhere, the network) as the
 * form's error. Every message in the reader's language.
 */
export function screenFormProblem(
  cause: unknown,
  locale: Locale,
): ScreenFormProblem {
  if (cause instanceof ApiError) {
    // A screen deleted meanwhile.
    if (cause.code === "device_not_found")
      return {
        field: "form",
        message: webTranslator(locale, "screens")("flyout.gone"),
      };
    // A screen revoked elsewhere meanwhile takes no changes (#1271).
    if (cause.code === DEVICE_REVOKED)
      return {
        field: "form",
        message: webTranslator(locale, "screens")("flyout.revokedElsewhere"),
      };
    if (DASHBOARD_CODES.has(cause.code))
      return { field: "dashboard", message: apiErrorMessage(cause, locale) };
    if (cause.code.startsWith("device_scope_"))
      return { field: "scope", message: apiErrorMessage(cause, locale) };
  }
  return { field: "form", message: apiErrorMessage(cause, locale) };
}

/**
 * The Dashboard field's options: the active project's dashboards and
 * unassigned ones, the screen's current one whatever its project (#573),
 * then "No dashboard".
 */
export function screenDashboardOptions(
  dashboards: ReadonlyArray<{
    id: string;
    name: string;
    projectId: string | null;
  }>,
  scope: ProjectScope,
  current: string | null,
  noDashboardLabel: string,
): ComboboxOption[] {
  return [
    ...pickableDashboards(dashboards, scope, current).map((dashboard) => ({
      value: dashboard.id,
      label: dashboard.name,
    })),
    { value: NO_DASHBOARD, label: noDashboardLabel },
  ];
}

export type ScreenForm = {
  draft: ScreenDraft;
  /** Changes part of the draft; a problem said for the form goes. */
  set(change: Partial<ScreenDraft>): void;
  /** The draft differs from the screen as saved. */
  dirty: boolean;
  saving: boolean;
  error: ScreenFormProblem | null;
  /**
   * The server refused the last save because the screen was revoked
   * elsewhere meanwhile (#1271): nothing is left to save. Until reset.
   */
  revoked: boolean;
  /**
   * Sends the one PATCH (nothing when nothing changed). True once the
   * screen is saved as drafted (the form is then clean), false when it
   * was refused here or by the server (the draft stays).
   */
  save(): Promise<boolean>;
  /** Back to the screen as saved: a new form. */
  reset(): void;
  /** The screen as last saved: the row's, or the server's answer. */
  saved: Device;
};

export function useScreenForm(
  workspaceId: string,
  row: ScreenRow,
  options: {
    /** A save found the screen revoked elsewhere (#1271). */
    onRevoked?: () => void;
  } = {},
): ScreenForm {
  const locale = useLocale();
  const t = useT("screens");
  const [saved, setSaved] = useState<Device>(row.device);
  const [draft, setDraft] = useState<ScreenDraft>(() =>
    screenDraft(row.device),
  );
  const [error, setError] = useState<ScreenFormProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [revoked, setRevoked] = useState(false);
  // One request at a time: a double click saves once.
  const busy = useRef(false);

  const dirty = screenPatch(saved, draft) !== null;

  // Another screen: a new form. Newer data for this one (the page's
  // refresh): the saved state follows it, and so does a clean draft; a
  // draft being changed stays as it is.
  const [source, setSource] = useState(row.device);
  if (row.device !== source) {
    setSource(row.device);
    setSaved(row.device);
    if (row.device.id !== source.id || !dirty) {
      setDraft(screenDraft(row.device));
      setError(null);
    }
  }

  const set = useCallback((change: Partial<ScreenDraft>) => {
    setDraft((before) => ({ ...before, ...change }));
    setError(null);
  }, []);

  const reset = useCallback(() => {
    setSaved(row.device);
    setSource(row.device);
    setDraft(screenDraft(row.device));
    setError(null);
    setRevoked(false);
  }, [row.device]);

  const filters = row.filters;
  const { onRevoked } = options;
  const save = useCallback(async (): Promise<boolean> => {
    if (busy.current) return false;
    if (draft.name.trim() === "") {
      setError({ field: "name", message: t("flyout.nameRequired") });
      return false;
    }
    if (draft.dashboardId === saved.dashboardId) {
      // A ticked filter without a value would read as "everything".
      const empty = Object.entries(draft.scope).find(
        ([, value]) => !restricts(value),
      );
      if (empty) {
        const name =
          filters.find((filter) => filter.id === empty[0])?.name ?? empty[0];
        setError({ field: "scope", message: t("flyout.scopeEmpty", { name }) });
        return false;
      }
    }
    const patch = screenPatch(saved, draft);
    if (!patch) {
      setError(null);
      return true;
    }
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const { device } = await updateDevice(workspaceId, saved.id, patch);
      setSaved(device);
      setDraft(screenDraft(device));
      return true;
    } catch (cause) {
      setError(screenFormProblem(cause, locale));
      if (cause instanceof ApiError && cause.code === DEVICE_REVOKED) {
        setRevoked(true);
        onRevoked?.();
      }
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [draft, saved, filters, workspaceId, locale, t, onRevoked]);

  return { draft, set, dirty, saving, error, revoked, save, reset, saved };
}
