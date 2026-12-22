"use client";

import { useMemo } from "react";

import type { ConnectorCatalogEntry } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

import { ConfigFields } from "../config-fields";
import { ConnectOAuthButton } from "../connect-oauth-button";
import { SignedKeyFields } from "../signed-key-fields";
import { TokenField } from "../token-field";
import { AppleAdsSetup } from "./apple-ads-setup";
import type { Draft } from "./draft";
import { guidedSetup, oauthOnly } from "./wizard-steps";
import {
  LoadErrorBanner,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import { parseConfigSchema } from "@/lib/config-schema";
import { DEMO_CONNECTOR_ID } from "@/lib/overview";
import { useT } from "@/lib/i18n/client";
import { oauthProviderOf, providerName } from "@/lib/oauth-connection";
import {
  APP_STORE_CONNECT_DOCS_URL,
  APP_STORE_CONNECT_PROVIDER,
  signedKeyStrategyOf,
} from "@/lib/signed-key";

/** The step's opening line: what the connector asks for. */
const INTRO = "m-0 max-w-prose text-sm leading-5 break-words text-ink";

/** A check that failed without naming a field: the step's banner. */
export type CheckFailure = { refused: boolean; detail: ErrorDetail | null };

/** The connector's typed fields: those not chosen in a picker at pick. */
export function typedConfigFields(connector: ConnectorCatalogEntry) {
  const fields = parseConfigSchema(connector.configSchema);
  const picked = new Set(
    (connector.configOptions ?? []).map((option) => option.key),
  );
  return fields.filter((field) => !picked.has(field.key));
}

/**
 * Add source, step 2 (plan Task 19): the connector's sign-in and
 * settings. OAuth connectors sign in at the provider, which creates the
 * source and returns to pick; Apple Ads has its own guided setup (Task
 * 18), which ends on done. Every other connector is a form: its name, its
 * token or key (SecretInput, write-only), its typed settings (none shown
 * when it has none). Under the title, the connector's whole description
 * (cut to two lines on its card in choose), then what it asks for. The step's
 * one primary action, in the wizard's footer, submits it (`formId`): a
 * required field left empty is said at the field before anything is
 * sent; a refusal that names a field is said there, any other in the
 * banner; nothing typed is lost.
 */
export function StepConnect({
  workspaceId,
  connector,
  draft,
  onChange,
  fieldErrors,
  failure,
  createError,
  pending,
  formId,
  projectId,
  returnPath,
  onSubmit,
  onGuidedCreated,
}: {
  workspaceId: string;
  connector: ConnectorCatalogEntry;
  draft: Draft;
  /** A change to the draft; `typed` is set by the wizard. */
  onChange: (change: Partial<Draft>, field?: string) => void;
  fieldErrors: Readonly<Record<string, string | undefined>>;
  failure: CheckFailure | null;
  /** The check passed but the create failed (a connector without pick). */
  createError: string | null;
  pending: boolean;
  formId: string;
  projectId: string | null;
  /** Where the provider's sign-in returns to. */
  returnPath: string;
  onSubmit: () => void;
  onGuidedCreated: (connectionIds: string[]) => void;
}) {
  const t = useT("sources.addSource");
  const wizardT = useT("connections.wizard");
  const typedFields = useMemo(() => typedConfigFields(connector), [connector]);
  const keyStrategy = signedKeyStrategyOf(connector);
  const tokenStrategy = connector.authStrategies.find(
    (strategy) => strategy.strategy === "token",
  );
  const wantsToken = tokenStrategy !== undefined && keyStrategy === null;

  if (oauthOnly(connector)) {
    const provider = oauthProviderOf(connector);
    if (provider)
      return (
        <Card
          title={t("connectTitle", { name: connector.name })}
          description={connector.description}
          headingLevel={2}
        >
          <p className={INTRO}>
            {t("oauthDescription", {
              provider: providerName(provider),
              connector: connector.name,
            })}{" "}
            {t("accessOAuth", { provider: providerName(provider) })}
          </p>
          <ConnectOAuthButton
            workspaceId={workspaceId}
            connectorId={connector.id}
            provider={provider}
            returnPath={returnPath}
            projectId={projectId}
          />
        </Card>
      );
  }

  if (guidedSetup(connector) && keyStrategy)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {/* The whole description the card in choose cut to two lines. */}
        <p className={INTRO}>
          {connector.description}{" "}
          {t("accessKey", {
            name: keyStrategy.providerName ?? connector.name,
          })}
        </p>
        <AppleAdsSetup
          key={connector.id}
          workspaceId={workspaceId}
          connector={connector}
          strategy={keyStrategy}
          projectId={projectId}
          onCreated={onGuidedCreated}
        />
      </div>
    );

  const appStore = keyStrategy?.provider === APP_STORE_CONNECT_PROVIDER;
  const name = keyStrategy?.providerName ?? connector.name;

  // What this connector asks for, in that order: its sign-in, settings.
  const settings = typedFields.length > 0;
  const intro = wantsToken
    ? settings
      ? "connectNeedsTokenAndSettings"
      : "connectNeedsToken"
    : keyStrategy
      ? settings
        ? "connectNeedsKeyAndSettings"
        : "connectNeedsKey"
      : settings
        ? "connectNeedsSettings"
        : "connectNeedsNothing";
  // What netrics may do with it (the old welcome page's explainer).
  const access =
    connector.id === DEMO_CONNECTOR_ID
      ? "accessDemo"
      : wantsToken
        ? "accessToken"
        : keyStrategy
          ? "accessKey"
          : "accessNone";

  return (
    <Card
      title={t("connectTitle", { name: connector.name })}
      description={connector.description}
      headingLevel={2}
    >
      <p className={INTRO}>
        {appStore ? wizardT("appStoreIntro") : t(intro, { name })}{" "}
        {t(access, { name })}
      </p>
      {appStore ? (
        <p className="m-0 text-[13px] leading-5">
          <a href={APP_STORE_CONNECT_DOCS_URL} target="_blank" rel="noreferrer">
            {wizardT("moreAboutConnector")} ↗
          </a>
        </p>
      ) : null}
      <form
        id={formId}
        className="flex min-w-0 flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Field
          label={t("nameLabel")}
          description={t("nameDescription")}
          {...(fieldErrors.name ? { error: fieldErrors.name } : {})}
        >
          <Input
            id="connection-name"
            value={draft.name}
            maxLength={100}
            disabled={pending}
            onChange={(event) => onChange({ name: event.target.value }, "name")}
          />
        </Field>
        {wantsToken ? (
          <TokenField
            id="connection-token"
            strategy={tokenStrategy}
            value={draft.token}
            disabled={pending}
            guideOpen
            error={fieldErrors.token}
            onChange={(token) =>
              onChange(
                { token, preview: null, selectedResources: null },
                "token",
              )
            }
          />
        ) : null}
        {keyStrategy ? (
          <SignedKeyFields
            strategy={keyStrategy}
            values={draft.keyValues}
            errors={fieldErrors}
            disabled={pending}
            guideOpen
            keyPair={{
              workspaceId,
              value: draft.keyPair,
              onChange: (keyPair) =>
                onChange(
                  { keyPair, preview: null, selectedResources: null },
                  "keyPair",
                ),
            }}
            onChange={(key, value) =>
              onChange(
                {
                  keyValues: { ...draft.keyValues, [key]: value },
                  preview: null,
                  selectedResources: null,
                },
                key,
              )
            }
          />
        ) : null}
        {settings ? (
          <ConfigFields
            fields={typedFields}
            values={draft.configValues}
            errors={fieldErrors}
            disabled={pending}
            onChange={(key, value) =>
              onChange(
                {
                  configValues: { ...draft.configValues, [key]: value },
                  preview: null,
                  selectedResources: null,
                },
                key,
              )
            }
          />
        ) : null}
        {failure ? (
          <LoadErrorBanner
            alert
            title={
              failure.refused
                ? t("checkFailed", { connector: name })
                : t("checkError")
            }
            description={
              failure.refused
                ? t("checkFailedDescription")
                : t("checkErrorDescription", { connector: name })
            }
            detail={failure.detail}
          />
        ) : null}
        {createError ? (
          <Banner tone="error" role="alert" title={t("createFailed")}>
            <p className="m-0">{t("createFailedDescription")}</p>
            <p className="m-0 text-[13px] leading-5 break-words">
              {createError}
            </p>
          </Banner>
        ) : null}
      </form>
    </Card>
  );
}
