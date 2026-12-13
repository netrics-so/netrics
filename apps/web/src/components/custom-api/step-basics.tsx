"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { Select } from "@netrics/ui/components/select";

import {
  environmentIdFromName,
  hostOf,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { FIELD_IDS } from "@/lib/custom-api-field-issues";
import { useT } from "@/lib/i18n/client";
import { projectChoices } from "@/lib/project-scope";

import { issueProps, useFieldIssue } from "./field-issues";
import type { StepProps } from "./step-props";

/** At most this many environments (the definition's limit). */
const MAX_ENVIRONMENTS = 10;
/** The Select's value for "No project" (a Select value is never empty). */
const NO_PROJECT = "none";

type Environment = BuilderState["environments"][number];

/** "Staging", else "Staging 2", "Staging 3": a name no environment has. */
export function newEnvironmentName(
  base: string,
  environments: readonly Pick<Environment, "name">[],
): string {
  const taken = new Set(environments.map((e) => e.name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1)
    if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

/**
 * Step 1: name, environments (named base URLs; the first is the default,
 * one is the one tests use) and project. Built on @netrics/ui (plan Task
 * 22): every field a Field with its issue at it.
 */
export function StepBasics({
  state,
  update,
  projects,
  savedEnvironmentIds = new Set(),
}: StepProps & {
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  /** Environments of the saved definition: their ids stay (connections pin them). */
  savedEnvironmentIds?: ReadonlySet<string>;
}) {
  const t = useT("customApi.basics");
  const projectsT = useT("dashboardsPage.projects");
  const name = useFieldIssue(FIELD_IDS.name);
  const secretsStored = state.secretsSet.length > 0;
  const several = state.environments.length > 1;
  const testing = state.environments.find(
    (environment) => environment.id === state.environmentId,
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Field label={t("name")} {...issueProps(name)}>
        <Input
          id={FIELD_IDS.name}
          value={state.name}
          maxLength={100}
          onBlur={name.onBlur}
          onChange={(event) =>
            update((current) => ({ ...current, name: event.target.value }))
          }
        />
      </Field>

      {several ? (
        <FieldGroup label={t("environments")} description={t("baseUrlHelp")}>
          <ol className="m-0 flex min-w-0 list-none flex-col gap-4 p-0">
            {state.environments.map((environment, index) => (
              <EnvironmentRow
                key={index}
                index={index}
                environment={environment}
                state={state}
                update={update}
                savedEnvironmentIds={savedEnvironmentIds}
              />
            ))}
          </ol>
        </FieldGroup>
      ) : (
        <BaseUrlField index={0} state={state} update={update} />
      )}

      {state.environments.length < MAX_ENVIRONMENTS ? (
        <Actions>
          <Button
            variant="secondary"
            icon="plus"
            onClick={() =>
              update((current) => {
                const taken = new Set(current.environments.map((e) => e.id));
                const name = newEnvironmentName(
                  t("stagingName"),
                  current.environments,
                );
                return {
                  ...current,
                  environments: [
                    ...current.environments,
                    {
                      id: environmentIdFromName(name, taken),
                      name,
                      baseUrl: "",
                    },
                  ],
                };
              })
            }
          >
            {t("addEnvironment")}
          </Button>
        </Actions>
      ) : null}

      {several ? (
        <RadioGroup
          label={t("testEnvironment")}
          description={t("testEnvironmentHelp")}
          value={state.environmentId}
          onValueChange={(environmentId) =>
            update((current) => ({ ...current, environmentId }))
          }
          options={state.environments.map((environment, index) => ({
            value: environment.id,
            label: environment.name.trim() || t("unnamed", { n: index + 1 }),
          }))}
        />
      ) : null}
      {several && secretsStored && testing ? (
        <Banner tone="warning" title={t("environmentWarning")} />
      ) : null}

      <Field label={projectsT("project")}>
        <Select
          id="custom-api-project"
          value={state.projectId ?? NO_PROJECT}
          onValueChange={(value) =>
            update((current) => ({
              ...current,
              projectId: value === NO_PROJECT ? null : value,
            }))
          }
          options={[
            { value: NO_PROJECT, label: projectsT("noProject") },
            ...projectChoices(projects, state.projectId).map((project) => ({
              value: project.id,
              label:
                project.archivedAt === null
                  ? project.name
                  : `${project.name} (${projectsT("archived")})`,
            })),
          ]}
        />
      </Field>
    </div>
  );
}

/** One environment's base URL, with the warning a stored login needs. */
function BaseUrlField({
  index,
  state,
  update,
  label,
}: StepProps & { index: number; label?: string }) {
  const t = useT("customApi.basics");
  const issue = useFieldIssue(FIELD_IDS.baseUrl(index));
  const environment = state.environments[index]!;
  const warn =
    state.secretsSet.length > 0 &&
    state.environmentId === environment.id &&
    hostOf(environment.baseUrl) !== null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field
        label={label ?? t("baseUrl")}
        // With several environments the group says it once.
        {...(label ? {} : { description: t("baseUrlHelp") })}
        {...issueProps(issue)}
      >
        <Input
          id={FIELD_IDS.baseUrl(index)}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={environment.baseUrl}
          onBlur={issue.onBlur}
          onChange={(event) => {
            const baseUrl = event.target.value;
            update((current) => ({
              ...current,
              environments: current.environments.map((e, i) =>
                i === index ? { ...e, baseUrl } : e,
              ),
            }));
          }}
        />
      </Field>
      {warn ? <Banner tone="warning" title={t("hostWarning")} /> : null}
    </div>
  );
}

/** One of several environments: its name, base URL and remove action. */
function EnvironmentRow({
  index,
  environment,
  state,
  update,
  savedEnvironmentIds,
}: StepProps & {
  index: number;
  environment: Environment;
  savedEnvironmentIds: ReadonlySet<string>;
}) {
  const t = useT("customApi.basics");
  const nameIssue = useFieldIssue(FIELD_IDS.environmentName(index));
  const title = environment.name.trim() || t("unnamed", { n: index + 1 });
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-card border border-line-soft p-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-w-0 text-sm font-semibold break-words text-ink">
          {title}
          {index === 0 ? (
            <span className="font-normal text-ink-muted">
              {" "}
              · {t("default")}
            </span>
          ) : null}
        </p>
        {/* In Actions: 44 px high on phones, like every button here. */}
        <Actions>
          <Button
            variant="ghost"
            size="small"
            icon="trash"
            aria-label={t("removeEnvironmentNamed", { name: title })}
            onClick={() =>
              update((current) => {
                const environments = current.environments.filter(
                  (_, i) => i !== index,
                );
                return {
                  ...current,
                  environments,
                  environmentId:
                    current.environmentId === environment.id
                      ? environments[0]!.id
                      : current.environmentId,
                };
              })
            }
          >
            {t("removeEnvironment")}
          </Button>
        </Actions>
      </div>
      <div className="grid min-w-0 gap-3 phone:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Field label={t("environmentName")} {...issueProps(nameIssue)}>
          <Input
            id={FIELD_IDS.environmentName(index)}
            value={environment.name}
            maxLength={100}
            onBlur={nameIssue.onBlur}
            onChange={(event) => {
              const name = event.target.value;
              const taken = new Set(
                state.environments
                  .filter((_, i) => i !== index)
                  .map((e) => e.id),
              );
              // A new environment takes its id from its name; ids of saved
              // environments stay (connections pin them).
              const keepId = savedEnvironmentIds.has(environment.id);
              update((current) => {
                const id = keepId
                  ? environment.id
                  : environmentIdFromName(name, taken);
                return {
                  ...current,
                  environmentId:
                    current.environmentId === environment.id
                      ? id
                      : current.environmentId,
                  environments: current.environments.map((e, i) =>
                    i === index ? { ...e, name, id } : e,
                  ),
                };
              });
            }}
          />
        </Field>
        <BaseUrlField
          index={index}
          state={state}
          update={update}
          label={t("baseUrl")}
        />
      </div>
    </li>
  );
}
