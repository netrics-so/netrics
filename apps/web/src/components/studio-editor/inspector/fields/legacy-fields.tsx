"use client";

import { Fragment, type ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";
import type { WidgetType } from "@netrics/domain";

import { ItemsFields } from "../../items-fields";
import { RowsFields } from "../../rows-fields";
import { StateFields } from "../../state-fields";
import { ClockStyleFields } from "./clock-fields";
import { CountdownStyleFields } from "./countdown-fields";
import { WidgetExclusions } from "./filter-exclusions";
import { GaugeDataFields, GaugeStyleFields } from "./gauge-fields";
import { ImageWidgetStyleFields } from "./image-widget-fields";
import { ReviewDataFields } from "./review-fields";
import { StatusStyleFields } from "./status-fields";
import { TextStyleFields } from "./text-fields";
import type { WidgetPanelProps } from "./widget-fields-props";
import { WIDGET_TABS, type FieldGroup } from "../widget-tabs";

/*
 * The old fields of the families not rebuilt yet (web UI redesign, stage
 * 5, Task 13; plan "Surface roots, task by task"): each inside the legacy
 * wrapper (`.studio-page` for the old tokens, `.studio` and
 * `.studio-inspector` for studio.css's field rules), so they keep their
 * look and work as before inside the rebuilt inspector's tabs. One entry
 * per family, grouped by the task that rebuilds it; that task deletes
 * only its own entry (a rebase keeps both sides), and Task 21 deletes the
 * empty file. Nothing rebuilt may sit inside the wrapper.
 */

/** The legacy wrapper around old field markup. */
function Legacy({ children }: { children: ReactNode }) {
  return (
    // studio.css makes `.studio-page` its parent's height and gives
    // `.studio-inspector` a padding and an edge of its own: here the
    // inspector's body lays it out.
    <div className="studio-page studio" style={{ height: "auto" }}>
      <div
        className="studio-inspector"
        style={{ padding: 0, border: 0, overflow: "visible" }}
      >
        {children}
      </div>
    </div>
  );
}

type Of<T extends WidgetType> = WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: T }>;
};

/**
 * One old component of a family and the field groups it draws: the tab
 * it sits in is the one `WIDGET_TABS` gives those groups, so the table is
 * what the screen renders from. A part that draws several groups needs
 * them in one tab until its family is rebuilt (`legacy-fields.test.tsx`).
 * A part already rebuilt on the package that an old family shares
 * (`rebuilt`, the exclusions) is drawn outside the legacy wrapper.
 */
export type LegacyPart = {
  groups: readonly FieldGroup[];
  render: (props: WidgetPanelProps) => ReactNode;
  rebuilt?: true;
};

/**
 * Which shared filters apply: one component for every family (Task 14,
 * `filter-exclusions.tsx`), outside the wrapper.
 */
const EXCLUSIONS: LegacyPart = {
  groups: ["exclusions"],
  render: (props) => <WidgetExclusions props={props} />,
  rebuilt: true,
};

/** The families' old fields, by type. */
export const LEGACY_FIELDS: Partial<Record<WidgetType, readonly LegacyPart[]>> =
  {
    // Task 16: rows, items and state.
    rows: [
      {
        groups: ["rows"],
        render: (props) => {
          const widget = props.widget as Of<"rows">["widget"];
          return (
            <RowsFields
              key={widget.id}
              widget={widget}
              filterDraft={props.filterDraft}
              onFilterDraftChange={props.onFilterDraftChange}
              models={props.models ?? []}
              tables={props.tables ?? []}
              tablesFailed={props.tablesFailed ?? false}
              connections={props.connections}
              filters={props.dataFilters ?? []}
              workspaceId={props.workspaceId}
              dispatch={props.dispatch}
            />
          );
        },
      },
      EXCLUSIONS,
    ],
    items: [
      {
        groups: ["items"],
        render: (props) => {
          const widget = props.widget as Of<"items">["widget"];
          return (
            <ItemsFields
              key={widget.id}
              widget={widget}
              models={props.models ?? []}
              filters={props.dataFilters ?? []}
              workspaceId={props.workspaceId}
              dispatch={props.dispatch}
            />
          );
        },
      },
      EXCLUSIONS,
    ],
    state: [
      {
        groups: ["state"],
        render: (props) => {
          const widget = props.widget as Of<"state">["widget"];
          return (
            <StateFields
              key={widget.id}
              widget={widget}
              models={props.models ?? []}
              filters={props.dataFilters ?? []}
              workspaceId={props.workspaceId}
              dispatch={props.dispatch}
            />
          );
        },
      },
      EXCLUSIONS,
    ],
    // Task 17: gauge, review, status, text, clock, countdown and image.
    gauge: [
      {
        groups: ["goal"],
        render: (props) => <GaugeDataFields {...(props as Of<"gauge">)} />,
      },
      EXCLUSIONS,
      {
        groups: ["style"],
        render: (props) => <GaugeStyleFields {...(props as Of<"gauge">)} />,
      },
    ],
    review: [
      {
        groups: ["review", "reviewStyle", "hideReview"],
        render: (props) => (
          <ReviewDataFields
            {...props}
            widget={props.widget as Of<"review">["widget"]}
          />
        ),
      },
      EXCLUSIONS,
    ],
    status: [
      {
        groups: ["sources", "showAge"],
        render: (props) => <StatusStyleFields {...(props as Of<"status">)} />,
      },
    ],
    text: [
      {
        groups: ["text"],
        render: (props) => <TextStyleFields {...(props as Of<"text">)} />,
      },
    ],
    clock: [
      {
        groups: ["clock"],
        render: (props) => <ClockStyleFields {...(props as Of<"clock">)} />,
      },
    ],
    countdown: [
      {
        groups: ["countdown"],
        render: (props) => (
          <CountdownStyleFields {...(props as Of<"countdown">)} />
        ),
      },
    ],
    image: [
      {
        groups: ["image"],
        render: (props) => (
          <ImageWidgetStyleFields {...(props as Of<"image">)} />
        ),
      },
    ],
  };

/**
 * The old parts `WIDGET_TABS` puts in `tab` for `type`, in the table's
 * order of their groups.
 */
export function legacyPartsIn(
  type: WidgetType,
  tab: "data" | "style",
): LegacyPart[] {
  const order = WIDGET_TABS[type][tab];
  return (LEGACY_FIELDS[type] ?? [])
    .filter((part) => part.groups.every((group) => order.includes(group)))
    .sort((a, b) => order.indexOf(a.groups[0]!) - order.indexOf(b.groups[0]!));
}

/**
 * A family's old fields for one tab, inside the legacy wrapper; null when
 * the family has been rebuilt or has nothing in that tab.
 */
export function LegacyFields({
  tab,
  props,
}: {
  tab: "data" | "style";
  props: WidgetPanelProps;
}) {
  const parts = legacyPartsIn(props.widget.type, tab);
  if (parts.length === 0) return null;
  // Consecutive old parts share one wrapper; a rebuilt part sits outside.
  const runs: LegacyPart[][] = [];
  for (const part of parts) {
    const last = runs.at(-1);
    if (last && !last[0]!.rebuilt && !part.rebuilt) last.push(part);
    else runs.push([part]);
  }
  return (
    <>
      {runs.map((run) => {
        const key = run.map((part) => part.groups.join(",")).join(";");
        const drawn = run.map((part) => (
          <Fragment key={part.groups.join(",")}>{part.render(props)}</Fragment>
        ));
        return run[0]!.rebuilt ? (
          <Fragment key={key}>{drawn}</Fragment>
        ) : (
          <Legacy key={key}>{drawn}</Legacy>
        );
      })}
    </>
  );
}

/** Whether the widget's family has old fields in `tab`. */
export function hasLegacyFields(type: WidgetType, tab: "data" | "style") {
  return legacyPartsIn(type, tab).length > 0;
}
