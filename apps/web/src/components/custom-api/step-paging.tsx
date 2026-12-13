"use client";

import { useState, type ReactNode } from "react";

import type {
  CustomApiPagination,
  CustomApiTestResponse,
  CustomApiWindow,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { Select } from "@netrics/ui/components/select";

import {
  bodyLeafPaths,
  DEFAULT_WINDOW,
  endsAtArrayElement,
  pageValuePlacement,
  placePageValue,
  setFirstPage,
  setPageBodyPath,
  setPageParam,
  type PageValue,
} from "@/lib/custom-api-builder";

import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import { JsonTree } from "./json-tree";
import type { StepProps } from "./step-props";

const DEFAULT_WINDOW_STEP_DAYS =
  DEFAULT_WINDOW.type === "none" ? 7 : DEFAULT_WINDOW.stepDays;
const DEFAULT_BACKFILL_DAYS =
  DEFAULT_WINDOW.type === "none" ? 30 : DEFAULT_WINDOW.backfillDays;

export const PAGINATION_TYPES: readonly CustomApiPagination["type"][] = [
  "none",
  "page_number",
  "offset",
  "cursor",
  "next_url",
];

/** The settings a newly chosen paging style starts with. */
export function defaultPagination(
  type: CustomApiPagination["type"],
): CustomApiPagination {
  switch (type) {
    case "none":
      return { type };
    case "page_number":
      return { type, param: "page", start: 1 };
    case "offset":
      return { type, offsetParam: "offset", limitParam: "limit", limit: 100 };
    case "cursor":
      return { type, cursorPath: "", param: "cursor" };
    case "next_url":
      return { type, source: "body", path: "" };
  }
}

/** The pagination properties of each page value: URL parameter and body path. */
const PAGE_PROPERTIES = {
  cursor: { param: "param", bodyPath: "bodyPath" },
  offset: { param: "offsetParam", bodyPath: "offsetBodyPath" },
  limit: { param: "limitParam", bodyPath: "limitBodyPath" },
} as const;

/** Pages and records a paging test fetched. */
export function fetchedOf(test: CustomApiTestResponse): {
  pages: number;
  records: number;
} {
  const counted = test.log.every((entry) => entry.records !== null);
  return {
    pages: test.log.length,
    records: counted
      ? test.log.reduce((sum, entry) => sum + (entry.records ?? 0), 0)
      : test.rows.length,
  };
}

export const WINDOW_FORMATS = [
  "date",
  "timestamp",
  "unix_seconds",
  "unix_millis",
] as const;

/** Two fields side by side from 720 px, one over the other on phones. */
function Pair({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-w-0 items-start gap-4 phone:grid-cols-2">
      {children}
    </div>
  );
}

/** A text field of the step, with its issue (FieldIssuesProvider). */
function TextField({
  id,
  label,
  value,
  onChange,
  description,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
}) {
  const issue = useFieldIssue(id);
  return (
    <Field
      label={label}
      {...(description ? { description } : {})}
      {...issueProps(issue)}
    >
      <Input
        id={id}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onBlur={issue.onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/** A whole-number field (empty is undefined), with its issue. */
function NumberField({
  id,
  label,
  value,
  onChange,
  min = 0,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  min?: number;
}) {
  const issue = useFieldIssue(id);
  return (
    <Field label={label} {...issueProps(issue)}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        value={value ?? ""}
        onBlur={issue.onBlur}
        onChange={(event) =>
          onChange(
            event.target.value === "" ? undefined : Number(event.target.value),
          )
        }
      />
    </Field>
  );
}

/**
 * A value picked in the response (the cursor, the next link): the tree
 * to click it in, and what is picked, as a named group with its issue.
 */
function PickedValue({
  id,
  label,
  path,
  body,
  treeKey,
  onPick,
}: {
  id: string;
  label: string;
  path: string;
  body: Parameters<typeof JsonTree>[0]["value"] | undefined;
  treeKey: string;
  onPick: (path: string) => void;
}) {
  const t = useT("customApi.paging");
  const issue = useFieldIssue(id);
  return (
    <FieldGroup
      label={label}
      description={t("pickInTree")}
      {...issueProps(issue)}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="m-0 text-sm leading-5 break-all text-ink">
          {path ? (
            t("picked", { path })
          ) : (
            <span className="text-ink-muted">{t("notPicked")}</span>
          )}
        </p>
        {body === undefined ? (
          <p className="m-0 text-sm leading-5 text-ink-muted">
            {t("noResponse")}
          </p>
        ) : (
          <JsonTree
            key={treeKey}
            id={id}
            label={label}
            value={body}
            mode="value"
            recordPath={null}
            fieldPaths={new Set()}
            valuePath={path || null}
            onPickValue={onPick}
          />
        )}
      </div>
    </FieldGroup>
  );
}

/**
 * Step 5 (plan Task 23): the paging method (tested with up to 5 pages),
 * each showing only its own settings, then the time window. Every choice
 * says in a line when to use it; the SDK's paging rules show at the
 * setting they are about.
 */
export function StepPaging({
  state,
  update,
  pending,
  pagingTest,
  onTest,
}: StepProps & {
  pending: boolean;
  /** The last test with more than one page allowed, if any. */
  pagingTest: CustomApiTestResponse | null;
  onTest: () => void;
}) {
  const t = useT("customApi.paging");
  const pagination = state.stream.pagination;
  const post = state.stream.method === "POST";
  // Where a page value goes while neither a parameter nor a body path is
  // set yet (ADR 0030 §3: exactly one of the two).
  const [placing, setPlacing] = useState<
    Partial<Record<PageValue, "url" | "body">>
  >({});
  const window = state.stream.window;
  const body = state.lastTest?.response?.body;
  const treeKey = `value-${state.lastTest?.response?.bytes}`;
  const setPagination = (next: CustomApiPagination) =>
    update((current) => ({
      ...current,
      stream: { ...current.stream, pagination: next },
    }));
  const setWindow = (next: CustomApiWindow) =>
    update((current) => ({
      ...current,
      stream: { ...current.stream, window: next },
    }));

  const fetched = pagingTest ? fetchedOf(pagingTest) : null;
  const leaves = post ? bodyLeafPaths(state) : [];

  /** A URL parameter field; emptying it removes the parameter (never ""). */
  const paramInput = (value: PageValue, label: string) => {
    const owner = pagination as Record<string, unknown>;
    const property = PAGE_PROPERTIES[value].param;
    return (
      <TextField
        id={FIELD_IDS.pageValueParam(value)}
        label={label}
        value={(owner[property] as string | undefined) ?? ""}
        onChange={(next) =>
          setPagination(setPageParam(pagination, value, next))
        }
      />
    );
  };

  /**
   * A POST stream's page value: a URL parameter or a value of the body
   * (ADR 0030 §3), never both.
   */
  const placement = (value: PageValue, label: string) => {
    const placed =
      pageValuePlacement(pagination, value) ?? placing[value] ?? "url";
    const owner = pagination as Record<string, unknown>;
    const bodyPath =
      (owner[PAGE_PROPERTIES[value].bodyPath] as string | undefined) ?? "";
    const options =
      bodyPath && !leaves.includes(bodyPath) ? [bodyPath, ...leaves] : leaves;
    return (
      <div
        className="flex min-w-0 flex-col gap-2"
        data-testid={`custom-api-${value}-placement`}
      >
        <RadioGroup
          label={label}
          value={placed}
          onValueChange={(where) => {
            const next = where as "url" | "body";
            setPlacing((current) => ({ ...current, [value]: next }));
            setPagination(placePageValue(pagination, value, next));
          }}
          options={(["url", "body"] as const).map((where) => ({
            value: where,
            label: t(`placement.${where}`),
          }))}
        />
        {placed === "url" ? (
          paramInput(value, t("placement.param"))
        ) : (
          <BodyPathField
            id={FIELD_IDS.pageValueBodyPath(value)}
            value={bodyPath}
            options={options}
            graphql={state.stream.body.kind === "graphql"}
            onChange={(path) =>
              setPagination(setPageBodyPath(pagination, value, path))
            }
          />
        )}
      </div>
    );
  };

  const types = PAGINATION_TYPES.filter(
    // A POST request stays on its endpoint (ADR 0030 §2).
    (type) => !post || type !== "next_url",
  );

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="flex min-w-0 flex-col gap-4" data-slot="paging">
        <Heading level={3}>{t("style")}</Heading>
        <RadioGroup
          id={FIELD_IDS.pagingMethod}
          label={t("method")}
          {...(post ? { description: t("postNoNextUrl") } : {})}
          value={pagination.type}
          onValueChange={(type) =>
            setPagination(
              defaultPagination(type as CustomApiPagination["type"]),
            )
          }
          options={types.map((type) => ({
            value: type,
            label: t(`styles.${type}`),
            description: t(`styleHelp.${type}`),
          }))}
        />

        {pagination.type === "page_number" ? (
          <Pair>
            <TextField
              id={FIELD_IDS.pageParam}
              label={t("param")}
              value={pagination.param}
              onChange={(param) => setPagination({ ...pagination, param })}
            />
            <Field label={t("start")}>
              <Select
                id="custom-api-page-start"
                value={String(pagination.start)}
                onValueChange={(start) =>
                  setPagination({ ...pagination, start: start === "0" ? 0 : 1 })
                }
                options={[
                  { value: "1", label: "1" },
                  { value: "0", label: "0" },
                ]}
              />
            </Field>
            <TextField
              id={FIELD_IDS.pageSizeParam}
              label={t("sizeParam")}
              value={pagination.sizeParam ?? ""}
              onChange={(sizeParam) => {
                const { sizeParam: _old, ...rest } = pagination;
                setPagination(sizeParam ? { ...rest, sizeParam } : rest);
              }}
            />
            <NumberField
              id={FIELD_IDS.pageSize}
              label={t("size")}
              value={pagination.size}
              min={1}
              onChange={(size) => {
                const { size: _old, ...rest } = pagination;
                setPagination(size ? { ...rest, size } : rest);
              }}
            />
          </Pair>
        ) : null}

        {pagination.type === "offset" ? (
          <Pair>
            {post
              ? placement("offset", t("offsetParam"))
              : paramInput("offset", t("offsetParam"))}
            {post
              ? placement("limit", t("limitParam"))
              : paramInput("limit", t("limitParam"))}
            <NumberField
              id={FIELD_IDS.limit}
              label={t("limit")}
              value={pagination.limit}
              min={1}
              onChange={(limit) =>
                setPagination({ ...pagination, limit: limit ?? 0 })
              }
            />
          </Pair>
        ) : null}

        {pagination.type === "cursor" ? (
          <>
            {post
              ? placement("cursor", t("cursorParam"))
              : paramInput("cursor", t("cursorParam"))}
            {post && pagination.bodyPath !== undefined ? (
              <FirstPage
                value={pagination.firstPage ?? "null"}
                omitDisabled={endsAtArrayElement(pagination.bodyPath ?? "")}
                onChange={(firstPage) =>
                  setPagination(setFirstPage(pagination, firstPage))
                }
              />
            ) : null}
            <PickedValue
              id={FIELD_IDS.cursorPath}
              label={t("cursorPath")}
              path={pagination.cursorPath}
              body={body}
              treeKey={treeKey}
              onPick={(cursorPath) =>
                setPagination({ ...pagination, cursorPath })
              }
            />
          </>
        ) : null}

        {pagination.type === "next_url" ? (
          <>
            <RadioGroup
              label={t("nextSource")}
              value={pagination.source}
              onValueChange={(source) =>
                setPagination(
                  source === "body"
                    ? { type: "next_url", source: "body", path: "" }
                    : { type: "next_url", source: "link_header" },
                )
              }
              options={[
                {
                  value: "body",
                  label: t("nextBody"),
                  description: t("nextBodyHelp"),
                },
                {
                  value: "link_header",
                  label: t("nextHeader"),
                  description: t("nextHeaderHelp"),
                },
              ]}
            />
            {pagination.source === "body" ? (
              <PickedValue
                id={FIELD_IDS.nextPath}
                label={t("nextPath")}
                path={pagination.path}
                body={body}
                treeKey={treeKey}
                onPick={(path) => setPagination({ ...pagination, path })}
              />
            ) : null}
          </>
        ) : null}

        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <Actions>
            <Button
              variant="secondary"
              loading={pending}
              disabled={pending}
              onClick={onTest}
            >
              {t("test")}
            </Button>
          </Actions>
          {/* Mounted before its words change, so they are read out. */}
          <p role="status" className="m-0 text-sm leading-5 text-ink">
            {fetched ? t("fetched", fetched) : ""}
          </p>
        </div>
      </section>

      <section className="flex min-w-0 flex-col gap-4" data-slot="window">
        <Heading level={3}>{t("window.title")}</Heading>
        <WindowChoice
          value={window.type}
          onChange={(type) =>
            setWindow(
              type === "none"
                ? { type }
                : window.type === "none"
                  ? {
                      type,
                      stepDays: DEFAULT_WINDOW_STEP_DAYS,
                      lookbackDays: 0,
                      backfillDays: DEFAULT_BACKFILL_DAYS,
                      paramFormat: type === "date" ? "date" : "timestamp",
                      endInclusive: false,
                    }
                  : { ...window, type },
            )
          }
        />
        {window.type !== "none" ? (
          <Pair>
            <NumberField
              id={FIELD_IDS.stepDays}
              label={t("window.stepDays")}
              value={window.stepDays}
              min={1}
              onChange={(stepDays) =>
                setWindow({ ...window, stepDays: stepDays ?? 0 })
              }
            />
            <NumberField
              id={FIELD_IDS.lookbackDays}
              label={t("window.lookbackDays")}
              value={window.lookbackDays}
              onChange={(lookbackDays) =>
                setWindow({ ...window, lookbackDays: lookbackDays ?? 0 })
              }
            />
            <Field label={t("window.format")} className="phone:col-span-2">
              <Select
                id={FIELD_IDS.windowFormat}
                value={window.paramFormat}
                onValueChange={(format) =>
                  setWindow({
                    ...window,
                    paramFormat: format as (typeof WINDOW_FORMATS)[number],
                  })
                }
                options={WINDOW_FORMATS.map((format) => ({
                  value: format,
                  label: t(`window.formats.${format}`),
                }))}
              />
            </Field>
          </Pair>
        ) : null}
      </section>
    </div>
  );
}

/** The time window's kind, each with when to use it, and its issue. */
function WindowChoice({
  value,
  onChange,
}: {
  value: CustomApiWindow["type"];
  onChange: (type: CustomApiWindow["type"]) => void;
}) {
  const t = useT("customApi.paging");
  const issue = useFieldIssue(FIELD_IDS.window);
  return (
    <RadioGroup
      id={FIELD_IDS.window}
      label={t("window.kind")}
      {...issueProps(issue)}
      value={value}
      onValueChange={(type) => onChange(type as CustomApiWindow["type"])}
      options={(["none", "date", "timestamp"] as const).map((type) => ({
        value: type,
        label: t(`window.${type}`),
        description: t(`window.help.${type}`),
      }))}
    />
  );
}

/** What a POST cursor sends on the first page, with its issue. */
function FirstPage({
  value,
  omitDisabled,
  onChange,
}: {
  value: "null" | "omit";
  omitDisabled: boolean;
  onChange: (value: "null" | "omit") => void;
}) {
  const t = useT("customApi.paging");
  const issue = useFieldIssue(FIELD_IDS.firstPage);
  return (
    <RadioGroup
      id={FIELD_IDS.firstPage}
      label={t("firstPage.title")}
      description={t("firstPage.help")}
      {...issueProps(issue)}
      value={value}
      onValueChange={(next) => onChange(next as "null" | "omit")}
      options={(["null", "omit"] as const).map((option) => ({
        value: option,
        label: t(`firstPage.${option}`),
        disabled: option === "omit" && omitDisabled,
      }))}
    />
  );
}

/** A POST page value's place in the body, chosen from its values. */
function BodyPathField({
  id,
  value,
  options,
  graphql,
  onChange,
}: {
  id: string;
  value: string;
  options: readonly string[];
  graphql: boolean;
  onChange: (path: string) => void;
}) {
  const t = useT("customApi.paging");
  const issue = useFieldIssue(id);
  return (
    <Field
      label={t("placement.bodyPath")}
      description={t(
        graphql ? "placement.bodyHelpGraphql" : "placement.bodyHelp",
      )}
      {...issueProps(issue)}
    >
      <Select
        id={id}
        value={value || null}
        placeholder={t("placement.choose")}
        onValueChange={onChange}
        options={options.map((path) => ({ value: path, label: path }))}
      />
    </Field>
  );
}
