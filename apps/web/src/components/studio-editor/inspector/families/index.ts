import type { WidgetType } from "@netrics/domain";

import { BAR } from "./bar";
import { CLOCK } from "./clock";
import { COMPARE } from "./compare";
import { COUNTDOWN } from "./countdown";
import { GAUGE } from "./gauge";
import { IMAGE } from "./image";
import { ITEMS } from "./items";
import { LINE } from "./line";
import { MEASURE } from "./measure";
import { METRIC } from "./metric";
import { REVIEW } from "./review";
import { ROWS } from "./rows";
import { STATE } from "./state";
import { STATUS } from "./status";
import { TABLE } from "./table";
import { TEXT } from "./text";
import type { Family } from "./types";

/**
 * Every widget type's family (`families/<type>.tsx`): what its Data (or
 * Content) and Style tabs draw, in order. A type missing here does not
 * compile.
 */
export const FAMILIES: { [T in WidgetType]: Family<T> } = {
  metric: METRIC,
  line: LINE,
  bar: BAR,
  image: IMAGE,
  text: TEXT,
  clock: CLOCK,
  table: TABLE,
  status: STATUS,
  compare: COMPARE,
  countdown: COUNTDOWN,
  gauge: GAUGE,
  review: REVIEW,
  measure: MEASURE,
  items: ITEMS,
  state: STATE,
  rows: ROWS,
};

/** The family of `type`, typed by it. */
export function familyFor<T extends WidgetType>(type: T): Family<T> {
  return FAMILIES[type];
}
