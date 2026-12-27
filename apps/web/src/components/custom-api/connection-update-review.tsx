"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import { SecretInput } from "@netrics/ui/components/secret-input";

import type {
  CustomApiChange,
  CustomApiEnvironment,
  CustomApiUpdatePlan,
  CustomApiVariable,
} from "@netrics/contracts";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { apiErrorMessage } from "@/lib/api";
import { PLAIN_CREDENTIALS } from "@/lib/custom-api-builder";
import {
  applyConnectionUpdate,
  CustomApiUpdateError,
  getConnectionUpdate,
} from "@/lib/custom-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useSourcesChanged } from "@/lib/sources-changed";

import { isOAuthMethod, loginEntries } from "./connection-login";

export interface UpdateClient {
  getConnectionUpdate: typeof getConnectionUpdate;
  applyConnectionUpdate: typeof applyConnectionUpdate;
}

const defaultUpdateClient: UpdateClient = {
  getConnectionUpdate,
  applyConnectionUpdate,
};

export interface UpdateInputs {
  environmentId: string;
  variables: Record<string, string>;
  secrets: Record<string, string>;
}

/**
 * Whether every blocker of the plan has its answer in the inputs, and a
 * new login (`loginNames`) is either left out or entered completely.
 */
export function updateReady(
  plan: CustomApiUpdatePlan,
  inputs: UpdateInputs,
  loginNames: readonly string[] = [],
): boolean {
  const typed = loginNames.filter((name) => inputs.secrets[name]);
  if (typed.length > 0 && typed.length < loginNames.length) return false;
  return plan.blockers.every((blocker) =>
    blocker.code === "environment_removed"
      ? inputs.environmentId !== blocker.environment
      : blocker.secret
        ? Boolean(inputs.secrets[blocker.variable])
        : Boolean(inputs.variables[blocker.variable]?.trim()),
  );
}

/**
 * Applies the reviewed plan. A stale basis (the connection or the
 * definition changed meanwhile) answers the fresh plan to review again.
 */
export async function applyUpdateFlow(
  client: Pick<UpdateClient, "applyConnectionUpdate">,
  input: {
    workspaceId: string;
    connectionId: string;
    plan: CustomApiUpdatePlan;
    inputs: UpdateInputs;
  },
): Promise<
  | { kind: "applied"; version: number }
  | { kind: "stale"; plan: CustomApiUpdatePlan | null }
> {
  const { plan, inputs } = input;
  const entered = (values: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(values).filter(([, value]) => value.trim() !== ""),
    );
  try {
    const { connection } = await client.applyConnectionUpdate(
      input.workspaceId,
      input.connectionId,
      {
        basis: plan.basis,
        toVersionId: plan.toVersion.id,
        ...(inputs.environmentId !== plan.environmentId ||
        plan.blockers.some((b) => b.code === "environment_removed")
          ? { environmentId: inputs.environmentId }
          : {}),
        ...(Object.keys(entered(inputs.variables)).length
          ? { variables: entered(inputs.variables) }
          : {}),
        ...(Object.keys(entered(inputs.secrets)).length
          ? { secrets: entered(inputs.secrets) }
          : {}),
      },
    );
    return {
      kind: "applied",
      version: connection.customApi?.version ?? plan.toVersion.version,
    };
  } catch (cause) {
    if (
      cause instanceof CustomApiUpdateError &&
      cause.code === "custom_api_update_stale"
    )
      return { kind: "stale", plan: cause.plan };
    throw cause;
  }
}

/** The sentence for one change, with stream and field names. */
export function useChangeText() {
  const t = useT("customApi.update");
  return (change: CustomApiChange, streamName: (key: string) => string) => {
    switch (change.kind) {
      case "field_changed":
        return t("changes.field_changed", {
          field: change.field,
          stream: streamName(change.stream),
          aspects: change.changes.map((a) => t(`aspects.${a}`)).join(", "),
        });
      case "field_added":
      case "field_removed":
        return t(`changes.${change.kind}`, {
          field: change.field,
          stream: streamName(change.stream),
        });
      case "stream_added":
      case "stream_removed":
      case "request_changed":
      case "pagination_changed":
      case "window_changed":
      case "mode_changed":
        return t(`changes.${change.kind}`, {
          stream: streamName(change.stream),
        });
      case "environment_added":
      case "environment_removed":
      case "environment_url_changed":
        return t(`changes.${change.kind}`, {
          environment: change.environment,
        });
      case "variable_added":
      case "variable_removed":
        return t(`changes.${change.kind}`, { variable: change.variable });
      case "auth_changed":
      case "schedule_changed":
      case "images_changed":
        return t(`changes.${change.kind}`);
    }
  };
}

/**
 * The review of a custom API connection's definition update (#808; plan
 * Task 18), in a column of at most 720 px of the full-width page: what
 * changes, grouped by data set (a fact per group); whether the login
 * carries over, with the new login's fields when it does not; what must
 * be decided (another environment, new values) before the one primary
 * action, "Update connection", works. Secrets are typed in the masked,
 * write-only secret field. A stale plan is reloaded with a note; typed
 * answers ask before the page is left.
 */
export function ConnectionUpdateReview({
  workspaceId,
  connectionId,
  initialPlan,
  streamNames,
  environments,
  variables,
  client = defaultUpdateClient,
}: {
  workspaceId: string;
  connectionId: string;
  initialPlan: CustomApiUpdatePlan;
  /** Stream key → display name, of both versions. */
  streamNames: Record<string, string>;
  /** The new version's environments and variables. */
  environments: readonly CustomApiEnvironment[];
  variables: readonly CustomApiVariable[];
  client?: UpdateClient;
}) {
  const t = useT("customApi.update");
  const login = useT("customApi.login");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const sourcesChanged = useSourcesChanged();
  const changeText = useChangeText();
  const [plan, setPlan] = useState(initialPlan);
  const [inputs, setInputs] = useState<UpdateInputs>({
    environmentId: initialPlan.environmentId,
    variables: {},
    secrets: {},
  });
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const name = (key: string) => streamNames[key] ?? key;
  const label = (id: string) =>
    variables.find((variable) => variable.id === id)?.label ?? id;

  const grouped = new Map<string, CustomApiChange[]>();
  for (const change of plan.changes) {
    const group = "stream" in change ? change.stream : "";
    grouped.set(group, [...(grouped.get(group) ?? []), change]);
  }
  const changeFacts: KeyValueItem[] = [...grouped].map(([group, changes]) => ({
    id: group || "general",
    term: group ? name(group) : t("general"),
    value: (
      <ul className="m-0 flex list-disc flex-col gap-1 ps-5">
        {changes.map((change, index) => (
          <li key={index}>{changeText(change, name)}</li>
        ))}
      </ul>
    ),
  }));
  const oauth = isOAuthMethod(plan.login.method);
  const loginInputs =
    !plan.login.carriesOver && !oauth && plan.login.method !== "none"
      ? loginEntries(plan.login.method, variables, (n) => login(n as "apiKey"))
      : [];
  const ready = updateReady(
    plan,
    inputs,
    loginInputs.map((entry) => entry.name),
  );
  const typed =
    inputs.environmentId !== initialPlan.environmentId ||
    Object.values(inputs.variables).some((value) => value !== "") ||
    Object.values(inputs.secrets).some((value) => value !== "");
  const leaveDialog = useLeaveGuard(
    typed && done === null,
    common("leaveUnsaved"),
    { history: true },
  );

  // Only the plan of the environment chosen last is shown.
  const planRequest = useRef(0);
  async function changeEnvironment(environmentId: string) {
    const request = ++planRequest.current;
    setInputs((current) => ({ ...current, environmentId }));
    setError(null);
    try {
      const next = await client.getConnectionUpdate(
        workspaceId,
        connectionId,
        environmentId,
      );
      if (next && request === planRequest.current) setPlan(next);
    } catch (cause) {
      if (request === planRequest.current)
        setError(apiErrorMessage(cause, locale));
    }
  }

  const back = `/workspaces/${workspaceId}/connections/${connectionId}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !ready) return;
    busy.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await applyUpdateFlow(client, {
        workspaceId,
        connectionId,
        plan,
        inputs,
      });
      if (result.kind === "stale") {
        setNotice(t("stale"));
        const fresh =
          result.plan ??
          (await client.getConnectionUpdate(workspaceId, connectionId));
        if (fresh) setPlan(fresh);
        else refreshRoute();
      } else {
        // The review page has nothing left to show once the update ran
        // (#834): the connection's page confirms it.
        setDone(result.version);
        sourcesChanged({ href: `${back}?updated=${result.version}` });
      }
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const setVariable = (id: string, secret: boolean, value: string) =>
    setInputs((current) =>
      secret
        ? { ...current, secrets: { ...current.secrets, [id]: value } }
        : { ...current, variables: { ...current.variables, [id]: value } },
    );

  if (done !== null)
    return (
      // The Page sizes its direct children; the 720 px column sits inside.
      <div className="min-w-0">
        <div className="flex min-w-0 max-w-180 flex-col gap-4">
          <Banner
            tone="info"
            role="status"
            title={t("done", { version: done })}
          />
          <Actions>
            <Button variant="secondary" asChild>
              <Link href={back}>{t("back")}</Link>
            </Button>
          </Actions>
        </div>
      </div>
    );

  const removed = plan.blockers.filter(
    (blocker) => blocker.code === "environment_removed",
  );
  const chooseEnvironment = environments.length > 1 || removed.length > 0;
  const environmentOptions: SelectOption[] = [
    ...(environments.some(
      (environment) => environment.id === inputs.environmentId,
    )
      ? []
      : [
          {
            value: inputs.environmentId,
            label: inputs.environmentId,
            disabled: true,
          },
        ]),
    ...environments.map((environment) => ({
      value: environment.id,
      label: environment.name,
    })),
  ];
  const required = plan.blockers.flatMap((blocker) =>
    blocker.code === "variable_required" ? [blocker] : [],
  );
  const loginText = plan.login.carriesOver
    ? t("login.kept")
    : oauth
      ? plan.login.reason === "auth_changed"
        ? t("login.oauthMethod")
        : t("login.oauthHosts")
      : t(`login.${plan.login.reason ?? "hosts_changed"}`);

  return (
    // The Page sizes its direct children; the 720 px column sits inside.
    <div className="min-w-0">
      <form
        className="flex min-w-0 max-w-180 flex-col gap-6"
        aria-label={t("review")}
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {notice ? <Banner tone="info" role="status" title={notice} /> : null}

        <Card title={t("changesTitle")} headingLevel={2}>
          {changeFacts.length === 0 ? (
            <p className="m-0 text-sm text-ink-muted">{t("noChanges")}</p>
          ) : (
            <KeyValueList items={changeFacts} />
          )}
        </Card>

        <Card title={t("loginTitle")} headingLevel={2}>
          {plan.login.carriesOver ? (
            <p className="m-0 text-sm">{loginText}</p>
          ) : (
            <Banner tone="warning" title={loginText} />
          )}
          {loginInputs.length ? (
            <>
              <p className="m-0 text-[13px] leading-5 text-ink-muted">
                {t("login.enterNow")}
              </p>
              {loginInputs.map(({ name: key, label: text }) => (
                <Field key={key} label={text}>
                  {PLAIN_CREDENTIALS.has(key) ? (
                    <Input
                      id={`custom-api-update-secret-${key}`}
                      type="text"
                      // A third party's account name, not netrics'.
                      autoComplete="off"
                      data-1p-ignore="true"
                      data-lpignore="true"
                      data-bwignore="true"
                      data-form-type="other"
                      spellCheck={false}
                      disabled={pending}
                      value={inputs.secrets[key] ?? ""}
                      onChange={(event) =>
                        setVariable(key, true, event.target.value)
                      }
                    />
                  ) : (
                    <SecretInput
                      id={`custom-api-update-secret-${key}`}
                      revealLabel={common("showSecret", { label: text })}
                      disabled={pending}
                      value={inputs.secrets[key] ?? ""}
                      onChange={(event) =>
                        setVariable(key, true, event.target.value)
                      }
                    />
                  )}
                </Field>
              ))}
            </>
          ) : null}
        </Card>

        {required.length > 0 || chooseEnvironment ? (
          <Card
            title={
              required.length > 0 || removed.length > 0
                ? t("needs.title")
                : t("environment")
            }
            headingLevel={2}
          >
            {chooseEnvironment ? (
              <Field
                label={t("environment")}
                {...(removed.length > 0
                  ? {
                      description: removed
                        .map((blocker) =>
                          t("needs.environment_removed", {
                            environment: blocker.environment,
                          }),
                        )
                        .join(" "),
                    }
                  : {})}
              >
                <Select
                  id="custom-api-update-environment"
                  options={environmentOptions}
                  value={inputs.environmentId}
                  disabled={pending}
                  onValueChange={(next) => void changeEnvironment(next)}
                />
              </Field>
            ) : null}
            {required.map((blocker) => (
              <Field
                key={blocker.variable}
                label={label(blocker.variable)}
                description={t("needs.variable_required", {
                  variable: label(blocker.variable),
                })}
              >
                {blocker.secret ? (
                  <SecretInput
                    id={`custom-api-update-var-${blocker.variable}`}
                    revealLabel={common("showSecret", {
                      label: label(blocker.variable),
                    })}
                    disabled={pending}
                    value={inputs.secrets[blocker.variable] ?? ""}
                    onChange={(event) =>
                      setVariable(blocker.variable, true, event.target.value)
                    }
                  />
                ) : (
                  <Input
                    id={`custom-api-update-var-${blocker.variable}`}
                    type="text"
                    autoComplete="off"
                    disabled={pending}
                    value={inputs.variables[blocker.variable] ?? ""}
                    onChange={(event) =>
                      setVariable(blocker.variable, false, event.target.value)
                    }
                  />
                )}
              </Field>
            ))}
          </Card>
        ) : null}

        {error ? (
          <Banner tone="error" role="alert" title={t("failed")}>
            {error}
          </Banner>
        ) : null}
        <Actions>
          <Button variant="secondary" asChild>
            <Link href={back}>{t("back")}</Link>
          </Button>
          <Button
            type="submit"
            loading={pending}
            disabled={!ready}
            {...(!ready ? { disabledReason: t("fillNeeds") } : {})}
          >
            {t("apply")}
          </Button>
        </Actions>
        {leaveDialog}
      </form>
    </div>
  );
}
