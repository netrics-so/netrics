"use client";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { PublishedModelCatalog } from "@netrics/contracts";
import type {
  DashboardDataFilter,
  Locale,
  RowsWidgetBinding,
  RowsWidgetColumn,
} from "@netrics/domain";

import { useConfirmation, type Question } from "@/components/confirm-dialog";
import type { ExpressionDraft } from "@/lib/expression-draft";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale } from "@/lib/i18n/client";
import { probeRowsPersonal } from "@/lib/rows-probe";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  keyedSequence,
  rememberRowsAttribution,
  rowsApplyColumns,
  rowsAttribution,
  rowsBindingAfterEdit,
  rowsConsent,
  rowsSourceFields,
  withPersonalFields,
  type RowsField,
  type RowsServerNamed,
  type RowsWidget,
} from "@/lib/studio-rows";
import {
  addedMappings,
  tableAtVersion,
  withAddedMappings,
  type BindableTable,
} from "@/lib/studio-tables";
import type { PreparationVersion } from "@/lib/use-preparation-versions";

type CatalogModel = PublishedModelCatalog["models"][number];

/**
 * The question before personal fields are shown on screens (#948, owner
 * decision): it names the personal columns and says that every TV and
 * kiosk showing the dashboard shows them to anyone in the room.
 */
export function personalQuestion(
  names: readonly string[],
  locale: Locale,
): Question {
  const t = webTranslator(locale, "data.dashboard.rows");
  return {
    title: t("personalTitle"),
    text: names.length
      ? t("personalText", {
          list: new Intl.ListFormat(locale, { type: "conjunction" }).format(
            names,
          ),
          count: names.length,
        })
      : t("personalTextUnknown"),
    confirm: t("personalConfirm"),
    cancel: t("personalCancel"),
  };
}

/**
 * Asks `personalQuestion` in the app's dialog; render `dialog`. With
 * `returnFocusTo` the focus goes there once it is answered (the control
 * that asked, read then).
 */
export function usePersonalConfirmation(
  returnFocusTo?: RefObject<HTMLElement | null>,
) {
  const locale = useLocale();
  const { ask, dialog } = useConfirmation();
  const confirm = (names: readonly string[]) =>
    ask({
      ...personalQuestion(names, locale),
      ...(returnFocusTo ? { returnFocusTo } : {}),
    });
  return { confirm, dialog };
}

/**
 * A new rows widget, or another widget changed into one (#948 review),
 * checked before it is made: the server's read of its binding without a
 * confirmation and the catalogue name the personal fields it shows; those
 * are asked for, and confirming adds exactly them (`personalFields`).
 * `prepare` answers the widget to make, or null when cancelled; any other
 * widget as it is.
 */
export function useRowsWidgetConsent(
  workspaceId: string | undefined,
  filters: readonly DashboardDataFilter[],
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
) {
  const { confirm, dialog } = usePersonalConfirmation();
  const track = useTrackEdit();
  const check = async <W extends { type: string }>(
    widget: W,
    isCurrent: () => boolean,
  ): Promise<W | null> => {
    const binding = (widget as unknown as { binding: RowsWidgetBinding })
      .binding;
    const server = workspaceId
      ? await probeRowsPersonal(workspaceId, filters, binding)
      : {};
    if (!isCurrent()) return null;
    const consent = rowsConsent(
      binding,
      binding.columns,
      rowsSourceFields(binding.source, tables, models),
      server,
    );
    if (consent.confirm && !(await confirm(consent.confirm))) return null;
    return {
      ...widget,
      binding: withPersonalFields(binding, consent.personalFields),
    };
  };
  /**
   * The widget to make once checked. The check counts as a pending edit
   * of the Studio until it answers (#1022). `apply` makes it (the
   * caller's dispatch) while it is still wanted, before the check stops
   * counting: a save waiting for the count, or Save enabled again, finds
   * the widget in the draft.
   */
  const prepare = <W extends { type: string }>(
    widget: W,
    /** Whether it is still wanted once the server answered (#948 review). */
    isCurrent: () => boolean = () => true,
    apply?: (made: W) => void,
  ): Promise<W | null> => {
    const applied = (made: W | null) => {
      if (made && apply && isCurrent()) apply(made);
      return made;
    };
    return widget.type !== "rows"
      ? Promise.resolve(widget).then(applied)
      : // Moot (another slide, a newer choice): no longer pending.
        track(check(widget, isCurrent).then(applied), isCurrent);
  };
  return { prepare, dialog };
}

/** What `useRowsColumnChecks` reads from the rows editor. */
export interface RowsColumnChecksInput {
  widget: RowsWidget;
  binding: RowsWidgetBinding;
  source: RowsWidgetBinding["source"];
  tableRef: { ref: string; version?: number } | null;
  listed: BindableTable | undefined;
  versions: PreparationVersion[] | null | undefined;
  fields: readonly RowsField[];
  tables: readonly BindableTable[];
  models: readonly CatalogModel[];
  filters: DashboardDataFilter[];
  workspaceId: string;
  /** The server's check of a proposed binding, for tests. */
  probeColumns?: (binding: RowsWidgetBinding) => Promise<RowsServerNamed>;
  confirm: (names: readonly string[]) => Promise<boolean>;
  track: <T>(work: Promise<T>, isCurrent?: () => boolean) => Promise<T>;
  /** `dataFilters`: the shared filters, changed in the same undo step. */
  set: (
    next: RowsWidgetBinding,
    extra?: { dataFilters?: DashboardDataFilter[] },
  ) => void;
  setDraft: (next: ExpressionDraft | undefined) => void;
  setShowFilter: (show: boolean) => void;
  setFilterError: (error: string | null) => void;
}

/**
 * The rows editor's column checks (#948 review, #1022), moved unchanged
 * from RowsFields: a column's, the source's and the version's server
 * check, asked for what it names, each applied only while it is the
 * latest of its key on the same source and the editor is there.
 */
export function useRowsColumnChecks({
  widget,
  binding,
  source,
  tableRef,
  listed,
  versions,
  fields,
  tables,
  models,
  filters,
  workspaceId,
  probeColumns,
  confirm,
  track,
  set,
  setDraft,
  setShowFilter,
  setFilterError,
}: RowsColumnChecksInput) {
  // Late answers never overwrite newer edits (#948 review): per column
  // (and for the source) only the latest request's answer is used, applied
  // to the binding as it is then, and none once the editor is gone (the
  // widget made another type, say) or the source or version changed.
  const [sequence] = useState(keyedSequence);
  useEffect(() => {
    sequence.open();
    return () => sequence.close();
  }, [sequence]);
  const latest = useRef(binding);
  const latestFilters = useRef(filters);
  useEffect(() => {
    latest.current = binding;
    latestFilters.current = filters;
  });
  const sourceKey = (of: RowsWidgetBinding) => JSON.stringify(of.source);
  /** Whether an answer for `key` still applies to the widget as it is. */
  const applies = (key: string, token: number, source: string) =>
    sequence.isLatest(key, token) && sourceKey(latest.current) === source;
  /** What the server says a proposed binding shows that is personal. */
  const probe = (proposed: RowsWidgetBinding) =>
    probeColumns
      ? probeColumns(proposed)
      : probeRowsPersonal(workspaceId, filters, proposed, widget.id);
  /**
   * Columns after an edit (`change`, applied to the columns as they are):
   * fields the server or the catalogue name that are not confirmed are
   * asked for first, naming their columns (cancel keeps the columns).
   */
  const changeColumnsNow = async (
    change: (columns: RowsWidgetColumn[]) => RowsWidgetColumn[] | null,
    touched: readonly string[],
    /** The column's identity: a newer edit of it supersedes this one. */
    key: string,
  ) => {
    const proposed = change(binding.columns);
    if (!proposed) return;
    const token = sequence.next(`column:${key}`);
    const source = sourceKey(binding);
    const server = await probe({ ...binding, columns: proposed });
    if (!applies(`column:${key}`, token, source)) return;
    // Applied by the column's identity to the binding as it is now: a
    // column moved or removed meanwhile drops the answer (#948 review).
    const apply = () =>
      rowsApplyColumns(
        latest.current,
        change,
        fields,
        touched,
        server,
        rowsAttribution(widget.id),
      );
    const asked = apply();
    if (!asked) return;
    if (asked.confirm && !(await confirm(asked.confirm))) return;
    if (!applies(`column:${key}`, token, source)) return;
    // As the binding is now; only what was asked for is confirmed.
    const now = apply();
    if (
      !now ||
      (now.confirm ?? []).join("\u0000") !==
        (asked.confirm ?? []).join("\u0000")
    )
      return;
    if (asked.confirm)
      rememberRowsAttribution(widget.id, now.binding.columns, fields, server);
    set(now.binding);
  };
  /**
   * Another source: its starting columns, confirmed first where one needs
   * it. Only an accepted switch drops the pending row filter (a cancelled
   * one keeps every edit, #948 review). The confirmation of the old source
   * does not carry over.
   */
  const switchSourceNow = async (
    made: RowsWidgetBinding,
    sourceFields: readonly RowsField[],
    proposed?: DashboardDataFilter[],
  ) => {
    const token = sequence.next("source");
    const source = sourceKey(binding);
    const added = proposed ? addedMappings(filters, proposed) : [];
    const server = await probe(made);
    if (!applies("source", token, source)) return;
    const consent = rowsConsent({}, made.columns, sourceFields, server);
    if (consent.confirm && !(await confirm(consent.confirm))) return;
    if (!applies("source", token, source)) return;
    if (consent.confirm)
      rememberRowsAttribution(widget.id, made.columns, sourceFields, server);
    setDraft(undefined);
    setShowFilter(false);
    setFilterError(null);
    // The number of rows chosen stays; the proposed mappings go into the
    // filters as they are now, in the same undo step (#1466).
    set(
      withPersonalFields(
        { ...made, limit: latest.current.limit },
        consent.personalFields,
      ),
      added.length
        ? { dataFilters: withAddedMappings(latestFilters.current, added) }
        : {},
    );
  };
  /**
   * Another version of a preparation (#948 review): its output's fields
   * may classify the columns otherwise. The confirmation of the version
   * it was given for is cleared, and checked again against the new one
   * (fields it cannot tell yet count as unknown).
   */
  const switchVersionNow = async (version: number | undefined) => {
    if (!tableRef) return;
    const entry =
      version === undefined
        ? undefined
        : versions?.find((candidate) => candidate.version === version);
    const destination =
      version === undefined
        ? listed
        : entry?.outputs
          ? tableAtVersion(
              listed ?? {
                id: tableRef.ref,
                fields: [] as BindableTable["fields"],
              },
              entry,
            )
          : undefined;
    const to: RowsField[] = destination
      ? rowsSourceFields(source, tables, models, destination)
      : binding.columns.map((column) => {
          const known = fields.find((field) => field.id === column.id);
          return {
            ...(known ?? {
              id: column.id,
              name: column.id,
              type: "string" as const,
              displayed: [column.id],
            }),
            personal: false,
            personalFields: [],
            unknown: true,
          };
        });
    const nextSource = {
      table: {
        ref: tableRef.ref,
        ...(version === undefined ? {} : { version }),
      },
    };
    const token = sequence.next("source");
    const was = sourceKey(binding);
    const server = await probe({ ...binding, source: nextSource });
    if (!applies("source", token, was)) return;
    const current = latest.current;
    const consent = rowsConsent({}, current.columns, to, server);
    if (consent.confirm && !(await confirm(consent.confirm))) return;
    if (!applies("source", token, was)) return;
    const now = latest.current;
    if (consent.confirm)
      rememberRowsAttribution(widget.id, now.columns, to, server);
    // Another version may type its fields otherwise: the next save
    // records them as that version has them.
    set(
      rowsBindingAfterEdit(
        now,
        withPersonalFields(
          { ...now, source: nextSource },
          consent.personalFields,
        ),
        to,
        Object.keys(now.fieldTypes ?? {}),
      ),
    );
  };
  // Each counts as a pending edit until its answer is applied or dropped:
  // the Studio's save waits for it (#1022).
  // Each starts its request (taking its token) before its first await, so
  // it holds a save up only while it is the latest of its key on the
  // same source: a newer edit or the editor gone releases it at once.
  const live = <T>(key: string, run: Promise<T>) => {
    const token = sequence.current(key);
    const source = sourceKey(latest.current);
    return track(run, () => token !== undefined && applies(key, token, source));
  };
  const changeColumns = (...args: Parameters<typeof changeColumnsNow>) =>
    live(`column:${args[2]}`, changeColumnsNow(...args));
  const switchSource = (...args: Parameters<typeof switchSourceNow>) =>
    live("source", switchSourceNow(...args));
  const switchVersion = (version: number | undefined) =>
    live("source", switchVersionNow(version));
  return { latest, changeColumns, switchSource, switchVersion };
}
