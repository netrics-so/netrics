"use client";

import { Fragment, type ReactNode } from "react";

import type { DashboardWidget } from "@netrics/contracts";

import type { StudioContextValue } from "../../context/studio-context";
import { TablePickScope } from "../fields/table-source";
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
            group.keptAcrossWidgets ? group.id : `${group.id}:${ctx.widget.id}`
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
 * measure's table). The same tree for every widget, so a type change
 * never remounts the tabs.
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
  return (
    <TablePickScope
      widget={widget}
      models={studio.catalog.models}
      tables={studio.tableCatalog.tables}
      filters={studio.draft.settings.dataFilters ?? []}
      dispatch={studio.dispatch}
      workspaceId={studio.workspaceId}
    >
      {children}
    </TablePickScope>
  );
}
