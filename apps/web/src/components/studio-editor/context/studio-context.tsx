"use client";

import type {
  Dashboard,
  WorkspaceImage,
  WorkspaceMetric,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";
import {
  createContext,
  useContext,
  type Dispatch,
  type ReactElement,
  type ReactNode,
} from "react";

import type { StageSheet } from "@netrics/ui/components/stage-frame";

import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import type { useTrackEdit } from "@/lib/studio-pending";
import type { StudioConnection } from "@/lib/studio-widgets";
import type { useBindableTables } from "@/lib/use-bindable-tables";
import type { usePublishedModels } from "@/lib/use-published-models";

import type {
  InspectorTab,
  UnfinishedTexts,
} from "../session/unfinished-texts";
import type { CanvasOutline, StudioThemes } from "../studio-types";
import type { useDraftProductApps } from "../use-draft-product-apps";
import type {
  StudioCatalog,
  StudioDegradableCatalogs,
} from "./use-studio-catalogs";

export type { StudioCatalog } from "./use-studio-catalogs";

/** A store-template update concerning this dashboard (11E), and its page. */
export type StudioStoreUpdate = {
  kind: "available" | "copy" | "archived" | "archivedCopy";
  href: string;
};

/**
 * What the Studio works with (spec "Architecture", `StudioContext`). The
 * essential lists (the canvas draws from them, or the editor cannot
 * start) are plain values: their read failing is the page's error state.
 * The degradable ones are `StudioCatalog`s with a load error and a retry.
 * The connectors list (logos beside a table's connection, #947) travels
 * inside `connections`, as before; without it there are no logos.
 */
export type StudioCatalogs = {
  metrics: WorkspaceMetric[];
  connections: Record<string, StudioConnection>;
  themes: StudioThemes;
  images: WorkspaceImage[];
  models: ReturnType<typeof usePublishedModels>;
  tables: ReturnType<typeof useBindableTables>;
  productApps: ReturnType<typeof useDraftProductApps>;
  storeUpdate: StudioStoreUpdate | null;
} & StudioDegradableCatalogs;

export type StudioContextValue = {
  workspaceId: string;
  dashboardId: Dashboard["id"];
  locale: Locale;
  timeZone: string;
  can: { manageDevices: boolean; createGoals: boolean; publishData: boolean };
  dispatch: Dispatch<StudioAction>;
  catalogs: StudioCatalogs;
  trackEdit: ReturnType<typeof useTrackEdit>;
  /** A new widget dragged from the add palette over the canvas (#241). */
  incoming: CanvasOutline | null;
  setIncoming(outline: CanvasOutline | null): void;
  /** The inspector's tab (a problem's link switches it). */
  inspectorTab: InspectorTab;
  setInspectorTab(tab: InspectorTab): void;
  /** The tablet's inspector sheet (720 to 1,019 px). */
  sheet: StageSheet;
  setSheet(sheet: StageSheet): void;
  /** The unfinished texts Save refuses on (session/unfinished-texts.ts). */
  unfinished: UnfinishedTexts;
};

const StudioContext = createContext<StudioContextValue | null>(null);

/** Gives the Studio's regions what they work with (StudioEditor provides it). */
export function StudioProvider({
  value,
  children,
}: {
  value: StudioContextValue;
  children: ReactNode;
}): ReactElement {
  return <StudioContext value={value}>{children}</StudioContext>;
}

/** The Studio's context; only inside StudioProvider. */
export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext);
  if (!value) throw new Error("useStudio() outside a StudioProvider");
  return value;
}

/** The Studio's unfinished-text registry; null outside the Studio. */
export function useUnfinishedRegistry(): UnfinishedTexts | null {
  return useContext(StudioContext)?.unfinished ?? null;
}

/**
 * A degradable list's load error inside the Studio, null while it is
 * there (and outside the Studio), for a control that words itself by it.
 */
export function useCatalogLoadError(
  catalog: keyof StudioDegradableCatalogs,
): string | null {
  return useContext(StudioContext)?.catalogs[catalog].loadError ?? null;
}

/**
 * A degradable list's load error with its retry inside the Studio, null
 * while the list is there (and outside the Studio): for a rebuilt control
 * that shows the error itself, as a package field's line with "Try
 * again" (web UI redesign, stage 5, Task 14: the Currency field).
 */
export function useCatalogFailure(
  catalog: keyof StudioDegradableCatalogs,
): { loadError: string; retry: () => void } | null {
  const entry: StudioCatalog<unknown> | undefined =
    useContext(StudioContext)?.catalogs[catalog];
  return entry?.loadError
    ? { loadError: entry.loadError, retry: entry.retry }
    : null;
}

/**
 * A degradable list's load error, where the control that needs it is
 * (spec "States": the Project field, Show on screens, the Currency field,
 * the Goal field), with "Try again". Nothing outside the Studio (a control
 * rendered on its own in a test or elsewhere) or while the list is there.
 * Inside today's Studio regions (under tv.css's `.studio-page` root) it is
 * the old error line, as the Studio's model catalog error looks there;
 * each control's rebuild (Tasks 13 to 19) takes the package's load error.
 */
export function CatalogLoadError({
  catalog,
}: {
  catalog: keyof StudioDegradableCatalogs;
}) {
  const studio = useContext(StudioContext);
  // The routes' "Try again" (RouteError's), one wording for every retry.
  const t = useT("workspace.routeStates");
  const entry: StudioCatalog<unknown> | undefined = studio?.catalogs[catalog];
  if (!entry?.loadError) return null;
  return (
    <p className="error" role="status">
      {entry.loadError}{" "}
      <button type="button" onClick={entry.retry}>
        {t("retry")}
      </button>
    </p>
  );
}
