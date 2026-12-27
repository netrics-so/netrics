import { StateDataFields, StateStyleFields } from "../fields/state-fields";
import type { Family } from "./types";

/**
 * State: the model, its items and states, with the exclusions inside
 * (its binding keeps them); the list or one item in Style.
 */
export const STATE: Family<"state"> = {
  first: "data",
  data: [
    {
      id: "state",
      render: ({ widget, studio, dispatch, updateOptions }) => (
        <StateDataFields
          widget={widget}
          models={studio.catalog.models}
          modelsFailed={studio.catalog.error}
          onRetryModels={studio.catalog.retry}
          filters={studio.draft.settings.dataFilters ?? []}
          dispatch={dispatch}
          updateOptions={updateOptions}
          workspaceId={studio.workspaceId}
        />
      ),
    },
  ],
  style: [
    {
      id: "stateStyle",
      render: ({ widget, slideId, updateOptions }) => (
        <StateStyleFields
          widget={widget}
          slideId={slideId}
          updateOptions={updateOptions}
        />
      ),
    },
  ],
};
