import { ItemsDataFields, ItemsStyleFields } from "../fields/items-fields";
import type { Family } from "./types";

/**
 * Latest items: the model and what it shows, with the exclusions inside
 * (its binding keeps them); how the items show in Style.
 */
export const ITEMS: Family<"items"> = {
  first: "data",
  data: [
    {
      id: "items",
      render: ({ widget, studio, dispatch }) => (
        <ItemsDataFields
          widget={widget}
          models={studio.catalog.models}
          modelsFailed={studio.catalog.error}
          onRetryModels={studio.catalog.retry}
          filters={studio.draft.settings.dataFilters ?? []}
          dispatch={dispatch}
          workspaceId={studio.workspaceId}
        />
      ),
    },
  ],
  style: [
    {
      id: "itemsStyle",
      render: ({ widget, slideId, updateOptions }) => (
        <ItemsStyleFields
          widget={widget}
          slideId={slideId}
          updateOptions={updateOptions}
        />
      ),
    },
  ],
};
