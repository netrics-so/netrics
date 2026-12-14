"use client";

import { useId, useMemo, useRef, useState } from "react";

import type {
  ConnectionPreviewResponse,
  ConnectorCatalogEntry,
  SignedKeyPairResponse,
} from "@netrics/contracts";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";

import { AdAccountTable } from "../ad-account-table";
import { SignedKeyFields } from "../signed-key-fields";
import {
  LoadErrorBanner,
  errorDetail,
  failureDetail,
  type ErrorDetail,
} from "@/components/data-area/load-error-banner";
import {
  ApiError,
  apiErrorMessage,
  createConnections,
  previewConnection,
} from "@/lib/api";
import { appleAdsAccountConfig, appleAdsAccounts } from "@/lib/apple-ads";
import {
  APPLE_ADS_DOCS_URL,
  APPLE_ADS_INVITE_HELP_URL,
  APPLE_ADS_URL,
  emptyKeyValues,
  fieldOfMessage,
  keyPayload,
  localizedFieldLabel,
  missingKeyFieldWith,
  type SignedKeyStrategy,
} from "@/lib/signed-key";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { inProject } from "@/lib/project-scope";
import { useSourcesChanged } from "@/lib/sources-changed";

interface AppleAdsSetupProps {
  workspaceId: string;
  connector: ConnectorCatalogEntry;
  strategy: SignedKeyStrategy;
  /** The user's active project: new connections start in it (#573). */
  projectId?: string | null;
  /**
   * Called with the connections created, in place of going to the
   * connection (one) or the Connected list (several): Add source's done
   * step (plan Task 19).
   */
  onCreated?: (connectionIds: string[]) => void;
}

/**
 * The guided Apple Ads setup (ADR 0020 §4 and §5, #375): an API user of
 * the customer's own account, a key pair netrics generates (the public key
 * to paste in Apple Ads, the private key never shown), the three IDs Apple
 * Ads then shows, checked as they are typed, and the check with Apple that
 * lists the ad accounts in a table. Every ad account chosen becomes its
 * own connection, all created in one request from the one key. One Card
 * of four numbered steps (plan Task 18); a generated key or typed IDs ask
 * before the page is left.
 */
export function AppleAdsSetup({
  workspaceId,
  connector,
  strategy,
  projectId = null,
  onCreated,
}: AppleAdsSetupProps) {
  const locale = useLocale();
  const t = useT("connections.appleAds");
  const common = useT("common");
  const sourcesChanged = useSourcesChanged();
  const id = useId();
  const [values, setValues] = useState(() => emptyKeyValues(strategy));
  const [keyPair, setKeyPair] = useState<SignedKeyPairResponse | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [preview, setPreview] = useState<ConnectionPreviewResponse | null>(
    null,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<"preview" | "create" | null>(null);
  const busy = useRef(false);
  // A check that failed without naming a field: refused by Apple Ads, or
  // not answered at all; with what the server said, if anything.
  const [checkError, setCheckError] = useState<{
    refused: boolean;
    detail: ErrorDetail | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const typed =
    keyPair !== null ||
    Object.values(values).some((value) => value.trim() !== "");
  const leaveDialog = useLeaveGuard(typed && !created, common("leaveUnsaved"));

  // Step 2 is the key pair, step 3 the IDs: one strategy, two forms.
  const keyFields = useMemo(
    () => ({
      ...strategy,
      setup: undefined,
      fields: strategy.fields.filter((field) => field.input === "file"),
    }),
    [strategy],
  );
  const idFields = useMemo(
    () => ({
      ...strategy,
      setup: undefined,
      fields: strategy.fields.filter((field) => field.input !== "file"),
    }),
    [strategy],
  );
  const accounts = useMemo(
    () => (preview?.check.ok ? appleAdsAccounts(preview.resources) : []),
    [preview],
  );

  function invalidate() {
    setPreview(null);
    setSelected(new Set());
  }

  function onChange(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    invalidate();
  }

  /** A failure at the field it names, else in the step's banner. */
  function showFailure(refused: boolean, detail: ErrorDetail | null) {
    const field = detail ? fieldOfMessage(detail.text, strategy.fields) : null;
    if (field && detail) {
      setFieldErrors({ [field]: detail.text });
      setCheckError(null);
    } else {
      setFieldErrors({});
      setCheckError({ refused, detail });
    }
  }

  async function onCheck() {
    if (busy.current) return;
    setError(null);
    setCheckError(null);
    setFieldErrors({});
    const missing = missingKeyFieldWith(strategy, values, keyPair !== null);
    if (missing) {
      setFieldErrors({
        [missing.key]:
          missing.input === "file"
            ? t("generateFirst")
            : t("fieldRequired", {
                field: localizedFieldLabel(strategy, missing, locale),
              }),
      });
      return;
    }
    busy.current = true;
    setPending("preview");
    try {
      const result = await previewConnection(workspaceId, {
        connectorId: connector.id,
        config: {},
        ...keyPayload(strategy, values, keyPair?.pendingKeyId ?? null),
      });
      setPreview(result);
      if (!result.check.ok) {
        showFailure(
          true,
          result.check.message
            ? failureDetail(
                { code: result.check.code, message: result.check.message },
                locale,
              )
            : null,
        );
        return;
      }
      // The first account that can be connected is chosen; more can be.
      const first = appleAdsAccounts(result.resources).find(
        (account) => account.selectable,
      );
      setSelected(new Set(first ? [first.id] : []));
    } catch (cause) {
      setPreview(null);
      const detail = errorDetail(cause, locale);
      // A refusal comes back as the provider's words, not as a code.
      const refused =
        cause instanceof ApiError && !/^[a-z_]+$/.test(cause.code);
      showFailure(refused, detail);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function onCreate() {
    if (busy.current) return;
    setError(null);
    const chosen = accounts.filter(
      (account) => account.selectable && selected.has(account.id),
    );
    if (chosen.length === 0) {
      setError(t("selectAccount"));
      return;
    }
    busy.current = true;
    setPending("create");
    try {
      const { connections } = await createConnections(
        workspaceId,
        inProject(
          {
            connectorId: connector.id,
            ...keyPayload(strategy, values, keyPair?.pendingKeyId ?? null),
            connections: chosen.map((account) => ({
              name: t("connectionName", { account: account.name }).slice(
                0,
                100,
              ),
              config: appleAdsAccountConfig(account),
            })),
          },
          projectId,
        ),
      );
      // The generated key moved into the connections: nothing to lose.
      setKeyPair(null);
      setCreated(true);
      // In the wizard, its done step tells the shell.
      if (onCreated) {
        onCreated(connections.map((connection) => connection.id));
        return;
      }
      sourcesChanged({
        href:
          connections.length === 1
            ? `/workspaces/${workspaceId}/connections/${connections[0]!.id}`
            : `/workspaces/${workspaceId}/sources`,
      });
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      busy.current = false;
      setPending(null);
    }
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const disabled = pending !== null;
  const selectableCount = accounts.filter((a) => a.selectable).length;
  const listed = preview?.check.ok === true;
  const step = (n: number) => `${id}step-${n}`;
  const stepHead = (n: number, title: string) => (
    <h3 id={step(n)} className="m-0 text-sm leading-5 font-semibold text-ink">
      {n}. {title}
    </h3>
  );
  const body = "m-0 max-w-prose text-sm leading-5 break-words";
  const small = "m-0 text-[13px] leading-5 break-words";

  return (
    <Card title={t("title")} description={t("intro")} headingLevel={2}>
      <p className={small}>
        <a href={APPLE_ADS_DOCS_URL} target="_blank" rel="noreferrer">
          {t("moreAboutConnector")} ↗
        </a>
      </p>

      <section
        aria-labelledby={step(1)}
        className="flex min-w-0 flex-col gap-2"
      >
        {stepHead(1, t("step1Title"))}
        <p className={body}>{t("step1Body")}</p>
        <p className={small}>
          <a href={APPLE_ADS_URL} target="_blank" rel="noreferrer">
            {t("openUserManagement")} ↗
          </a>{" "}
          ·{" "}
          <a href={APPLE_ADS_INVITE_HELP_URL} target="_blank" rel="noreferrer">
            {t("inviteHelp")} ↗
          </a>
        </p>
      </section>

      <section
        aria-labelledby={step(2)}
        className="flex min-w-0 flex-col gap-3"
      >
        {stepHead(2, t("step2Title"))}
        <p className={body}>{t("step2Body")}</p>
        <SignedKeyFields
          strategy={keyFields}
          values={values}
          errors={fieldErrors}
          disabled={disabled}
          idPrefix="apple-ads-"
          keyPair={{
            workspaceId,
            value: keyPair,
            onChange: (value) => {
              setKeyPair(value);
              setFieldErrors({});
              invalidate();
            },
          }}
          onChange={onChange}
        />
        <p className={small}>
          <a href={APPLE_ADS_URL} target="_blank" rel="noreferrer">
            {t("openApi")} ↗
          </a>
        </p>
        <p className={`${small} text-ink-muted`}>{t("oneKeyNote")}</p>
      </section>

      <section
        aria-labelledby={step(3)}
        className="flex min-w-0 flex-col gap-3"
      >
        {stepHead(3, t("step3Title"))}
        <p className={body}>{t("step3Body")}</p>
        <form
          className="flex min-w-0 flex-col gap-4"
          aria-labelledby={step(3)}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void onCheck();
          }}
        >
          <SignedKeyFields
            strategy={idFields}
            values={values}
            errors={fieldErrors}
            disabled={disabled}
            idPrefix="apple-ads-"
            onChange={onChange}
          />
          {checkError && !listed ? (
            <LoadErrorBanner
              alert
              title={
                checkError.refused ? t("checkFailed") : t("checkErrorTitle")
              }
              description={
                checkError.refused
                  ? t("checkFailedDescription")
                  : t("checkErrorDescription")
              }
              detail={checkError.detail}
            />
          ) : null}
          <Actions>
            <Button
              type="submit"
              // One primary action: Create, once there are accounts.
              variant={listed ? "secondary" : "primary"}
              loading={pending === "preview"}
              disabled={pending === "create"}
            >
              {t("checkKey")}
            </Button>
          </Actions>
        </form>
      </section>

      {listed ? (
        <section
          aria-labelledby={step(4)}
          className="flex min-w-0 flex-col gap-3"
        >
          {stepHead(4, t("step4Title"))}
          <p className={body} role="status">
            {t("found", { count: accounts.length })}
          </p>
          {accounts.length > 0 && selectableCount === 0 ? (
            <Banner tone="warning" title={t("noneSelectable")} />
          ) : null}
          <AdAccountTable
            accounts={accounts}
            selected={selected}
            onToggle={toggle}
            disabled={disabled}
            empty={{
              title: t("noAccounts"),
              description: t("noAccountsDescription"),
            }}
          />
          {selectableCount > 1 ? (
            <p className={small}>{t("addAnother")}</p>
          ) : null}
          {error ? (
            <Banner tone="error" role="alert" title={t("createFailed")}>
              {error}
            </Banner>
          ) : null}
          <Actions>
            <Button
              loading={pending === "create"}
              disabled={selected.size === 0 || pending === "preview"}
              {...(selected.size === 0
                ? { disabledReason: t("selectAccount") }
                : {})}
              onClick={() => void onCreate()}
            >
              {t("create", { count: Math.max(selected.size, 1) })}
            </Button>
          </Actions>
        </section>
      ) : null}
      {leaveDialog}
    </Card>
  );
}
