"use client";

import { useState, type ReactNode } from "react";

import {
  CUSTOM_API_LIMITS,
  parseDataPath,
  readDataPath,
  suggestCustomApiFieldType,
  type CustomApiFieldSuggestion,
} from "@netrics/contracts";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";

import { PreviewTable } from "@/components/data/preview-table";
import {
  hostOf,
  imageHostsSeen,
  toggleField,
  withImageHosts,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useLocale, useT } from "@/lib/i18n/client";

import { FieldMapping } from "./field-mapping";
import { JsonTree } from "./json-tree";
import type { StepProps } from "./step-props";

type Json = Parameters<typeof JsonTree>[0]["value"];

const isObject = (value: unknown): value is Record<string, Json> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The first record at the records path of a response body (an object). */
export function firstRecord(body: Json, records: string): Json | undefined {
  let value: unknown;
  try {
    value = readDataPath(body, parseDataPath(records));
  } catch {
    return undefined;
  }
  if (Array.isArray(value)) return value.find(isObject);
  return isObject(value) ? value : undefined;
}

/**
 * A field for a leaf the server did not suggest (beyond the first records,
 * or an array item such as `daily.time[0]`): its type is suggested from
 * the value in the first record (#834).
 */
export function plainSuggestion(
  path: string,
  record?: Json,
): CustomApiFieldSuggestion {
  const id =
    path
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^(?![a-z])/, "f_")
      .slice(0, 90) || "field";
  let value: unknown;
  let name = "";
  try {
    const segments = parseDataPath(path);
    value = record === undefined ? undefined : readDataPath(record, segments);
    for (const segment of [...segments].reverse())
      if ("key" in segment) {
        name = segment.key;
        break;
      }
  } catch {
    value = undefined;
  }
  const values = value === undefined || value === null ? [] : [value];
  return {
    path,
    id,
    name: path,
    ...suggestCustomApiFieldType(name, values),
    nullable: true,
    samples: [],
  };
}

/** Exact host or "*.example.com" (as the connection matches image hosts). */
function hostAllowed(host: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) =>
    pattern.startsWith("*.")
      ? host.endsWith(pattern.slice(1)) && host !== pattern.slice(2)
      : host === pattern,
  );
}

/** A quiet line of a step (what to do next, a count). */
function Quiet({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-sm leading-5 break-words text-ink-muted">
      {children}
    </p>
  );
}

/**
 * The hosts images are copied from (#834): shown once a field is an image.
 * Hosts seen in the test's records but not allowed are offered.
 */
export function ImageHosts({
  state,
  update,
}: Pick<StepProps, "state" | "update">) {
  const t = useT("customApi.response.images");
  const locale = useLocale();
  if (!state.stream.fields.some((f) => f.role === "image")) return null;
  const list = (hosts: readonly string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(hosts);
  const environment =
    state.environments.find((e) => e.id === state.environmentId) ??
    state.environments[0];
  const apiHost = environment ? hostOf(environment.baseUrl) : null;
  const apiHostname = apiHost ? new URL(`https://${apiHost}`).hostname : null;
  const current = state.images?.hosts ?? [];
  const seen = imageHostsSeen(state);
  const blocked = seen.filter((host) =>
    current.length ? !hostAllowed(host, current) : host !== apiHostname,
  );
  // Allowing goes past the limit: the user removes hosts first.
  const room =
    CUSTOM_API_LIMITS.imageHosts - (current.length ? current.length : 0);
  const commit = (next: string[]) =>
    update((current) => withImageHosts(current, next));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Field
        label={t("label")}
        description={`${t("help")}${
          current.length === 0 && apiHost
            ? ` ${t("apiOnly", { host: apiHost })}`
            : ""
        }`}
      >
        <Input
          id={FIELD_IDS.imageHosts}
          key={current.join(",")}
          defaultValue={current.join(", ")}
          placeholder={apiHostname ?? ""}
          spellCheck={false}
          autoComplete="off"
          onBlur={(event) => commit(event.target.value.split(/[\s,]+/))}
        />
      </Field>
      {blocked.length ? (
        <Banner
          tone="info"
          role="status"
          title={t("seen", { hosts: list(blocked) })}
          {...(room >= blocked.length
            ? {
                action: (
                  <Actions>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={() =>
                        commit(current.length ? [...current, ...blocked] : seen)
                      }
                    >
                      {t("allow", { hosts: list(blocked) })}
                    </Button>
                  </Actions>
                ),
              }
            : {})}
        >
          {room >= blocked.length
            ? null
            : t("limit", { max: CUSTOM_API_LIMITS.imageHosts })}
        </Banner>
      ) : null}
    </div>
  );
}

/**
 * Step 4 (plan Task 23): where the records are (the response as a tree,
 * then the list they are in), then which fields to keep and how (the
 * tree's ticks and the field mapping), then the mapped rows. The tree
 * and the tables scroll inside their own boxes.
 */
export function StepResponse({
  state,
  update,
  pending,
  previewStale,
  onPickRecords,
  onRefresh,
}: StepProps & {
  pending: boolean;
  /** The fields changed since the last test. */
  previewStale: boolean;
  /** Picks the record list and tests again for its fields. */
  onPickRecords: (path: string) => void;
  onRefresh: () => void;
}) {
  const t = useT("customApi.response");
  const [choosing, setChoosing] = useState(false);
  const test = state.lastTest;
  const body = test?.response?.body;
  if (!test || body === undefined)
    // Editing a saved definition: its fields can be changed without a test
    // (#834); ticking others needs one.
    return (
      <div className="flex min-w-0 flex-col gap-5">
        <Quiet>{t("noTest")}</Quiet>
        <FieldMapping state={state} update={update} suggestions={[]} />
        <ImageHosts state={state} update={update} />
      </div>
    );

  const records = state.stream.records;
  if (records === null || choosing) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <Heading level={3}>{t("recordsTitle")}</Heading>
        <Quiet>{t("pickRecords")}</Quiet>
        <JsonTree
          key={`records-${test.response?.bytes}`}
          id={FIELD_IDS.recordsTree}
          value={body}
          mode="records"
          recordPath={records}
          suggestedPath={test.recordArrays[0]?.path ?? null}
          fieldPaths={new Set()}
          onPickRecords={(path) => {
            setChoosing(false);
            onPickRecords(path);
          }}
        />
        {isObject(body) || (choosing && records !== null) ? (
          <Actions>
            {isObject(body) ? (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setChoosing(false);
                  onPickRecords("");
                }}
              >
                {t("wholeResponse")}
              </Button>
            ) : null}
            {choosing && records !== null ? (
              <Button variant="ghost" onClick={() => setChoosing(false)}>
                {t("keepRecords")}
              </Button>
            ) : null}
          </Actions>
        ) : null}
      </div>
    );
  }

  const counted = test.records.path === records;
  const record = firstRecord(body, records);
  const fieldPaths = new Set(state.stream.fields.map((f) => f.path));
  const suggestion = (path: string) =>
    (counted ? test.suggestions.find((s) => s.path === path) : undefined) ??
    plainSuggestion(path, record);
  const fields = state.stream.fields;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="flex min-w-0 flex-col gap-3" data-slot="records">
        <Heading level={3}>{t("recordsTitle")}</Heading>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p className="m-0 min-w-0 text-sm leading-5 break-all text-ink">
            {t("recordsAt", {
              path: records === "" ? t("wholeResponse") : records,
              count: counted ? test.records.count : 0,
            })}
          </p>
          <Actions>
            <Button
              variant="ghost"
              size="small"
              onClick={() => setChoosing(true)}
            >
              {t("changeRecords")}
            </Button>
          </Actions>
        </div>
        {counted && test.records.found && test.records.count === 0 ? (
          <Banner tone="warning" role="status" title={t("noRecords")} />
        ) : null}
        {!counted && !pending ? (
          <Actions>
            <Button variant="secondary" onClick={onRefresh}>
              {t("updatePreview")}
            </Button>
          </Actions>
        ) : null}
      </section>
      <section className="flex min-w-0 flex-col gap-3" data-slot="fields">
        <Heading level={3}>{t("fieldsTitle")}</Heading>
        {counted && record !== undefined ? (
          <>
            <Quiet>{t("pickFields")}</Quiet>
            <JsonTree
              key={`fields-${records}-${test.response?.bytes}`}
              id={FIELD_IDS.fieldsTree}
              label={t("fieldsTreeLabel")}
              value={record}
              mode="fields"
              recordPath={records}
              fieldPaths={fieldPaths}
              onToggleField={(path, on) =>
                update((current) => toggleField(current, suggestion(path), on))
              }
            />
          </>
        ) : null}
        <FieldMapping
          state={state}
          update={update}
          suggestions={counted ? test.suggestions : []}
        />
        <ImageHosts state={state} update={update} />
      </section>
      {fields.length ? (
        <section className="flex min-w-0 flex-col gap-3" data-slot="preview">
          <Heading level={3}>
            {t("preview", { count: test.rows.length })}
          </Heading>
          {previewStale ? (
            <Banner
              tone="info"
              title={t("previewStale")}
              action={
                <Actions>
                  <Button
                    variant="secondary"
                    size="small"
                    disabled={pending}
                    onClick={onRefresh}
                  >
                    {t("updatePreview")}
                  </Button>
                </Actions>
              }
            />
          ) : null}
          {test.mapping.skipped > 0 ? (
            <Banner
              tone="warning"
              role="status"
              title={t("skipped", { count: test.mapping.skipped })}
            />
          ) : null}
          {Object.entries(test.mapping.nulled)
            .filter(([, count]) => count > 0)
            .map(([field, count]) => (
              <Quiet key={field}>
                {t("nulled", {
                  field: fields.find((f) => f.id === field)?.name ?? field,
                  count,
                })}
              </Quiet>
            ))}
          <PreviewTable
            fields={fields
              .filter((f) => test.rows.some((row) => f.id in row))
              .map((f) => ({
                id: f.id,
                name: f.name,
                type: f.type,
                nullable: f.nullable,
                ...(f.unit ? { unit: f.unit } : {}),
              }))}
            rows={test.rows}
          />
        </section>
      ) : null}
    </div>
  );
}
