import type { WorkspaceImage, WorkspaceMetric } from "@netrics/contracts";

import type { StudioConnection } from "@/lib/studio-widgets";

import type { StudioThemes } from "../shared/studio-types";
import type { StudioContextValue, StudioStoreUpdate } from "./studio-context";
import type { StudioDegradableInitial } from "./use-studio-catalogs";

/**
 * What `(editor)/page.tsx` read for the Studio (spec "States", "The page's
 * reads"): the essential lists as values, the degradable ones in
 * `degradable` (null where a read failed), the role's rights.
 */
export type StudioLoad = {
  workspaceId: string;
  timeZone: string;
  /** The user's active project: pickers offer its items (#573). */
  activeProjectId: string | null;
  can: StudioContextValue["can"];
  metrics: WorkspaceMetric[];
  connections: Record<string, StudioConnection>;
  themes: StudioThemes;
  images: WorkspaceImage[];
  /** The workspace's display currency (#191). */
  displayCurrency: string | null;
  degradable: StudioDegradableInitial;
  storeUpdate: StudioStoreUpdate | null;
  /** The inspector's width from 1,440 px, this browser's (a cookie). */
  inspectorWidth?: number;
};
