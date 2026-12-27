import { TextDataFields, TextStyleFields } from "../fields/text-fields";
import type { Family } from "./types";

/** A text: its words (Content); Size and Align. */
export const TEXT: Family<"text"> = {
  first: "content",
  data: [
    {
      id: "text",
      render: ({ widget, dispatch }) => (
        <TextDataFields widget={widget} dispatch={dispatch} />
      ),
    },
  ],
  style: [
    {
      id: "textStyle",
      render: ({ widget, updateOptions }) => (
        <TextStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
