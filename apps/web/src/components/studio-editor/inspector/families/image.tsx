import {
  ImageWidgetDataFields,
  ImageWidgetStyleFields,
} from "../fields/image-widget-fields";
import type { Family } from "./types";

/** An image: the image (Content); Fit and Align. */
export const IMAGE: Family<"image"> = {
  first: "content",
  data: [
    {
      id: "image",
      render: ({ widget, dispatch }) => (
        <ImageWidgetDataFields widget={widget} dispatch={dispatch} />
      ),
    },
  ],
  style: [
    {
      id: "imageStyle",
      render: ({ widget, updateOptions }) => (
        <ImageWidgetStyleFields widget={widget} updateOptions={updateOptions} />
      ),
    },
  ],
};
