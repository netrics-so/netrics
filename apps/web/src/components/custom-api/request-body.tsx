"use client";

import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Textarea } from "@netrics/ui/components/textarea";

import {
  graphqlCheck,
  setBodyKind,
  withBody,
  type BodyKind,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import type { Track } from "./key-value-rows";
import type { StepProps } from "./step-props";

const KINDS: readonly BodyKind[] = ["json", "graphql"];

/** A quiet help block under a code field, which describes the field. */
function FieldHelp({ id, lines }: { id: string; lines: string[] }) {
  return (
    <div
      id={id}
      className="flex min-w-0 flex-col gap-1 text-[13px] leading-5 break-words text-ink-muted"
    >
      {lines.map((line) => (
        <p key={line} className="m-0">
          {line}
        </p>
      ))}
    </div>
  );
}

/**
 * A POST request's body (ADR 0030): a JSON body with placeholder hints,
 * or a GraphQL query and its variables with the read-only check shown as
 * it is typed. The checks are the SDK's (the server runs the same ones
 * before a test is sent); what is wrong shows at the field, the typed
 * text stays as typed. The editors are code Textareas: a long line
 * scrolls inside them, never widening the step (plan Task 22). The
 * method itself is chosen beside the path (StepRequest).
 */
export function RequestBody({
  state,
  update,
  onTrack,
}: StepProps & {
  /** Where "Insert value" puts a placeholder. */
  onTrack: (kind: "json" | "variables") => Track;
}) {
  const t = useT("customApi.request");
  const { method, body } = state.stream;
  const graphql = graphqlCheck(state);
  const json = useFieldIssue(FIELD_IDS.bodyJson);
  const query = useFieldIssue(FIELD_IDS.graphqlQuery);
  const variables = useFieldIssue(FIELD_IDS.graphqlVariables);
  if (method !== "POST") return null;
  const tracking = (kind: "json" | "variables") => ({
    onFocus: onTrack(kind),
    onSelect: onTrack(kind),
    onKeyUp: onTrack(kind),
  });

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <SegmentedControl
        label={t("bodyKind")}
        value={body.kind}
        onValueChange={(kind) =>
          update((current) => setBodyKind(current, kind as BodyKind))
        }
        options={KINDS.map((kind) => ({
          value: kind,
          label: t(`bodyKinds.${kind}`),
        }))}
      />
      {body.kind === "json" ? (
        <div className="flex min-w-0 flex-col gap-2">
          <Field label={t("bodyJson")} {...issueProps(json)}>
            <Textarea
              id={FIELD_IDS.bodyJson}
              code
              rows={8}
              value={body.json}
              aria-describedby="custom-api-body-json-help"
              {...tracking("json")}
              onBlur={json.onBlur}
              onChange={(event) =>
                update((current) =>
                  withBody(current, { json: event.target.value }),
                )
              }
            />
          </Field>
          <FieldHelp
            id="custom-api-body-json-help"
            lines={[t("bodyHelp"), t("bodyNoPage"), t("jsonReadOnly")]}
          />
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-2">
            <Field label={t("graphqlQuery")} {...issueProps(query)}>
              <Textarea
                id={FIELD_IDS.graphqlQuery}
                code
                rows={8}
                value={body.query}
                aria-invalid={graphql?.ok === false || undefined}
                aria-describedby="custom-api-graphql-query-help custom-api-graphql-check"
                onBlur={query.onBlur}
                onChange={(event) =>
                  update((current) =>
                    withBody(current, { query: event.target.value }),
                  )
                }
              />
            </Field>
            <p
              id="custom-api-graphql-check"
              role="status"
              data-testid="custom-api-graphql-check"
              className={
                graphql?.ok === false
                  ? "m-0 flex min-w-0 items-start gap-1.5 text-[13px] leading-5 break-words text-bad"
                  : "m-0 flex min-w-0 items-start gap-1.5 text-[13px] leading-5 break-words text-ink-muted"
              }
            >
              {graphql === null ? null : (
                <>
                  <Icon
                    name={graphql.ok ? "check" : "error"}
                    size={16}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="min-w-0">
                    {graphql.ok
                      ? t("graphqlCheck.ok")
                      : t(`graphqlCheck.${graphql.problem}`)}
                  </span>
                </>
              )}
            </p>
            <FieldHelp
              id="custom-api-graphql-query-help"
              lines={[t("graphqlQueryHelp")]}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Field label={t("graphqlVariables")} {...issueProps(variables)}>
              <Textarea
                id={FIELD_IDS.graphqlVariables}
                code
                rows={5}
                value={body.variables}
                aria-describedby="custom-api-graphql-variables-help"
                {...tracking("variables")}
                onBlur={variables.onBlur}
                onChange={(event) =>
                  update((current) =>
                    withBody(current, { variables: event.target.value }),
                  )
                }
              />
            </Field>
            <FieldHelp
              id="custom-api-graphql-variables-help"
              lines={[t("graphqlVariablesHelp"), t("bodyNoPage")]}
            />
          </div>
        </>
      )}
    </div>
  );
}
