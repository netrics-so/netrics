"use client";

import { useEffect, useMemo, useRef } from "react";

import type {
  ProjectFilterQuery,
  PublishedModelCatalog,
} from "@netrics/contracts";

import { getDataSources } from "@/lib/data-api";
import { loadPublishedModels } from "@/lib/dashboard-data-api";
import type { BindableTable } from "@/lib/studio-tables";
import { loadBindableTables } from "@/lib/use-bindable-tables";
import { pickableModels } from "@/lib/use-published-models";

import {
  useOptionList,
  type OptionListStatus,
} from "../shared/use-option-list";

type CatalogModel = PublishedModelCatalog["models"][number];

/*
 * The sources the Studio's pickers offer: the published models and the
 * tables (#573, #947), each an option list (`useOptionList`) read once
 * per picker scope for the session. A failure leaves the list empty with
 * its retry; the Source field says so (its `loadError`), and the banner
 * offers to read them again.
 */

/** The published models, with how their read stands and its retry. */
export type ModelCatalog = {
  models: CatalogModel[];
  status: OptionListStatus;
  retry(): void;
};

/** The tables, with how their read stands and its retry. */
export type TableCatalog = {
  tables: BindableTable[];
  status: OptionListStatus;
  retry(): void;
};

/** What the draft binds, read when the catalog loads (a later bind is in it). */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Published models narrowed to the picker scope (`pickerQuery`), keeping
 * the models in `keep` (already bound), so an existing binding to a model
 * of an archived or other project still reads its measures.
 */
export function usePublishedModels(
  workspaceId: string,
  scope: { query: ProjectFilterQuery; keep: ReadonlySet<string> },
): ModelCatalog {
  const queryKey = JSON.stringify(scope.query);
  // One entry: every model, and which of them the scope holds.
  const list = useOptionList<{
    all: CatalogModel[];
    inScope: ReadonlySet<string>;
  }>(`models|${workspaceId}|${queryKey}`, async () => {
    const query = JSON.parse(queryKey) as ProjectFilterQuery;
    const [all, scoped] = await Promise.all([
      loadPublishedModels(workspaceId),
      loadPublishedModels(workspaceId, query),
    ]);
    return [
      {
        all: all.models,
        inScope: new Set(scoped.models.map((model) => model.modelId)),
      },
    ];
  });
  const loaded = list.options[0];
  const keep = scope.keep;
  const models = useMemo(
    () => (loaded ? pickableModels(loaded.all, loaded.inScope, keep) : []),
    [loaded, keep],
  );
  const { status, retry } = list;
  // One object while nothing in it changes (the Studio's context holds it).
  return useMemo(() => ({ models, status, retry }), [models, status, retry]);
}

/**
 * Tables for the Studio's source pickers (#947), narrowed to the picker
 * scope like the published models, keeping the tables the draft binds.
 * Listing them needs `data:preview`, which every role that edits
 * dashboards has; a failure leaves the pickers with the models alone.
 */
export function useBindableTables(
  workspaceId: string,
  scope: { query: ProjectFilterQuery; keep: ReadonlySet<string> },
): TableCatalog {
  const queryKey = JSON.stringify(scope.query);
  const keep = useLatest(scope.keep);
  const list = useOptionList<BindableTable>(
    `tables|${workspaceId}|${queryKey}`,
    async () => {
      const query = JSON.parse(queryKey) as ProjectFilterQuery;
      const { tables } = await loadBindableTables(
        (given?: ProjectFilterQuery) =>
          getDataSources(workspaceId, undefined, given),
        Object.keys(query).length ? query : null,
        keep.current,
      );
      return tables;
    },
  );
  const { options: tables, status, retry } = list;
  return useMemo(() => ({ tables, status, retry }), [tables, status, retry]);
}
