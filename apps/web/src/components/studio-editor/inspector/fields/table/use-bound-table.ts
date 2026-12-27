"use client";

import type { TableMeasureWidgetBinding } from "@netrics/domain";

import {
  findTable,
  tableAtVersion,
  tablePreparationId,
  type BindableTable,
} from "@/lib/studio-tables";
import {
  pinStatus,
  usePreparationVersions,
  type PinStatus,
  type PreparationVersion,
} from "@/lib/use-preparation-versions";

/**
 * The table a widget binds and the version it pins: a table-bound
 * measure's `binding.table`, a rows widget's `binding.source.table`.
 */
export type BoundTableRef = TableMeasureWidgetBinding["table"];

/** Where the bound table is looked up and its versions read. */
export type BoundTableSource = {
  /** The bindable tables, each at its latest output. */
  tables: readonly BindableTable[];
  workspaceId: string;
  /** Published versions, for tests; otherwise loaded. */
  versions?: PreparationVersion[];
};

/** A widget's table as it reads it (#947, #948). */
export type BoundTable = {
  /** The table as the list has it (its latest output); none when gone. */
  listed: BindableTable | undefined;
  /** The preparation of a preparation output, read from the saved ref. */
  preparationId: string | undefined;
  /** The output node of a preparation output; "" for any other table. */
  output: string;
  /** The preparation's published versions (null while loading). */
  versions: PreparationVersion[] | null;
  /** How the versions are read: failed, more pages, load more, retry. */
  loaded: ReturnType<typeof usePreparationVersions>;
  /** Where the pinned version stands. */
  pin: PinStatus;
  /** The pinned version, once listed. */
  pinned: PreparationVersion | undefined;
  /**
   * An output a later version removed, which the pinned version still has:
   * listed nowhere, so made from the saved ref and that version.
   */
  standIn: BindableTable | null;
  /**
   * The table with the fields the widget reads: the pinned version's own
   * (which may differ from the latest output's); none until they are known.
   */
  table: BindableTable | undefined;
  /** The pinned version's fields are loading or could not be had. */
  unresolved: boolean;
};

/**
 * A widget's bound table at its pinned version (#947 and #948, ADR 0032):
 * the measure's and the rows widget's one resolution. Called on every
 * render whether the widget is bound to a table or not (`ref` null reads
 * nothing), so the hooks around it keep their order across a type or
 * source change.
 */
export function useBoundTable(
  ref: BoundTableRef | null,
  { tables, workspaceId, versions: given }: BoundTableSource,
): BoundTable {
  const listed = ref ? findTable(tables, ref.ref) : undefined;
  // From the saved ref: a pinned output a later version removed is listed
  // nowhere, but its pinned version still has it.
  const preparationId = ref ? tablePreparationId(ref.ref) : undefined;
  const output = ref ? ref.ref.split(":").slice(2).join(":") : "";
  const loaded = usePreparationVersions(
    workspaceId,
    given ? undefined : preparationId,
    ref?.version,
  );
  const versions = given ?? loaded.versions;
  const pin = given
    ? pinStatus({
        pinned: ref?.version,
        versions: given,
        next: null,
        failed: false,
      })
    : loaded.pin;
  // A pinned version reads that version's output, whose fields may differ
  // from the latest one's: until they are known nothing falls back to the
  // latest output's fields.
  const pinned =
    ref?.version === undefined
      ? undefined
      : versions?.find((entry) => entry.version === ref.version);
  const standIn: BindableTable | null =
    ref && !listed && preparationId !== undefined && pinned
      ? {
          id: ref.ref,
          name: output,
          kind: "prepared",
          fields: [],
          generationId: null,
          rowCount: null,
          schemaVersion: pinned.version,
          aggregated: false,
          expiresAt: null,
          connectionId: null,
        }
      : null;
  const base = listed ?? standIn;
  const table =
    pin === "none"
      ? listed
      : pin === "ready" && base
        ? tableAtVersion(base, pinned)
        : undefined;
  return {
    listed,
    preparationId,
    output,
    versions,
    loaded,
    pin,
    pinned,
    standIn,
    table,
    unresolved: pin === "loading" || pin === "failed",
  };
}
