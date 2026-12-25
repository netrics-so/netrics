import type {
  DashboardWidget,
  Goal,
  WorkspaceMetric,
} from "@netrics/contracts";

import type { StudioAction } from "@/lib/studio-document";
import type { UnreadableLabel } from "@/lib/studio-readability";
import type { StudioConnection } from "@/lib/studio-widgets";

import type {
  FormatPlacement,
  PickableImage,
  StudioCurrency,
} from "../../studio-types";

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
}
