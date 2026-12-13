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
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { useFieldMessages } from "@netrics/ui/components/field-message";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";

import {
  canBeKey,
  canBeTime,
  chooseKey,
  keyHint,
  marksLost,
  setFieldCurrency,
  setFieldType,
  setNullable,
  toggleField,
  updateField,
  type BuilderState,
  type FieldType,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useLocale, useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue, useReveal } from "./field-issues";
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

const NUMERIC = new Set<string>(["integer", "number", "decimal"]);
const MONEY = new Set<string>(["integer", "decimal"]);

/** From this many fields on, the table gets a search and a height of its own. */
export const MAPPING_SEARCH_FROM = 12;

/** A field's details editor: its inputs' ids. */
export const detailIds = (field: Pick<CustomApiField, "id">) => ({
  name: FIELD_IDS.fieldDetail(field.id, "name"),
  unit: FIELD_IDS.fieldDetail(field.id, "unit"),
  currency: FIELD_IDS.fieldDetail(field.id, "currency"),
  retention: FIELD_IDS.fieldDetail(field.id, "retention"),
});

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
  // drops it): said under the field's row, and once out loud.
  const [lost, setLost] = useState<{
    id: string;
    text: string;
  } | null>(null);
  const changeType = (field: CustomApiField, value: FieldType | "image") => {
    const type = value === "image" ? "string" : value;
    const marks = marksLost(state, { id: field.id, type });
    const name = t(`types.${value}`);
    setLost(
      marks.length
        ? {
            id: field.id,
            text: marks
              .map((mark) =>
                t(mark === "time" ? "mapping.lostTime" : "mapping.lostKey", {
                  type: name,
                }),
              )
              .join(" "),
          }
        : null,
    );
    update((current) => setFieldType(current, field.id, value));
  };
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
    <div className="flex min-w-0 flex-col gap-3" data-slot="field-mapping">
      {/* Mounted before its words change, so the change is read out. */}
      <p role="status" className="sr-only">
        {lost?.text ?? ""}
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
              id: FIELD_IDS.fieldMapping,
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
            lost?.id === field.id ? (
              <span className="text-warn-ink">{lost.text}</span>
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
 * One field's details under the table: its name (a long one wraps in
 * the title), unit and currency for figures, whether it may be empty,
 * and its classification (with how long personal data is kept).
 */
function FieldDetails({
  field,
  state,
  update,
  onDone,
}: StepProps & { field: CustomApiField; onDone: () => void }) {
  const t = useT("customApi.response");
  const ids = detailIds(field);
  const key = state.stream.keyFields[0] ?? null;
  const strings = state.stream.fields.filter(
    (f) => f.type === "string" && !f.role,
  );
  const named = (label: string) => `${field.path}: ${label}`;
  // A refusal that names one of these fields shows at it.
  const nameIssue = useFieldIssue(ids.name);
  const unitIssue = useFieldIssue(ids.unit);
  const retentionIssue = useFieldIssue(ids.retention);
  return (
    <Card
      title={field.name || field.path}
      description={field.path}
      headingLevel={4}
      as="div"
      data-testid="custom-api-field-details"
      footer={
        <Actions align="end">
          <Button variant="secondary" onClick={onDone}>
            {t("mapping.done")}
          </Button>
        </Actions>
      }
    >
      <div className="grid min-w-0 gap-4 phone:grid-cols-2">
        <Field
          label={t("columns.name")}
          className="phone:col-span-2"
          {...issueProps(nameIssue)}
        >
          <Input
            id={ids.name}
            aria-label={named(t("columns.name"))}
            value={field.name}
            maxLength={100}
            onChange={(event) =>
              update((current) =>
                updateField(current, field.id, { name: event.target.value }),
              )
            }
          />
        </Field>
        {NUMERIC.has(field.type) ? (
          <Field label={t("columns.unit")} {...issueProps(unitIssue)}>
            <Input
              id={ids.unit}
              aria-label={named(t("columns.unit"))}
              value={field.unit ?? ""}
              maxLength={100}
              onChange={(event) =>
                update((current) =>
                  updateField(current, field.id, {
                    unit: event.target.value || undefined,
                  }),
                )
              }
            />
          </Field>
        ) : null}
        {MONEY.has(field.type) && strings.length ? (
          <Field label={t("columns.currency")}>
            <Select
              id={ids.currency}
              aria-label={named(t("columns.currency"))}
              value={field.currencyField ?? "none"}
              onValueChange={(value) =>
                update((current) =>
                  // A currency that is never empty, and a unit.
                  setFieldCurrency(
                    current,
                    field.id,
                    value === "none" ? undefined : value,
                  ),
                )
              }
              options={[
                { value: "none", label: t("noCurrency") },
                ...strings.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </Field>
        ) : null}
        <Field label={t("columns.classification")}>
          <Select
            aria-label={named(t("columns.classification"))}
            value={field.classification}
            onValueChange={(value) => {
              const classification = value as CustomApiField["classification"];
              update((current) =>
                updateField(current, field.id, {
                  classification,
                  retentionDays:
                    classification === "personal"
                      ? (field.retentionDays ?? 90)
                      : undefined,
                }),
              );
            }}
            options={(["public", "internal", "personal"] as const).map(
              (value) => ({ value, label: t(`classifications.${value}`) }),
            )}
          />
        </Field>
        {field.classification === "personal" ? (
          <Field label={t("columns.retention")} {...issueProps(retentionIssue)}>
            <Input
              id={ids.retention}
              type="number"
              inputMode="numeric"
              min={1}
              aria-label={named(t("columns.retention"))}
              value={field.retentionDays ?? ""}
              onChange={(event) =>
                update((current) =>
                  updateField(current, field.id, {
                    retentionDays: Number(event.target.value) || undefined,
                  }),
                )
              }
            />
          </Field>
        ) : null}
        <Checkbox
          className="phone:col-span-2"
          label={t("columns.nullable")}
          {...(key === field.id ? { description: t("keyNotNullable") } : {})}
          checked={field.nullable}
          disabled={key === field.id}
          onCheckedChange={(checked) =>
            update((current) => setNullable(current, field.id, checked))
          }
        />
      </div>
    </Card>
  );
}

/**
 * A field's type: the package Select, described by what the test
 * suggested in the package's description line (useFieldMessages), as a
 * Field's description is.
 */
function TypeSelect({
  label,
  value,
  description,
  options,
  onChange,
}: {
  label: string;
  value: string;
  description?: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const { describedBy, messages } = useFieldMessages(
    description ? { description } : {},
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-slot="type-select">
      <Select
        aria-label={label}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        value={value}
        onValueChange={onChange}
        options={options}
      />
      {messages}
    </div>
  );
}
