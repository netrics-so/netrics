"use client";

import { useId, useRef, useState } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";

import {
  availablePlaceholders,
  bodyPlaceholders,
  setMethod,
  variableIdFromLabel,
  withBody,
  withRequest,
  type BuilderState,
  type BuilderVariable,
  type KeyValue,
  type RequestMethod,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import { KeyValueRows, type Track } from "./key-value-rows";
import { RequestBody } from "./request-body";
import { enteredSecrets, SecretInputs } from "./step-login";
import type { StepProps } from "./step-props";

const METHODS: readonly RequestMethod[] = ["GET", "POST"];

/** Where "Insert value" puts a placeholder: the last focused template input. */
type Target =
  | { kind: "path" }
  | { kind: "query" | "headers"; index: number }
  | { kind: "json" }
  | { kind: "variables" };

/**
 * The target "Insert value" uses now: the last focused input while it is
 * shown, else the path (#886 review). A body editor hidden by GET or by
 * the other body kind, or a removed row, is never edited unseen.
 */
export function insertionTarget(target: Target, state: BuilderState): Target {
  const { method, body } = state.stream;
  switch (target.kind) {
    case "path":
      return target;
    case "json":
    case "variables": {
      const kind = target.kind === "json" ? "json" : "graphql";
      return method === "POST" && body.kind === kind
        ? target
        : { kind: "path" };
    }
    default:
      return state.stream[target.kind][target.index]
        ? target
        : { kind: "path" };
  }
}

/**
 * The placeholders "Insert value" offers for where it inserts (#887): a
 * body takes no page values (ADR 0030 §1), nor does a POST path, which
 * stays on its endpoint between pages; the URL parameters and headers
 * take every one.
 */
export function placeholdersFor(target: Target, state: BuilderState): string[] {
  const shown = insertionTarget(target, state);
  return shown.kind === "json" ||
    shown.kind === "variables" ||
    (shown.kind === "path" && state.stream.method === "POST")
    ? bodyPlaceholders(state)
    : availablePlaceholders(state);
}

/** The help under "Insert value", for where it inserts. */
function placeholderHelpKey(target: Target, state: BuilderState) {
  const shown = insertionTarget(target, state);
  if (shown.kind === "json" || shown.kind === "variables")
    return "placeholderBodyHelp";
  return shown.kind === "path" && state.stream.method === "POST"
    ? "placeholderPostPathHelp"
    : "placeholderHelp";
}

function insertAt(text: string, value: string, start: number, end: number) {
  return text.slice(0, start) + value + text.slice(end);
}

/**
 * Step 3 (built on @netrics/ui, plan Task 22): the method beside the
 * path, query parameters and headers as rows, the POST body, "Insert
 * value", the connection values (a secret one masked and sent once) and
 * the test request.
 */
export function StepRequest({
  state,
  update,
  pending,
  values: secretValues,
  onValueChange,
  savedVariableIds = new Set(),
  onSaveSecrets,
  onTest,
}: StepProps & {
  pending: boolean;
  /** Secrets typed but not saved yet (kept by the builder, never stored). */
  values: Readonly<Record<string, string>>;
  onValueChange: (name: string, value: string | undefined) => void;
  /** Variables of the saved definition: their ids stay (connections use them). */
  savedVariableIds?: ReadonlySet<string>;
  onSaveSecrets: (secrets: Record<string, string>) => Promise<boolean>;
  onTest: () => void;
}) {
  const t = useT("customApi.request");
  const login = useT("customApi.login");
  const methodHelpId = useId();
  const insertHelpId = useId();
  const path = useFieldIssue(FIELD_IDS.path);
  const cursor = useRef<{ target: Target; start: number; end: number }>({
    target: { kind: "path" },
    start: state.stream.path.length,
    end: state.stream.path.length,
  });
  // The list follows the insertion target (the ref doesn't re-render).
  const [focused, setFocused] = useState<Target>(cursor.current.target);
  const placeholders = placeholdersFor(focused, state);
  const track =
    (target: Target): Track =>
    (event) => {
      const input = event.currentTarget;
      cursor.current = {
        target,
        start: input.selectionStart ?? input.value.length,
        end: input.selectionEnd ?? input.value.length,
      };
      setFocused((current) =>
        current.kind === target.kind &&
        ("index" in current ? current.index : -1) ===
          ("index" in target ? target.index : -1)
          ? current
          : target,
      );
    };
  const setRequest = (
    patch: Partial<Pick<BuilderState["stream"], "path" | "query" | "headers">>,
  ) => update((current) => withRequest(current, patch));

  const insert = (name: string) => {
    const text = `{{${name}}}`;
    // A hidden editor is no target: the placeholder goes to the path's end.
    const kept = insertionTarget(cursor.current.target, state);
    const { target, start, end } =
      kept === cursor.current.target
        ? cursor.current
        : {
            target: kept,
            start: state.stream.path.length,
            end: state.stream.path.length,
          };
    if (target !== cursor.current.target) setFocused(target);
    update((current) => {
      if (target.kind === "json" || target.kind === "variables") {
        const typed = current.stream.body[target.kind];
        const at = Math.min(start, typed.length);
        return withBody(current, {
          [target.kind]: insertAt(typed, text, at, Math.min(end, typed.length)),
        });
      }
      if (target.kind === "path") {
        const path = current.stream.path;
        const at = Math.min(start, path.length);
        return withRequest(current, {
          path: insertAt(path, text, at, Math.min(end, path.length)),
        });
      }
      const rows = current.stream[target.kind];
      const row = rows[target.index];
      if (!row) return current;
      const at = Math.min(start, row.value.length);
      const next = rows.map((r, i) =>
        i === target.index
          ? {
              ...r,
              value: insertAt(r.value, text, at, Math.min(end, r.value.length)),
            }
          : r,
      );
      return withRequest(current, { [target.kind]: next });
    });
    cursor.current = {
      target,
      start: start + text.length,
      end: start + text.length,
    };
  };

  const rows = (kind: "query" | "headers") => (
    <KeyValueRows
      label={t(kind)}
      rows={state.stream[kind]}
      onChange={(next: KeyValue[]) => setRequest({ [kind]: next })}
      nameLabel={t("name")}
      valueLabel={t("value")}
      addLabel={t("addRow")}
      removeLabel={t("remove")}
      nameId={(index) => FIELD_IDS.rowName(kind, index)}
      valueId={(index) => FIELD_IDS.rowValue(kind, index)}
      onTrackValue={(index) => track({ kind, index })}
    />
  );

  const secretEntries = state.variables
    .filter((v) => v.secret && v.id)
    .map((v) => ({ name: v.id, label: v.label || v.id }));
  const entered = enteredSecrets(
    Object.fromEntries(
      secretEntries
        .filter((e) => secretValues[e.name] !== undefined)
        .map((e) => [e.name, secretValues[e.name]!]),
    ),
  );
  const pathTracking = {
    onFocus: track({ kind: "path" }),
    onSelect: track({ kind: "path" }),
    onKeyUp: track({ kind: "path" }),
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        {/* The method beside the path, as the request line reads. */}
        <div className="grid min-w-0 items-start gap-3 phone:grid-cols-[auto_minmax(0,1fr)]">
          <SegmentedControl
            label={t("method")}
            value={state.stream.method}
            onValueChange={(method) =>
              update((current) => setMethod(current, method as RequestMethod))
            }
            options={METHODS.map((method) => ({
              value: method,
              label: method,
            }))}
            aria-describedby={methodHelpId}
          />
          <Field label={t("path")} {...issueProps(path)}>
            <Input
              id={FIELD_IDS.path}
              value={state.stream.path}
              spellCheck={false}
              autoComplete="off"
              placeholder="/"
              {...pathTracking}
              onBlur={path.onBlur}
              onChange={(event) => setRequest({ path: event.target.value })}
            />
          </Field>
        </div>
        <p
          id={methodHelpId}
          className="m-0 text-[13px] leading-5 break-words text-ink-muted"
        >
          {t(state.stream.method === "POST" ? "postHelp" : "getHelp")}
        </p>
      </div>
      {rows("query")}
      {rows("headers")}
      <RequestBody
        state={state}
        update={update}
        onTrack={(kind) => track({ kind })}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <Actions>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="secondary"
                  size="small"
                  icon="plus"
                  aria-describedby={insertHelpId}
                />
              }
            >
              {t("insert")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {placeholders.map((name) => (
                <DropdownMenuItem key={name} onClick={() => insert(name)}>
                  {`{{${name}}}`}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </Actions>
        <p
          id={insertHelpId}
          className="m-0 text-[13px] leading-5 break-words text-ink-muted"
        >
          {t(placeholderHelpKey(focused, state))}
        </p>
      </div>

      <FieldGroup label={t("variables")} description={t("variablesHelp")}>
        <div className="flex min-w-0 flex-col gap-3">
          {state.variables.length ? (
            <ol className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
              {state.variables.map((variable, index) => (
                <VariableRow
                  key={index}
                  index={index}
                  variable={variable}
                  savedVariableIds={savedVariableIds}
                  update={update}
                />
              ))}
            </ol>
          ) : null}
          <Actions>
            <Button
              variant="secondary"
              size="small"
              icon="plus"
              onClick={() =>
                update((current) => ({
                  ...current,
                  variables: [
                    ...current.variables,
                    { id: "", label: "", secret: false, value: "" },
                  ],
                }))
              }
            >
              {t("addVariable")}
            </Button>
          </Actions>
          {secretEntries.length ? (
            <div className="flex min-w-0 flex-col gap-4">
              <SecretInputs
                entries={secretEntries}
                stored={state.secretsSet}
                values={secretValues}
                idPrefix="custom-api-secret-variable"
                onChange={onValueChange}
              />
              <Actions>
                <Button
                  variant="secondary"
                  disabled={pending || !entered}
                  {...(!entered
                    ? { disabledReason: login("saveNothing") }
                    : {})}
                  onClick={async () => {
                    if (entered) await onSaveSecrets(entered);
                  }}
                >
                  {login("save")}
                </Button>
              </Actions>
            </div>
          ) : null}
        </div>
      </FieldGroup>

      <Actions>
        <Button
          variant="secondary"
          icon="api"
          disabled={pending}
          onClick={onTest}
        >
          {t("send")}
        </Button>
      </Actions>
    </div>
  );
}

/** One connection value: its label (and placeholder), secret mark, test value. */
function VariableRow({
  index,
  variable,
  savedVariableIds,
  update,
}: {
  index: number;
  variable: BuilderVariable;
  savedVariableIds: ReadonlySet<string>;
  update: StepProps["update"];
}) {
  const t = useT("customApi.request");
  const labelIssue = useFieldIssue(FIELD_IDS.variableLabel(index));
  const valueIssue = useFieldIssue(FIELD_IDS.variableValue(index));
  const rowLabel = `${t("variables")} ${index + 1}`;
  const change = (patch: (v: BuilderVariable) => BuilderVariable) =>
    update((current) => ({
      ...current,
      variables: current.variables.map((v, i) => (i === index ? patch(v) : v)),
    }));
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-card border border-line-soft p-4">
      <div className="grid min-w-0 items-start gap-x-3 gap-y-2 phone:grid-cols-2">
        <Field
          label={t("label")}
          {...(variable.id ? { description: `{{${variable.id}}}` } : {})}
          {...issueProps(labelIssue)}
        >
          <Input
            id={FIELD_IDS.variableLabel(index)}
            aria-label={`${rowLabel}: ${t("label")}`}
            value={variable.label}
            autoComplete="off"
            onBlur={labelIssue.onBlur}
            onChange={(event) => {
              const label = event.target.value;
              update((current) => {
                const taken = new Set(
                  current.variables
                    .filter((_, i) => i !== index)
                    .map((v) => v.id),
                );
                return {
                  ...current,
                  variables: current.variables.map((v, i) =>
                    i === index
                      ? {
                          ...v,
                          label,
                          // A saved variable keeps its id: connections
                          // hold their values under it.
                          id: savedVariableIds.has(v.id)
                            ? v.id
                            : variableIdFromLabel(label, taken),
                        }
                      : v,
                  ),
                };
              });
            }}
          />
        </Field>
        {variable.secret ? null : (
          <Field label={t("testValue")} {...issueProps(valueIssue)}>
            <Input
              id={FIELD_IDS.variableValue(index)}
              aria-label={`${variable.label || rowLabel}: ${t("testValue")}`}
              value={variable.value}
              autoComplete="off"
              onBlur={valueIssue.onBlur}
              onChange={(event) => {
                const value = event.target.value;
                change((v) => ({ ...v, value }));
              }}
            />
          </Field>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <Checkbox
          label={t("secret")}
          description={t("secretHelp")}
          checked={variable.secret}
          onCheckedChange={(secret) =>
            change((v) => ({ ...v, secret, value: "" }))
          }
        />
        <Actions>
          <Button
            variant="ghost"
            icon="trash"
            aria-label={`${rowLabel}: ${t("remove")}`}
            onClick={() =>
              update((current) => ({
                ...current,
                variables: current.variables.filter((_, i) => i !== index),
              }))
            }
          >
            {t("remove")}
          </Button>
        </Actions>
      </div>
    </li>
  );
}
