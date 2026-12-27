import type { DashboardWidget } from "@netrics/contracts";
import {
  type Locale,
  type ScreenFormat,
  type StudioPlacement,
} from "@netrics/domain";
import { widgetName } from "@/lib/studio-document";
import { placementBlocker } from "@/lib/studio-grid";
import { webTranslator } from "@/lib/i18n/catalogs";
import type { CanvasDrag } from "../shared/studio-types";

/** The drag's outline: where the widget would land, and whether it may. */
export function dragOutline(
  drag: Pick<CanvasDrag, "widgetId" | "placement">,
  widgets: readonly DashboardWidget[],
  locale: Locale,
  format: ScreenFormat = "16x9",
): { placement: StudioPlacement; blocked: boolean; label: string } {
  const t = webTranslator(locale, "studio.canvas");
  const widget = widgets.find((w) => w.id === drag.widgetId);
  const others = widgets.filter((w) => w.id !== drag.widgetId);
  const sameSize =
    widget !== undefined &&
    widget.w === drag.placement.w &&
    widget.h === drag.placement.h;
  const blocker = widget
    ? placementBlocker(drag.placement, widget.type, others, format)
    : null;
  const blocked =
    blocker !== null && !(blocker.kind === "tooSmall" && sameSize);
  const { x, y, w, h } = drag.placement;
  return {
    placement: drag.placement,
    blocked,
    label:
      blocker?.kind === "overlap"
        ? t("readoutOverlap", {
            w,
            h,
            other: widgetName(others[blocker.index]!, locale),
          })
        : t("readout", { w, h, column: x + 1, row: y + 1 }),
  };
}

/** The grid's cells no widget covers, row by row. */
export function freeCells(
  widgets: ReadonlyArray<StudioPlacement>,
  columns: number,
  rows: number,
): Array<{ x: number; y: number }> {
  const covered = (x: number, y: number) =>
    widgets.some(
      (widget) =>
        x >= widget.x &&
        x < widget.x + widget.w &&
        y >= widget.y &&
        y < widget.y + widget.h,
    );
  const cells: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      if (!covered(x, y)) cells.push({ x, y });
    }
  }
  return cells;
}
