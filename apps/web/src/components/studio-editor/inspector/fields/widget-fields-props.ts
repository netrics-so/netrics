import type {
  DashboardWidget,
  Goal,
  WorkspaceMetric,
} from "@netrics/contracts";

import { useSyncExternalStore } from "react";

import {
  formulaDraftKey,
  widgetName,
  type StudioAction,
} from "@/lib/studio-document";
import type { UnreadableLabel } from "@/lib/studio-readability";
import type { StudioConnection } from "@/lib/studio-widgets";

import type {
  FormatPlacement,
  PickableImage,
  StudioCurrency,
} from "../../studio-types";
import { useStudio } from "../../context/studio-context";
import { useStudioModelContext } from "../../context/studio-model";
import type { UnfinishedText } from "../../session/unfinished-texts";
import { widgetFilterId } from "./widget-filter";

// What every family's fields read (web UI redesign, stage 5, Task 13):
// moved unchanged from widget-panel.tsx.

export interface WidgetPanelProps {
  filterDraft?: string;
  onFilterDraftChange?: (value: string | undefined) => void;
  models?: import("@netrics/contracts").PublishedModelCatalog["models"];
  /** Tables a measure widget may bind directly (#947). */
  tables?: readonly import("@/lib/studio-tables").BindableTable[];
  /** Whether listing the tables failed. */
  tablesFailed?: boolean;
  dataFilters?: import("@netrics/domain").DashboardDataFilter[];
  widget: DashboardWidget;
  workspaceId: string;
  metrics: readonly WorkspaceMetric[];
  images: PickableImage[];
  /** Images the draft uses; they cannot be deleted from here. */
  imagesInUse?: ReadonlySet<string>;
  /** The workspace's time zone (clocks default to it). */
  timeZone?: string;
  /** The theme's text scale, for the label fit. */
  fontScale?: number;
  currency?: StudioCurrency;
  /** Whether the dashboard shows its header (the fit check's grid). */
  showHeader?: boolean;
  /**
   * Where the widget sits in the format being edited when that is not the
   * primary (#298); missing: its primary placement.
   */
  placement?: FormatPlacement;
  /** The canvas's readability warning for this widget, if any (#241). */
  unreadable?: UnreadableLabel;
  /**
   * The workspace's connections, by id: a status board's sources, and the
   * connections a latest review can bind (those with reviews).
   */
  connections?: Readonly<Record<string, StudioConnection>>;
  /**
   * The scope of the widget's slide (#707): a latest review's "Hide this
   * review" acts on the review the canvas shows, that of the slide's app.
   */
  slideScope?: import("@netrics/domain").SlideFilterScope;
  /** The dashboard's linked products with their member apps (#777). */
  productApps?: import("@netrics/domain").ProductApps | undefined;
  dispatch: (action: StudioAction) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Resolves to null when deleted, else why not. */
  onDeleteImage?: (imageId: string) => Promise<string | null>;
  /** The workspace's goals with their progress (goal widgets). */
  goals?: readonly Goal[];
  /** Whether "New goal…" may create one (dashboards:create). */
  canCreateGoals?: boolean;
  /** A goal made from the inspector joins the list. */
  onGoalCreated?: (goal: Goal) => void;
  /**
   * Whether the author may create and publish models (data:publish), for
   * a compare widget's "Save as measure" (#508).
   */
  canPublishData?: boolean;
  /** Loads the published models again (after publishing elsewhere). */
  onRefreshModels?: () => void;
  /**
   * The inspector's removal notice with Undo (`useRemovalNotice`, held by
   * the region): it outlives a tab, the widget's fields and the selection,
   * so a removal made in them keeps its Undo (Task 16, fix round 1).
   */
  removed?: (input: { text: string }) => void;
}

const noItems: readonly UnfinishedText[] = [];

/**
 * The selected widget's fields' props, read from the Studio's contexts
 * (moved from the frame's interim inspector, Task 8): what the old field
 * groups in `legacy-fields.tsx` and the type change take.
 */
export function useWidgetFieldsProps(
  widget: DashboardWidget,
): WidgetPanelProps {
  const studio = useStudio();
  const { workspaceId, locale, catalogs, unfinished, can } = studio;
  const model = useStudioModelContext();
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const { draft, slide, format, degradable, load } = model;
  const formulaKey = formulaDraftKey(widget);
  const filterDraft = entries.find((entry) => entry.key === formulaKey)?.text;
  return {
    widget,
    filterDraft,
    onFilterDraftChange: (value) => {
      // Kept per widget and type: another type's editor never reads it
      // (#948 review).
      if (value === undefined) unfinished.clear(formulaKey);
      else
        unfinished.set({
          key: formulaKey,
          widgetId: widget.id,
          slideId: slide?.id ?? null,
          tab: "data",
          fieldId: widgetFilterId(widget.id),
          text: value,
          label: widgetName(widget, locale),
        });
    },
    models: model.catalog.models,
    tables: model.tableCatalog.tables,
    tablesFailed: model.tableCatalog.error,
    dataFilters: draft.settings.dataFilters ?? [],
    workspaceId,
    metrics: model.pickerMetrics,
    images: model.pickable,
    imagesInUse: model.imagesInUse,
    timeZone: studio.timeZone,
    fontScale: model.theme.tokens.fontScale,
    showHeader: draft.settings.showHeader,
    ...(format.formatPlacement ? { placement: format.formatPlacement } : {}),
    ...(model.unreadable.byWidget.get(widget.id)
      ? { unreadable: model.unreadable.byWidget.get(widget.id) }
      : {}),
    currency: degradable.currency.value ?? {
      displayCurrency: load.displayCurrency,
      convertible: [],
    },
    connections: catalogs.connections,
    ...(slide?.scope ? { slideScope: slide.scope } : {}),
    productApps: model.products.apps,
    dispatch: model.dispatch,
    onUploadImage: model.onUploadImage,
    onDeleteImage: model.onDeleteImage,
    goals: model.goals,
    canCreateGoals: can.createGoals,
    onGoalCreated: model.onGoalCreated,
    canPublishData: can.publishData,
    onRefreshModels: model.catalog.retry,
  };
}
