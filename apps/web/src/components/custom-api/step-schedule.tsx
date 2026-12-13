"use client";

import type { MouseEvent, ReactNode } from "react";

import {
  CUSTOM_API_LIMITS,
  type CustomApiDefinition,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { RadioGroup } from "@netrics/ui/components/radio-group";

import { ShallowLink } from "@/components/data-area/shallow-link";
import {
  BUILDER_STEPS,
  confirmReadOnly,
  definitionHosts,
  definitionIssues,
  readOnlyRequests,
  type BuilderState,
  type BuilderStep,
  type StreamMode,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useLocale, useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import { ReadOnlySave } from "./read-only-confirm";
import type { StepProps } from "./step-props";

const MODES: readonly StreamMode[] = [
  "upsert",
  "append",
  "replace_window",
  "snapshot",
];

/** The steps the review sums up (each with its way back). */
const REVIEWED = BUILDER_STEPS.filter((step) => step !== "review");

/**
 * A link to another step of the builder: the Stepper's own way there
 * (the step's URL, followed in place by `onGoTo`, which updates the draft
 * first). A modified click opens the URL as it is.
 */
function StepLink({
  step,
  href,
  onGoTo,
  label,
  children,
}: {
  step: BuilderStep;
  href: string | undefined;
  onGoTo: (step: BuilderStep) => void;
  label: string;
  children: ReactNode;
}) {
  const follow = (event: MouseEvent<HTMLElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onGoTo(step);
  };
  // In Actions: 44 px high on phones, like every small button.
  return href ? (
    <Actions>
      <Button variant="ghost" size="small" icon="pencil" asChild>
        <ShallowLink href={href} aria-label={label} onClick={follow}>
          {children}
        </ShallowLink>
      </Button>
    </Actions>
  ) : (
    <Actions>
      <Button
        variant="ghost"
        size="small"
        icon="pencil"
        aria-label={label}
        onClick={() => onGoTo(step)}
      >
        {children}
      </Button>
    </Actions>
  );
}

/** What each earlier step holds, as facts (the review's sections). */
function useStepFacts(state: BuilderState) {
  const t = useT("customApi");
  const locale = useLocale();
  const list = (items: readonly string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const none = t("review.facts.none");
  const stream = state.stream;
  const nameOf = (id: string | null | undefined) =>
    stream.fields.find((f) => f.id === id)?.name ?? none;
  const facts: Record<Exclude<BuilderStep, "review">, KeyValueItem[]> = {
    basics: [
      { id: "name", term: t("review.facts.name"), value: state.name || none },
      ...state.environments.map((environment, index) => ({
        id: `environment-${environment.id}-${index}`,
        term:
          state.environments.length > 1
            ? `${t("viewer.environments")}: ${environment.name}`
            : t("viewer.environments"),
        value: environment.baseUrl || none,
      })),
    ],
    login: [
      {
        id: "auth",
        term: t("viewer.auth"),
        value: t(`login.methods.${state.auth.type}`),
      },
    ],
    request: [
      {
        id: "request",
        term: t("review.facts.request"),
        value: `${stream.method} ${stream.path || "/"}`,
      },
      {
        id: "query",
        term: t("request.query"),
        value: stream.query.length
          ? list(stream.query.map((row) => row.key || "–"))
          : none,
      },
      {
        id: "headers",
        term: t("request.headers"),
        value: stream.headers.length
          ? list(stream.headers.map((row) => row.key || "–"))
          : none,
      },
    ],
    response: [
      {
        id: "records",
        term: t("review.facts.records"),
        value:
          stream.records === null
            ? none
            : stream.records === ""
              ? t("response.wholeResponse")
              : stream.records,
      },
      {
        id: "fields",
        term: t("review.facts.fields"),
        value: stream.fields.length
          ? t("review.facts.fieldCount", { count: stream.fields.length })
          : none,
      },
      {
        id: "key",
        term: t("response.key"),
        value: stream.keyFields.length
          ? list(stream.keyFields.map((id) => nameOf(id)))
          : none,
      },
      {
        id: "time",
        term: t("response.timeField"),
        value: stream.reportingField ? nameOf(stream.reportingField) : none,
      },
    ],
    paging: [
      {
        id: "paging",
        term: t("paging.style"),
        value: t(`paging.styles.${stream.pagination.type}`),
      },
      {
        id: "window",
        term: t("paging.window.title"),
        value: t(`paging.window.${stream.window.type}`),
      },
    ],
  };
  return facts;
}

/** The refresh interval in minutes, with its limits and issue. */
function RefreshField({
  value,
  onChange,
}: {
  value: number;
  onChange: (minutes: number) => void;
}) {
  const t = useT("customApi.review");
  const issue = useFieldIssue(FIELD_IDS.refresh);
  return (
    <Field
      label={t("refresh")}
      description={t("refreshLimits", {
        min: CUSTOM_API_LIMITS.refreshMinutesMin,
        max: CUSTOM_API_LIMITS.refreshMinutesMax,
        help: t("refreshHelp"),
      })}
      {...issueProps(issue)}
    >
      <Input
        id={FIELD_IDS.refresh}
        type="number"
        inputMode="numeric"
        min={CUSTOM_API_LIMITS.refreshMinutesMin}
        max={CUSTOM_API_LIMITS.refreshMinutesMax}
        value={Number.isNaN(value) ? "" : value}
        onBlur={issue.onBlur}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  );
}

/**
 * Step 6 (plan Task 23): how often it refreshes and how much history it
 * loads, how new data is stored, then the review: each earlier step's
 * facts with a link back to it (the Stepper's way there), the hosts it
 * will reach, the read-only confirmation of POST requests, and what
 * must be fixed first. The footer's Save saves.
 */
export function StepSchedule({
  state,
  update,
  onGoTo,
  stepHref,
  original,
}: StepProps & {
  onGoTo: (step: BuilderStep) => void;
  /** A step's URL, for the review's links back (as the Stepper's). */
  stepHref?: (step: BuilderStep) => string;
  /** The saved document an edit saves against (as saveAndConnect does). */
  original?: CustomApiDefinition;
}) {
  const t = useT("customApi.review");
  const all = useT("customApi");
  const locale = useLocale();
  const window = state.stream.window;
  const issues = definitionIssues(state, original);
  const hosts = definitionHosts(state);
  const facts = useStepFacts(state);
  const list = (items: readonly string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const steps = [...new Set(issues.map((issue) => issue.step))];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="flex min-w-0 flex-col gap-4" data-slot="schedule">
        <Heading level={3}>{t("schedule")}</Heading>
        <div className="grid min-w-0 items-start gap-4 phone:grid-cols-2">
          <RefreshField
            value={state.defaults.refreshMinutes}
            onChange={(refreshMinutes) =>
              update((current) => ({
                ...current,
                defaults: { ...current.defaults, refreshMinutes },
              }))
            }
          />
          {window.type !== "none" ? (
            <Field
              label={t("backfill")}
              description={t("backfillLimits", {
                max: CUSTOM_API_LIMITS.backfillDaysMax,
              })}
            >
              <Input
                id={FIELD_IDS.backfill}
                type="number"
                inputMode="numeric"
                min={1}
                max={CUSTOM_API_LIMITS.backfillDaysMax}
                value={
                  Number.isNaN(window.backfillDays) ? "" : window.backfillDays
                }
                onChange={(event) =>
                  update((current) =>
                    current.stream.window.type === "none"
                      ? current
                      : {
                          ...current,
                          stream: {
                            ...current.stream,
                            window: {
                              ...current.stream.window,
                              backfillDays: Number(event.target.value),
                            },
                          },
                        },
                  )
                }
              />
            </Field>
          ) : null}
        </div>
        <RadioGroup
          label={t("mode")}
          value={state.stream.mode}
          onValueChange={(mode) =>
            update((current) => ({
              ...current,
              stream: { ...current.stream, mode: mode as StreamMode },
            }))
          }
          options={MODES.map((mode) => ({
            value: mode,
            label: t(`modes.${mode}`),
            description: t(`modeHelp.${mode}`),
          }))}
        />
      </section>

      <section className="flex min-w-0 flex-col gap-4" data-slot="review">
        <Heading level={3}>{t("summary")}</Heading>
        {REVIEWED.map((step) => (
          <Card
            key={step}
            as="div"
            title={all(`steps.${step}`)}
            headingLevel={4}
            data-testid={`custom-api-review-${step}`}
            actions={
              <StepLink
                step={step}
                href={stepHref?.(step)}
                onGoTo={onGoTo}
                label={t("editStep", { step: all(`steps.${step}`) })}
              >
                {t("edit")}
              </StepLink>
            }
          >
            <KeyValueList
              aria-label={all(`steps.${step}`)}
              items={facts[step as Exclude<BuilderStep, "review">]}
            />
          </Card>
        ))}
        <div className="flex min-w-0 flex-col gap-1 text-sm leading-5 break-words text-ink">
          <p className="m-0">
            {t("streamSummary", {
              name: state.stream.name,
              count: state.stream.fields.length,
              key:
                state.stream.fields
                  .filter((f) => state.stream.keyFields.includes(f.id))
                  .map((f) => f.name)
                  .join(", ") || "–",
            })}
          </p>
          {hosts.length ? (
            <p className="m-0">{t("hosts", { hosts: list(hosts) })}</p>
          ) : null}
          {state.images?.hosts.length ? (
            <p className="m-0">
              {t("imageHosts", { hosts: list(state.images.hosts) })}
            </p>
          ) : null}
        </div>
      </section>

      <ReadOnlySave
        requests={readOnlyRequests(state, original)}
        baseUrls={state.environments.map((e) => e.baseUrl.trim())}
        onConfirm={(streamKey, confirmed) =>
          update((current) =>
            confirmReadOnly(current, streamKey, confirmed, original),
          )
        }
      />
      {issues.length ? (
        <Banner tone="error" role="alert" title={t("fixFirst")}>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {steps.map((step) => (
              <li key={step} className="flex min-w-0 flex-col gap-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{all(`steps.${step}`)}</span>
                  <StepLink
                    step={step}
                    href={stepHref?.(step)}
                    onGoTo={onGoTo}
                    label={t("editStep", { step: all(`steps.${step}`) })}
                  >
                    {t("edit")}
                  </StepLink>
                </div>
                <ul className="m-0 list-disc ps-5">
                  {[
                    ...new Set(
                      issues
                        .filter((issue) => issue.step === step)
                        .map((issue) => all(`issues.codes.${issue.code}`)),
                    ),
                  ].map((text) => (
                    <li key={text} className="break-words">
                      {text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Banner>
      ) : null}
    </div>
  );
}
