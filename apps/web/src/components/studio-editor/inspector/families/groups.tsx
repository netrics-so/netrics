"use client";

import { Fragment, type ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";

import { widgetKey } from "@/lib/studio-document";
import { isTableMeasureWidget } from "@/lib/studio-tables";

import type { StudioContextValue } from "../../context/studio-context";
import { TablePickContext } from "../fields/table-source";
import { useTablePick } from "../fields/use-table-pick";
import type { FamilyContext, Group } from "./types";

/**
 * A tab's groups, in the family's order. Each is drawn anew for another
 * widget (keyed by the widget here, once) unless it is kept across
 * widgets; a type change keeps the widget, so a group both types draw
 * stays mounted.
 */
export function Groups<T extends DashboardWidget["type"]>({
  groups,
  ctx,
}: {
  groups: readonly Group<T>[];
  ctx: FamilyContext<T>;
}) {
  return (
    <>
      {groups.map((group) => (
        <Fragment
          key={
            group.keptAcrossWidgets
              ? group.id
              : `${group.id}:${widgetKey(ctx.studio.state, ctx.widget.id)}`
          }
        >
          {group.render(ctx)}
        </Fragment>
      ))}
    </>
  );
}

/**
 * What the families' tabs share, read once around them (a table-bound
 * measure's table, for its Data and Style tabs). The same tree for every
 * widget, so a type or source change never remounts the tabs (the focus
 * stays where it was); for a widget not bound to a table it reads nothing.
 */
export function FamilyScope({
  studio,
  widget,
  children,
}: {
  studio: StudioContextValue;
  widget: DashboardWidget;
  children: ReactNode;
}) {
  const pick = useTablePick({
    widget: isTableMeasureWidget(widget) ? widget : null,
    models: studio.catalog.models,
    tables: studio.tableCatalog.tables,
    filters: studio.draft.settings.dataFilters ?? [],
    dispatch: studio.dispatch,
    workspaceId: studio.workspaceId,
  });
  return <TablePickContext value={pick}>{children}</TablePickContext>;
}
