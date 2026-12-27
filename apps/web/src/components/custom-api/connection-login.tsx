"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import type {
  ConnectionDetail,
  CustomApiAuth,
  CustomApiVariable,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { SecretInput } from "@netrics/ui/components/secret-input";

import { apiErrorMessage, updateConnection } from "@/lib/api";
import { startCustomOAuth } from "@/lib/custom-api";
import { PLAIN_CREDENTIALS } from "@/lib/custom-api-builder";
import { useLocale, useT } from "@/lib/i18n/client";
import { fieldOfMessage } from "@/lib/signed-key";
import { useKeepFocus } from "@/lib/keep-focus";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

import type { SecretEntry } from "./step-login";

/** The credential names of a login method (secret variables aside). */
export function credentialNames(method: CustomApiAuth["type"]): string[] {
  switch (method) {
    case "api_key":
      return ["apiKey"];
    case "bearer":
      return ["token"];
    case "basic":
      return ["username", "password"];
    case "oauth_client_credentials":
    case "oauth_authorization_code":
      return ["clientId", "clientSecret"];
    case "none":
      return [];
  }
}

export const isOAuthMethod = (method: CustomApiAuth["type"]) =>
  method === "oauth_client_credentials" ||
  method === "oauth_authorization_code";

/** The inputs a login needs: the method's credentials, then secret values. */
export function loginEntries(
  method: CustomApiAuth["type"],
  variables: readonly CustomApiVariable[],
  label: (name: string) => string,
): SecretEntry[] {
  return [
    ...credentialNames(method).map((name) => ({ name, label: label(name) })),
    ...(isOAuthMethod(method)
      ? []
      : variables
          .filter((variable) => variable.secret)
          .map((variable) => ({ name: variable.id, label: variable.label }))),
  ];
}

export interface ConnectionLoginClient {
  updateConnection: typeof updateConnection;
  startCustomOAuth: typeof startCustomOAuth;
}

/**
 * Saves a custom API connection's login (PATCH): credentials, and for the
 * methods without OAuth the secret values. A custom OAuth client goes the
 * same way (#805); says whether an authorization-code connection needs a
 * sign-in afterwards (a new client ID, or a login an update dropped).
 */
export async function saveConnectionLogin(
  client: ConnectionLoginClient,
  input: {
    workspaceId: string;
    connectionId: string;
    method: CustomApiAuth["type"];
    secretVariableIds: readonly string[];
    values: Record<string, string>;
  },
): Promise<{ needsSignIn: boolean; connection: ConnectionDetail }> {
  const pick = (names: readonly string[]) =>
    Object.fromEntries(
      names.flatMap((name) =>
        input.values[name] ? [[name, input.values[name]]] : [],
      ),
    ) as Record<string, string>;
  const oauth = isOAuthMethod(input.method);
  const { connection } = await client.updateConnection(
    input.workspaceId,
    input.connectionId,
    {
      credentials: pick(credentialNames(input.method)),
      ...(!oauth && input.secretVariableIds.length
        ? { secretVariables: pick(input.secretVariableIds) }
        : {}),
    },
  );
  return {
    // A new client ID (or a login an update dropped) needs a sign-in.
    needsSignIn:
      input.method === "oauth_authorization_code" &&
      (connection.state.authState === "needs_reauthorization" ||
        connection.setupPending === true),
    connection,
  };
}

/**
 * The login of a custom API connection in the Sign-in part of its
 * Settings (#808, plan Task 16): a Card (`#custom-api-login`) with the
 * method and whether a login is stored, "Replace the login" (an update
 * that dropped it opens the form at once), and for custom OAuth the
 * client (ID and secret) with the sign-in it then needs. Secrets are
 * write-only: never shown, never filled in; the form starts empty, and a
 * browser's saved password is never put in (`autocomplete`). The form
 * saves on its own, keeps what was typed when refused, says why under
 * it, and asks before the page is left while something is typed. With
 * `disabledReason` (a role that may not change sources) it shows the
 * facts and the actions disabled with the reason.
 */
export function CustomApiConnectionLogin({
  workspaceId,
  connection,
  method,
  variables,
  client = { updateConnection, startCustomOAuth },
  disabledReason = null,
  headingLevel = 2,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  method: CustomApiAuth["type"];
  variables: readonly CustomApiVariable[];
  client?: ConnectionLoginClient;
  disabledReason?: string | null;
  headingLevel?: 2 | 3;
}) {
  const t = useT("customApi.connectionLogin");
  const login = useT("customApi.login");
  const d = useT("connections.detail");
  const common = useT("common");
  const locale = useLocale();
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const blocked = disabledReason !== null;
  const missing = connection.customApi?.loginMissing === true;
  const oauth = isOAuthMethod(method);
  const [signInShown, setSignInShown] = useState(false);
  const needsSignIn =
    signInShown ||
    (method === "oauth_authorization_code" &&
      (connection.state.authState === "needs_reauthorization" ||
        connection.setupPending) &&
      !missing);
  const [open, setOpen] = useState(missing && !blocked);
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  /** A refused save (at the field the server names) or a sign-in that did not start. */
  const [error, setError] = useState<{
    kind: "save" | "signIn";
    message: string;
    field: string | null;
  } | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [moveFocus, setMoveFocus] = useState<
    "form" | "opener" | `field:${string}` | null
  >(null);
  const typed = Object.values(values).some((value) => value !== "");
  const leaveDialog = useLeaveGuard(typed, common("leaveUnsaved"), {
    history: true,
  });
  const focus = useKeepFocus();
  const entries = loginEntries(method, variables, (name) =>
    login(name as "apiKey"),
  );
  const change = (name: string) => (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setValues((current) => ({ ...current, [name]: event.target.value }));
  };
  useEffect(() => {
    if (moveFocus === "form" && entries[0])
      document
        .getElementById(`custom-api-connection-secret-${entries[0].name}`)
        ?.focus();
    if (moveFocus === "opener") opener.current?.focus();
    if (moveFocus?.startsWith("field:"))
      document
        .getElementById(`custom-api-connection-secret-${moveFocus.slice(6)}`)
        ?.focus();
    setMoveFocus(null);
  }, [moveFocus, entries]);
  if (method === "none" && !variables.some((v) => v.secret)) return null;
  const complete = entries.every((entry) => values[entry.name]);

  async function signIn() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const started = await client.startCustomOAuth(workspaceId, connection.id);
      window.location.assign(started.authorizationUrl);
    } catch (cause) {
      setError({
        kind: "signIn",
        message: apiErrorMessage(cause, locale),
        field: null,
      });
      busy.current = false;
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !complete) return;
    busy.current = true;
    focus.remember();
    setPending(true);
    setError(null);
    try {
      const saved = await saveConnectionLogin(client, {
        workspaceId,
        connectionId: connection.id,
        method,
        secretVariableIds: variables.filter((v) => v.secret).map((v) => v.id),
        values,
      });
      setValues({});
      setSignInShown(saved.needsSignIn);
      setOpen(false);
      setMoveFocus("opener");
      notify({ kind: "success", title: t("saved") });
      sourcesChanged();
    } catch (cause) {
      // What was typed stays, to correct and send again; the reason
      // shows at the field the server names, which takes the focus.
      const message = apiErrorMessage(cause, locale);
      const field = fieldOfMessage(
        message,
        entries.map(({ name, label }) => ({ key: name, label })),
      );
      setError({ kind: "save", message, field });
      if (field) setMoveFocus(`field:${field}`);
      else focus.restore();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const facts = [
    { id: "method", term: t("method"), value: login(`methods.${method}`) },
    {
      id: "stored",
      term: d("credentials"),
      value:
        missing || !connection.hasCredentials
          ? d("credentialsNone")
          : d("credentialsStored"),
    },
  ];
  const reason = blocked ? { disabledReason } : {};

  return (
    <Card
      id="custom-api-login"
      title={oauth ? t("client") : t("title")}
      headingLevel={headingLevel}
    >
      <KeyValueList items={facts} />
      {missing ? <Banner tone="warning" title={t("missing")} /> : null}
      {needsSignIn ? (
        <div className="flex min-w-0 flex-col gap-2">
          <p className="m-0 text-sm">{t("signInNeeded")}</p>
          <Actions>
            <Button
              loading={pending && !open}
              disabled={blocked}
              {...reason}
              onClick={() => void signIn()}
            >
              {t("signIn")}
            </Button>
          </Actions>
        </div>
      ) : null}
      {open ? (
        <form
          className="flex min-w-0 flex-col gap-4"
          aria-label={oauth ? t("client") : t("replace")}
          onSubmit={submit}
          noValidate
        >
          {oauth ? (
            <p className="m-0 text-[13px] leading-5 text-ink-muted">
              {t("clientHelp")}
            </p>
          ) : null}
          {entries.map(({ name, label }) => (
            <Field
              key={name}
              label={label}
              {...(error?.kind === "save" && error.field === name
                ? { error: error.message }
                : {})}
            >
              {PLAIN_CREDENTIALS.has(name) ? (
                <Input
                  id={`custom-api-connection-secret-${name}`}
                  type="text"
                  // A third party's account name, not netrics': no manager
                  // offers or stores it as this site's username.
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  data-bwignore="true"
                  data-form-type="other"
                  spellCheck={false}
                  readOnly={pending}
                  aria-busy={pending || undefined}
                  value={values[name] ?? ""}
                  onChange={change(name)}
                />
              ) : (
                <SecretInput
                  id={`custom-api-connection-secret-${name}`}
                  revealLabel={common("showSecret", { label })}
                  readOnly={pending}
                  aria-busy={pending || undefined}
                  value={values[name] ?? ""}
                  onChange={change(name)}
                />
              )}
            </Field>
          ))}
          {error && error.field === null ? (
            <Banner
              tone="error"
              role="alert"
              title={
                error.kind === "signIn" ? t("signInFailed") : t("saveFailed")
              }
            >
              {error.message}
            </Banner>
          ) : null}
          <Actions>
            <Button
              type="submit"
              loading={pending}
              disabled={!complete}
              {...(!complete ? { disabledReason: t("fillAll") } : {})}
            >
              {oauth ? t("saveClient") : t("save")}
            </Button>
            {missing ? null : (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  setValues({});
                  setError(null);
                  setOpen(false);
                  setMoveFocus("opener");
                }}
              >
                {common("cancel")}
              </Button>
            )}
          </Actions>
        </form>
      ) : (
        <>
          {error ? (
            <Banner
              tone="error"
              role="alert"
              title={
                error.kind === "signIn" ? t("signInFailed") : t("saveFailed")
              }
            >
              {error.message}
            </Banner>
          ) : null}
          <Actions>
            <Button
              ref={opener}
              variant="secondary"
              disabled={blocked}
              {...reason}
              onClick={() => {
                setOpen(true);
                setMoveFocus("form");
              }}
            >
              {oauth ? t("replaceClient") : t("replace")}
            </Button>
          </Actions>
        </>
      )}
      {leaveDialog}
    </Card>
  );
}
