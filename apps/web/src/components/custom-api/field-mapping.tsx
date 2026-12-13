"use client";

import { useState } from "react";

import {
  CUSTOM_API_LIMITS,
  type CustomApiField,
  type CustomApiFieldSuggestion,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";

import {
  canBeKey,
  canBeTime,
  chooseKey,
  keyHint,
  marksLost,
  setFieldType,
  toggleField,
  type BuilderState,
  type FieldType,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";

import { detailIds, FieldDetails, TypeSelect } from "./field-details";
import { useReveal } from "./field-issues";
import type { StepProps } from "./step-props";

export const FIELD_TYPES: readonly (FieldType | "image")[] = [
  "string",
  "boolean",
  "integer",
  "number",
  "decimal",
  "date",
  "timestamp",
  "json",
  "image",
];

/** A field's type as the type select shows it ("image" for image URLs). */
export const typeOf = (
  field: Pick<CustomApiField, "type" | "role">,
): FieldType | "image" => (field.role === "image" ? "image" : field.type);

/** From this many fields on, the table gets a search and a height of its own. */
export const MAPPING_SEARCH_FROM = 12;

/** Whether a field matches the mapping's search (name or source path). */
export function fieldMatches(field: CustomApiField, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    field.name.toLowerCase().includes(q) || field.path.toLowerCase().includes(q)
  );
}

/** Removes a field from the mapping, as unticking it in the tree does. */
export function removeField(
  state: BuilderState,
  field: CustomApiField,
): BuilderState {
  return toggleField(
    state,
    {
      path: field.path,
      id: field.id,
      name: field.name,
      type: field.type,
      nullable: field.nullable,
      samples: [],
    },
    false,
  );
}

/**
 * The ticked fields (plan Task 23): a table of name, source path, type
 * (with what the test suggested) and the Key and Time marks; each row's
 * menu edits its details (name, unit and currency, may be empty,
 * classification), makes it the key, uses it as the time or removes it.
 * The table fits the column (the source path gives way first, the rows
 * stack on a phone with the type on a line of its own); from
 * `MAPPING_SEARCH_FROM` fields on it has a search above it and scrolls
 * in a region of its own height, so 500 fields scroll there, never the
 * step. A long name is cut with its
 * whole text as title in the table and wraps in the details.
 */
export function FieldMapping({
  state,
  update,
  suggestions,
  editing: editingProp,
  onEditingChange,
}: StepProps & {
  suggestions: readonly CustomApiFieldSuggestion[];
  /** The field whose details are open (controlled), if any. */
  editing?: string | null;
  onEditingChange?: (id: string | null) => void;
}) {
  const t = useT("customApi.response");
  const all = useT("customApi");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [ownEditing, setOwnEditing] = useState<string | null>(null);
  const editing = editingProp !== undefined ? editingProp : ownEditing;
  const setEditing = (id: string | null) => {
    setOwnEditing(id);
    onEditingChange?.(id);
  };
  const fields = state.stream.fields;
  const key = state.stream.keyFields[0] ?? null;
  const time = state.stream.reportingField;
  const many = fields.length > MAPPING_SEARCH_FROM;
  const shown = many ? fields.filter((f) => fieldMatches(f, query)) : fields;
  // A field of a details editor that is closed, or of a row the search
  // hides: open it, so "Before you continue" can focus it.
  useReveal((target) => {
    if (target === FIELD_IDS.fieldMapping) {
      // The whole list, so what the issue is about is in it.
      setQuery("");
      return;
    }
    const field = fields.find((f) =>
      Object.values(detailIds(f)).includes(target),
    );
    if (!field) return;
    setQuery("");
    setEditing(field.id);
  });

  /** A field's Key and Time marks, or nothing. */
  const marks = (field: CustomApiField) =>
    field.id === key || field.id === time ? (
      <span className="flex flex-wrap gap-1">
        {field.id === key ? (
          <StatusChip tone="neutral">{t("key")}</StatusChip>
        ) : null}
        {field.id === time ? (
          <StatusChip tone="neutral">{t("timeMark")}</StatusChip>
        ) : null}
      </span>
    ) : null;
  // A type change that takes a mark the new type cannot hold (setFieldType
  // drops it): said under the field's row, and once out loud. What it
  // says follows the state: a replacement the builder picked is named,
  // and a mark set again (or the type changed back) ends it.
  const [lost, setLost] = useState<Lost | null>(null);
  const changeType = (field: CustomApiField, value: FieldType | "image") => {
    const type = value === "image" ? "string" : value;
    const marks = marksLost(state, { id: field.id, type });
    const next = setFieldType(state, field.id, value);
    setLost(
      marks.length
        ? {
            id: field.id,
            type: t(`types.${value}`),
            time: marks.includes("time")
              ? (next.stream.reportingField ?? null)
              : undefined,
            key: marks.includes("key")
              ? (next.stream.keyFields[0] ?? null)
              : undefined,
          }
        : null,
    );
    update((current) => setFieldType(current, field.id, value));
  };
  const lostText = lost ? noticeOf(lost, state, t) : "";
  const columns: DataTableColumn<CustomApiField>[] = [
    {
      id: "name",
      header: t("columns.field"),
      role: "primary",
      truncate: (field) => field.name,
      cell: (field) => field.name,
    },
    {
      id: "path",
      // Gives way first in a narrow column: then on the row's line.
      priority: "low",
      header: t("columns.path"),
      truncate: (field) => field.path,
      cell: (field) => <code className="font-mono">{field.path}</code>,
    },
    {
      id: "type",
      // A control: never on the row's line, its own line when stacked.
      priority: "always",
      header: t("columns.type"),
      minWidth: 12,
      cell: (field) => {
        const suggestion = suggestions.find((s) => s.path === field.path);
        const suggested = suggestion
          ? typeOf({ type: suggestion.type, role: suggestion.role })
          : null;
        return (
          <TypeSelect
            label={`${field.path}: ${t("columns.type")}`}
            value={typeOf(field)}
            {...(suggested
              ? {
                  description: t("suggested", {
                    type: t(`types.${suggested}`),
                  }),
                }
              : {})}
            options={FIELD_TYPES.map((type) => ({
              value: type,
              label: t(`types.${type}`),
            }))}
            onChange={(value) =>
              changeType(field, value as FieldType | "image")
            }
          />
        );
      },
    },
    {
      id: "marks",
      header: t("columns.marks"),
      // Stacked, the marks show under the name (phoneDetail), so a
      // field without one has no empty line.
      omittable: true,
      cell: marks,
    },
  ];

  if (fields.length === 0) return null;
  // More fields than a data set keeps: Response's issue, said here too.
  const over = fields.length - CUSTOM_API_LIMITS.fieldsPerStream;
  const hint = keyHint(state);
  const nameOf = (id: string | null) =>
    fields.find((f) => f.id === id)?.name ?? "";
  const open = fields.find((f) => f.id === editing) ?? null;

  return (
    // The mapping's anchor ("Before you continue" links here), whatever
    // the list's length or search; the focus can land on it.
    <div
      id={FIELD_IDS.fieldMapping}
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-3 outline-none"
      data-slot="field-mapping"
    >
      {/* Mounted before its words change, so the change is read out. */}
      <p role="status" className="sr-only">
        {lostText}
      </p>
      {over > 0 ? (
        <Banner
          tone="warning"
          title={all("issues.tooManyFields", {
            max: CUSTOM_API_LIMITS.fieldsPerStream,
            remove: over,
          })}
        />
      ) : null}
      {many ? (
        <Toolbar
          label={t("mapping.toolbarLabel")}
          search={{
            value: query,
            onValueChange: setQuery,
            label: t("mapping.searchLabel"),
            clearLabel: t("mapping.searchClear"),
          }}
          count={`${t("mapping.count", {
            shown: shown.length,
            total: fields.length,
          })}${
            over > 0
              ? ` · ${t("mapping.limit", { max: CUSTOM_API_LIMITS.fieldsPerStream })}`
              : ""
          }`}
        />
      ) : null}
      {/* A long list scrolls in a box of its own height (a region named
          like the table, a tab stop for the arrow keys), never the step. */}
      <div
        {...(shown.length > MAPPING_SEARCH_FROM
          ? {
              role: "region",
              "aria-label": t("mapping.tableLabel"),
              tabIndex: 0,
              "data-slot": "field-mapping-scroll",
              className:
                "max-h-120 min-w-0 overflow-y-auto overscroll-contain rounded-card outline-none focus-visible:focus-ring",
            }
          : { className: "min-w-0" })}
      >
        <DataTable<CustomApiField>
          label={t("mapping.tableLabel")}
          columns={columns}
          rows={shown}
          rowKey={(field) => field.id}
          rowDetail={(field) =>
            lost?.id === field.id && lostText ? (
              <span className="text-warn-ink">{lostText}</span>
            ) : null
          }
          phoneDetail={marks}
          locale={locale}
          rowMenuLabel={(field) => t("mapping.rowMenu", { name: field.name })}
          rowMenu={(field) => (
            <>
              <DropdownMenuItem
                icon="pencil"
                onClick={() => setEditing(field.id)}
              >
                {t("mapping.edit")}
              </DropdownMenuItem>
              {field.id !== key && canBeKey(field) ? (
                <DropdownMenuItem
                  onClick={() =>
                    update((current) =>
                      chooseKey(current, { keyField: field.id }),
                    )
                  }
                >
                  {t("mapping.makeKey")}
                </DropdownMenuItem>
              ) : null}
              {field.id === time || canBeTime(field) ? (
                <DropdownMenuItem
                  onClick={() =>
                    update((current) =>
                      chooseKey(current, {
                        reportingField: field.id === time ? null : field.id,
                      }),
                    )
                  }
                >
                  {field.id === time
                    ? t("mapping.stopTime")
                    : t("mapping.useAsTime")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                onClick={() => {
                  if (editing === field.id) setEditing(null);
                  update((current) => removeField(current, field));
                }}
              >
                {t("mapping.remove")}
              </DropdownMenuItem>
            </>
          )}
          empty={
            <EmptyState
              icon="search"
              title={t("mapping.noMatch", { query: query.trim() })}
              action={
                <Button variant="secondary" onClick={() => setQuery("")}>
                  {t("mapping.searchClear")}
                </Button>
              }
            />
          }
        />
      </div>
      {open ? (
        <FieldDetails
          field={open}
          state={state}
          update={update}
          onDone={() => setEditing(null)}
        />
      ) : null}
      {hint ? (
        <Banner
          tone="warning"
          role="status"
          title={t("keyWarning", { key: nameOf(hint.field) })}
          {...(hint.time
            ? {
                action: (
                  <Actions>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() =>
                        update((current) =>
                          chooseKey(current, { keyField: hint.time }),
                        )
                      }
                    >
                      {t("useTimeKey", { time: nameOf(hint.time) })}
                    </Button>
                  </Actions>
                ),
              }
            : {})}
        />
      ) : null}
    </div>
  );
}

/**
 * A mark a type change took: the field, its new type's name, and who
 * holds the mark now (undefined: this mark was not lost; null: nobody,
 * the user picks one).
 */
interface Lost {
  id: string;
  type: string;
  time?: string | null;
  key?: string | null;
}

/**
 * What the notice says now, or "" once it no longer holds: the mark was
 * set again (on this or another field) since, or the picked replacement
 * changed.
 */
function noticeOf(
  lost: Lost,
  state: StepProps["state"],
  t: WebTranslator<"customApi.response">,
): string {
  const stream = state.stream;
  const nameOf = (id: string) =>
    stream.fields.find((f) => f.id === id)?.name ?? id;
  const parts: string[] = [];
  if (lost.time !== undefined && stream.reportingField === lost.time)
    parts.push(
      lost.time === null
        ? t("mapping.lostTime", { type: lost.type })
        : t("mapping.nowTime", { type: lost.type, name: nameOf(lost.time) }),
    );
  if (lost.key !== undefined && (stream.keyFields[0] ?? null) === lost.key)
    parts.push(
      lost.key === null
        ? t("mapping.lostKey", { type: lost.type })
        : t("mapping.nowKey", { type: lost.type, name: nameOf(lost.key) }),
    );
  // A removed field has no row to say it under.
  if (!stream.fields.some((f) => f.id === lost.id)) return "";
  return parts.join(" ");
}
