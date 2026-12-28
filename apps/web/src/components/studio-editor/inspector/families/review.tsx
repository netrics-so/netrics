import {
  HideReview,
  ReviewFilterFields,
  ReviewSourceFields,
  ReviewStyleFields,
} from "../fields/review-fields";
import { exclusionsGroup } from "./filter-exclusions";
import type { Family } from "./types";

/**
 * A latest review: its source, which reviews count (the lowest rating,
 * only with text), "Hide this review" and the exclusions in Data; the
 * author and the app icon in Style.
 */
export const REVIEW: Family<"review"> = {
  first: "data",
  data: [
    {
      id: "review",
      render: ({ widget, studio, dispatch }) => (
        <ReviewSourceFields
          widget={widget}
          dispatch={dispatch}
          workspaceId={studio.workspaceId}
          metrics={studio.pickerMetrics}
          connections={studio.catalogs.connections}
        />
      ),
    },
    {
      id: "reviewFilters",
      render: ({ widget, updateOptions }) => (
        <ReviewFilterFields widget={widget} updateOptions={updateOptions} />
      ),
    },
    {
      id: "hideReview",
      render: ({ widget, studio }) => (
        <HideReview
          widget={widget}
          workspaceId={studio.workspaceId}
          {...(studio.slide?.scope ? { slideScope: studio.slide.scope } : {})}
          productApps={studio.products.apps}
        />
      ),
    },
    exclusionsGroup,
  ],
  style: [
    {
      id: "reviewStyle",
      render: ({ widget, dispatch, updateOptions, removed }) => (
        <ReviewStyleFields
          widget={widget}
          dispatch={dispatch}
          updateOptions={updateOptions}
          removed={removed}
        />
      ),
    },
  ],
};
