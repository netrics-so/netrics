"use client";

import { useEffect, useRef, useState } from "react";

import type { CustomApiAuth } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { RadioGroup } from "@netrics/ui/components/radio-group";

import { SecretInput } from "@/components/secret-input";
import { credentialNames, PLAIN_CREDENTIALS } from "@/lib/custom-api-builder";
import { copyText } from "@/lib/clipboard";
import { getCustomOAuthInfo } from "@/lib/custom-api";
import { useT } from "@/lib/i18n/client";

import { issueProps, useFieldIssue } from "./field-issues";
import { KeyValueRows } from "./key-value-rows";
import type { StepProps } from "./step-props";

export const AUTH_TYPES: readonly CustomApiAuth["type"][] = [
  "none",
  "api_key",
  "bearer",
  "basic",
  "oauth_client_credentials",
  "oauth_authorization_code",
];

/** The settings a newly chosen login method starts with. */
export function defaultAuth(type: CustomApiAuth["type"]): CustomApiAuth {
  switch (type) {
    case "none":
      return { type };
    case "api_key":
      return { type, placement: "header", name: "X-Api-Key" };
    case "bearer":
      return { type, headerName: "Authorization", prefix: "Bearer" };
    case "basic":
      return { type };
    case "oauth_client_credentials":
      return { type, tokenUrl: "", scopes: [], clientAuth: "body" };
    case "oauth_authorization_code":
      return {
        type,
        authorizeUrl: "",
        tokenUrl: "",
        scopes: [],
        pkce: true,
        clientAuth: "body",
        authorizeParams: {},
      };
  }
}

export interface SecretEntry {
  name: string;
  label: string;
}

/**
 * Inputs for secrets that are sent once: a stored secret shows "Saved"
 * and "Replace", never its value. A secret is a SecretInput (masked, no
 * password manager fills or saves it, #1124); a name (username, client
 * ID) is plain text. Typed values live in the builder's memory only:
 * never in the URL, the history state or storage. Used by the Login and
 * Request steps.
 */
export function SecretInputs({
  entries,
  stored,
  values,
  onChange,
  idPrefix,
}: {
  entries: readonly SecretEntry[];
  stored: readonly string[];
  values: Readonly<Record<string, string>>;
  onChange: (name: string, value: string | undefined) => void;
  idPrefix: string;
}) {
  return (
    <>
      {entries.map((entry) => (
        <SecretField
          key={entry.name}
          entry={entry}
          id={`${idPrefix}-${entry.name}`}
          saved={
            stored.includes(entry.name) && values[entry.name] === undefined
          }
          value={values[entry.name] ?? ""}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function SecretField({
  entry: { name, label },
  id,
  saved,
  value,
  onChange,
}: {
  entry: SecretEntry;
  id: string;
  saved: boolean;
  value: string;
  onChange: (name: string, value: string | undefined) => void;
}) {
  const t = useT("customApi.login");
  const issue = useFieldIssue(id);
  if (saved)
    return (
      <FieldGroup label={label} description={t("secretSaved")}>
        <Actions>
          <Button
            variant="secondary"
            size="small"
            aria-label={`${label}: ${t("replace")}`}
            onClick={() => onChange(name, "")}
          >
            {t("replace")}
          </Button>
        </Actions>
      </FieldGroup>
    );
  return (
    <Field label={label} {...issueProps(issue)}>
      {PLAIN_CREDENTIALS.has(name) ? (
        <Input
          id={id}
          type="text"
          // A third party's account name, not netrics': no manager offers
          // or stores it as this site's username.
          autoComplete="off"
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          data-form-type="other"
          spellCheck={false}
          value={value}
          onBlur={issue.onBlur}
          onChange={(event) => onChange(name, event.target.value)}
        />
      ) : (
        <SecretInput
          id={id}
          value={value}
          onBlur={issue.onBlur}
          onChange={(event) => onChange(name, event.target.value)}
        />
      )}
    </Field>
  );
}

/** The credential inputs a login method asks for, labelled. */
export function useCredentialEntries(
  auth: Pick<CustomApiAuth, "type">,
): SecretEntry[] {
  const t = useT("customApi.login");
  return credentialNames(auth).map((name) => ({
    name,
    label: t(name as "apiKey"),
  }));
}

/** Entered secret values, without empty ones; null when there are none. */
export function enteredSecrets(
  values: Readonly<Record<string, string>>,
): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(values))
    if (value !== "") out[name] = value;
  return Object.keys(out).length ? out : null;
}

/**
 * Step 2: the login method, its settings and its secrets (built on
 * @netrics/ui, plan Task 22). Each method shows only its own fields.
 */
export function StepLogin({
  state,
  update,
  workspaceId,
  draftId,
  secretsLost,
  pending,
  values,
  onValueChange,
  onSaveSecrets,
  onSignIn,
}: StepProps & {
  workspaceId: string;
  draftId: string | null;
  /** The last draft answer forgot stored secrets (another host or method). */
  secretsLost: boolean;
  pending: boolean;
  /** Secrets typed but not saved yet (kept by the builder, never stored). */
  values: Readonly<Record<string, string>>;
  onValueChange: (name: string, value: string | undefined) => void;
  /** Sends the secrets once; resolves true when they were stored. */
  onSaveSecrets: (secrets: Record<string, string>) => Promise<boolean>;
  onSignIn: () => void;
}) {
  const t = useT("customApi.login");
  const auth = state.auth;
  const entries = useCredentialEntries(auth);
  const credentialsStored = entries.some((e) =>
    state.secretsSet.includes(e.name),
  );
  const setAuth = (patch: Partial<CustomApiAuth>) =>
    update((current) => ({
      ...current,
      auth: { ...current.auth, ...patch } as CustomApiAuth,
    }));
  const entered = enteredSecrets(
    Object.fromEntries(
      entries
        .filter((e) => values[e.name] !== undefined)
        .map((e) => [e.name, values[e.name]!]),
    ),
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {secretsLost ? (
        <Banner tone="warning" role="status" title={t("hostChanged")} />
      ) : null}
      <RadioGroup
        label={t("method")}
        {...(credentialsStored ? { description: t("methodWarning") } : {})}
        value={auth.type}
        onValueChange={(type) => {
          for (const entry of entries) onValueChange(entry.name, undefined);
          update((current) => ({
            ...current,
            auth: defaultAuth(type as CustomApiAuth["type"]),
          }));
        }}
        options={AUTH_TYPES.map((type) => ({
          value: type,
          label: t(`methods.${type}`),
        }))}
      />

      {auth.type === "none" ? (
        <p className="m-0 text-sm text-ink-muted">{t("noLogin")}</p>
      ) : null}

      {auth.type === "api_key" ? (
        <>
          <RadioGroup
            label={t("placement")}
            value={auth.placement}
            onValueChange={(placement) =>
              setAuth({ placement: placement as "header" | "query" })
            }
            options={(["header", "query"] as const).map((placement) => ({
              value: placement,
              label: t(placement),
            }))}
          />
          <TextField
            id="custom-api-key-name"
            label={t("paramName")}
            value={auth.name}
            onChange={(name) => setAuth({ name })}
          />
        </>
      ) : null}

      {auth.type === "bearer" ? (
        <div className="grid min-w-0 gap-5 phone:grid-cols-2">
          <TextField
            id="custom-api-bearer-header"
            label={t("headerName")}
            value={auth.headerName}
            onChange={(headerName) => setAuth({ headerName })}
          />
          <TextField
            id="custom-api-bearer-prefix"
            label={t("prefix")}
            value={auth.prefix}
            onChange={(prefix) => setAuth({ prefix })}
          />
        </div>
      ) : null}

      {auth.type === "oauth_client_credentials" ||
      auth.type === "oauth_authorization_code" ? (
        <OAuthSettings key={auth.type} auth={auth} setAuth={setAuth} />
      ) : null}
      {auth.type === "oauth_authorization_code" && credentialsStored ? (
        <Banner tone="warning" title={t("oauthChangeWarning")} />
      ) : null}

      {entries.length ? (
        <div className="flex min-w-0 flex-col gap-5">
          <SecretInputs
            entries={entries}
            stored={state.secretsSet}
            values={values}
            idPrefix="custom-api-secret"
            onChange={onValueChange}
          />
          <Actions>
            <Button
              variant="secondary"
              disabled={pending || !entered}
              {...(!entered ? { disabledReason: t("saveNothing") } : {})}
              onClick={async () => {
                if (!entered) return;
                await onSaveSecrets(entered);
              }}
            >
              {t("save")}
            </Button>
          </Actions>
        </div>
      ) : null}

      {auth.type === "oauth_authorization_code" ? (
        <OAuthSignIn
          workspaceId={workspaceId}
          ready={
            draftId !== null &&
            entries.every((e) => state.secretsSet.includes(e.name))
          }
          pending={pending}
          onSignIn={onSignIn}
        />
      ) : null}
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  description,
  type = "text",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  type?: "text" | "url";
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
        type={type}
        {...(type === "url" ? { inputMode: "url" as const } : {})}
        autoComplete="off"
        value={value}
        spellCheck={false}
        onBlur={issue.onBlur}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

type OAuthAuth = Extract<
  CustomApiAuth,
  { type: "oauth_client_credentials" | "oauth_authorization_code" }
>;

function OAuthSettings({
  auth,
  setAuth,
}: {
  auth: OAuthAuth;
  setAuth: (patch: Partial<CustomApiAuth>) => void;
}) {
  const t = useT("customApi.login");
  const request = useT("customApi.request");
  const [scopes, setScopes] = useState(auth.scopes.join(" "));
  const [params, setParams] = useState(() =>
    auth.type === "oauth_authorization_code"
      ? Object.entries(auth.authorizeParams).map(([key, value]) => ({
          key,
          value,
        }))
      : [],
  );
  return (
    <>
      {auth.type === "oauth_authorization_code" ? (
        <TextField
          id="custom-api-authorize-url"
          type="url"
          label={t("authorizeUrl")}
          value={auth.authorizeUrl}
          onChange={(authorizeUrl) => setAuth({ authorizeUrl })}
        />
      ) : null}
      <TextField
        id="custom-api-token-url"
        type="url"
        label={t("tokenUrl")}
        value={auth.tokenUrl}
        onChange={(tokenUrl) => setAuth({ tokenUrl })}
      />
      {auth.type === "oauth_authorization_code" ? (
        <TextField
          id="custom-api-revoke-url"
          type="url"
          label={t("revokeUrl")}
          value={auth.revokeUrl ?? ""}
          onChange={(revokeUrl) =>
            setAuth({ revokeUrl: revokeUrl || undefined })
          }
        />
      ) : null}
      <TextField
        id="custom-api-scopes"
        label={t("scopes")}
        description={t("scopesHelp")}
        value={scopes}
        onChange={(value) => {
          setScopes(value);
          setAuth({ scopes: value.split(/\s+/).filter(Boolean) });
        }}
      />
      <RadioGroup
        label={t("clientAuth")}
        value={auth.clientAuth}
        onValueChange={(clientAuth) =>
          setAuth({ clientAuth: clientAuth as "body" | "basic" })
        }
        options={(["body", "basic"] as const).map((clientAuth) => ({
          value: clientAuth,
          label: t(`clientAuths.${clientAuth}`),
        }))}
      />
      {auth.type === "oauth_authorization_code" ? (
        <>
          <Checkbox
            label={t("pkce")}
            checked={auth.pkce}
            onCheckedChange={(pkce) => setAuth({ pkce })}
          />
          <KeyValueRows
            label={t("authorizeParams")}
            rows={params}
            onChange={(next) => {
              setParams(next);
              const out: Record<string, string> = {};
              for (const row of next)
                if (row.key.trim()) out[row.key.trim()] = row.value;
              setAuth({ authorizeParams: out });
            }}
            nameLabel={request("name")}
            valueLabel={request("value")}
            addLabel={request("addRow")}
            removeLabel={request("remove")}
            nameId={(index) => `custom-api-authorize-param-${index}-name`}
            valueId={(index) => `custom-api-authorize-param-${index}-value`}
          />
        </>
      ) : null}
    </>
  );
}

/**
 * Authorization code: the redirect URL to register at the provider
 * (netrics can't own apps for APIs it doesn't know), then "Sign in" for
 * the draft (C-G4).
 */
export function OAuthSignIn({
  workspaceId,
  ready,
  pending,
  onSignIn,
  redirectUri: given,
}: {
  workspaceId: string;
  ready: boolean;
  pending: boolean;
  onSignIn: () => void;
  /** Tests: the redirect URL instead of asking the API. */
  redirectUri?: string;
}) {
  const t = useT("customApi.login");
  const [redirectUri, setRedirectUri] = useState<string | null | undefined>(
    given,
  );
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  // "Copied" for two seconds, as CodeBlock says it (COPIED_MS there).
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);
  const copy = (text: string) => {
    clearTimeout(reset.current);
    setCopied(null);
    void copyText(text).then((done) => {
      setCopied(done ? "copied" : "failed");
      if (done) reset.current = setTimeout(() => setCopied(null), 2000);
    });
  };
  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    getCustomOAuthInfo(workspaceId)
      .then((info) => live && setRedirectUri(info.redirectUri))
      .catch(() => live && setRedirectUri(null));
    return () => {
      live = false;
    };
  }, [workspaceId, given]);
  return (
    <section
      aria-label={t("signInTitle")}
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="m-0 text-sm text-ink">{t("oauthOwnApp")}</p>
      {redirectUri ? (
        <div className="flex min-w-0 flex-col gap-2">
          {/* Read-only and selected on focus: copied by hand too. */}
          <Field label={t("redirectUrl")}>
            <Input
              id="custom-api-redirect-url"
              readOnly
              value={redirectUri}
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
            />
          </Field>
          <Actions>
            {/* copyText falls back to the copy command where the page
                has no clipboard (plain HTTP, #993); the focus stays. */}
            <Button
              variant="secondary"
              size="small"
              icon={copied === "copied" ? "check" : "copy"}
              aria-describedby="custom-api-redirect-url"
              onClick={() => copy(redirectUri)}
            >
              {copied === "copied" ? t("copied") : t("copy")}
            </Button>
          </Actions>
          {copied === "failed" ? (
            <p className="m-0 text-[13px] text-ink-muted">{t("copyFailed")}</p>
          ) : null}
          {/* Says how the copy went, politely (a success too). */}
          <span aria-live="polite" className="sr-only">
            {copied === "copied"
              ? t("copied")
              : copied === "failed"
                ? t("copyFailed")
                : ""}
          </span>
        </div>
      ) : redirectUri === null ? (
        <p className="m-0 text-sm text-ink-muted">{t("oauthUnavailable")}</p>
      ) : null}
      <Actions>
        <Button
          variant="secondary"
          disabled={!ready || pending}
          {...(!ready ? { disabledReason: t("signInFirst") } : {})}
          onClick={onSignIn}
        >
          {t("signIn")}
        </Button>
      </Actions>
    </section>
  );
}
