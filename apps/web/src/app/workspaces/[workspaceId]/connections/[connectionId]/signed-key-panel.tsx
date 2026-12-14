"use client";

import { useRef, useState, type FormEvent } from "react";

import type {
  ConnectionSignedKeyView,
  SignedKeyPairResponse,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { SignedKeyFields } from "../signed-key-fields";
import { apiErrorMessage, updateConnection } from "@/lib/api";
import { listNames } from "@/lib/apple-ads";
import {
  APPLE_ADS_PROVIDER,
  emptyKeyValues,
  fieldOfMessage,
  keyPayload,
  localizedFieldLabel,
  missingKeyFieldWith,
  type SignedKeyStrategy,
} from "@/lib/signed-key";
import { useLocale, useT } from "@/lib/i18n/client";
import { useSourcesChanged } from "@/lib/sources-changed";

import { KeyFlyout } from "./key-flyout";

interface SignedKeyPanelProps {
  workspaceId: string;
  connectionId: string;
  strategy: SignedKeyStrategy;
  /** The stored key's non-secret fields, if the API could read them. */
  signedKey: ConnectionSignedKeyView | null;
  hasCredentials: boolean;
  /** The key was refused: its state says so and the action is to upload. */
  authFailed: boolean;
  canUpdate: boolean;
}

const FORM_ID = "replace-key-form";

/**
 * The stored key of a signed-key connection (ADR 0014) on its Settings
 * (plan Task 17), one Card: its state as a chip (accepted, refused, none
 * yet), which key it is as facts (non-secret fields only; the private key
 * is never shown), and "Replace key" opening a flyout with the key form,
 * for rotation or after a revocation. The new key is checked with the
 * provider before it replaces the stored one; a refused key changes
 * nothing and the input stays. Afterwards the card says to revoke the old
 * key, which netrics cannot do. A refused key is the frame's problem
 * banner (whose fix lands here): the card adds no second alert.
 */
export function SignedKeyPanel({
  workspaceId,
  connectionId,
  strategy,
  signedKey,
  hasCredentials,
  authFailed,
  canUpdate,
}: SignedKeyPanelProps) {
  const locale = useLocale();
  const t = useT("connections.keyPanel");
  const ads = useT("connections.appleAds");
  const states = useT("connections.detail.signInStates");
  const common = useT("common");
  const sourcesChanged = useSourcesChanged();
  const name = strategy.providerName ?? t("provider");
  // Apple Ads (#375): a public key pasted in Apple Ads, perhaps serving
  // several connections.
  const appleAds = strategy.provider === APPLE_ADS_PROVIDER;
  const shared = (signedKey?.sharedWith ?? []).map((other) => other.name);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // A new key is usually from the same team: keep its issuer ID. The key
  // ID comes with the new file (AuthKey_<Key ID>.p8). Apple Ads shows all
  // three IDs anew with a new public key, so nothing is kept.
  const keep = (fields: ConnectionSignedKeyView["fields"]) =>
    appleAds
      ? {}
      : Object.fromEntries(
          fields
            .filter((field) => field.key !== "keyId")
            .map((field) => [field.key, field.value]),
        );
  // The stored key's fields as this page last learned them: the answer
  // to a replace, until refreshed props (a newer view) arrive.
  const [saved, setSaved] = useState<{
    fields: ConnectionSignedKeyView["fields"];
    /** The props' view it is newer than. */
    over: ConnectionSignedKeyView | null;
  } | null>(null);
  const storedFields =
    saved && saved.over === signedKey
      ? saved.fields
      : (signedKey?.fields ?? []);
  const initialValues = () => ({
    ...emptyKeyValues(strategy),
    ...keep(storedFields),
  });
  // What the form starts from, taken when it opens: dirty is measured
  // against it, never against props that changed since.
  const [baseline, setBaseline] = useState(initialValues);
  const [values, setValues] = useState(initialValues);
  const [keyPair, setKeyPair] = useState<SignedKeyPairResponse | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [replaced, setReplaced] = useState<{
    oldKeyId: string | null;
    newKeyId: string | null;
    /** Other connections whose key was replaced with it. */
    shared: string[];
  } | null>(null);
  const keyIdOf = (view: ConnectionSignedKeyView | null) =>
    view?.fields.find((field) => field.key === "keyId")?.value ?? null;
  const revokeUrl = strategy.setup?.url;
  const dirty =
    keyPair !== null || JSON.stringify(values) !== JSON.stringify(baseline);
  const action = authFailed
    ? appleAds
      ? ads("setUpNewKey")
      : t("uploadNew", { name })
    : t("replace");

  /** Open, from the stored key as last known. */
  function openForm() {
    const start = initialValues();
    setBaseline(start);
    setValues(start);
    setKeyPair(null);
    setFieldErrors({});
    setError(null);
    setReplaced(null);
    setOpen(true);
  }

  /** Closed, and the typed key forgotten. */
  function close() {
    setOpen(false);
    setValues(baseline);
    setKeyPair(null);
    setFieldErrors({});
    setError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError(null);
    setFieldErrors({});
    const missing = missingKeyFieldWith(strategy, values, keyPair !== null);
    if (missing) {
      setFieldErrors({
        [missing.key]:
          missing.input === "file"
            ? strategy.generatedKeyPair
              ? t("generateOrPaste")
              : t("chooseFile")
            : t("fieldRequired", {
                field: localizedFieldLabel(strategy, missing, locale),
              }),
      });
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const { connection } = await updateConnection(
        workspaceId,
        connectionId,
        keyPayload(strategy, values, keyPair?.pendingKeyId ?? null),
      );
      setReplaced({
        oldKeyId: keyIdOf(signedKey),
        newKeyId: keyIdOf(connection.signedKey),
        shared: (connection.signedKey?.sharedWith ?? []).map(
          (other) => other.name,
        ),
      });
      // The next form starts from the new key's fields.
      setSaved({ fields: connection.signedKey?.fields ?? [], over: signedKey });
      // The private key (or the generated pending key) leaves the
      // browser's memory with the form.
      close();
      sourcesChanged();
    } catch (cause) {
      const message = apiErrorMessage(cause, locale);
      const field = fieldOfMessage(message, strategy.fields);
      if (field) {
        setFieldErrors({ [field]: message });
      } else {
        setError(message);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const facts: KeyValueItem[] = [
    {
      id: "private-key",
      term: t("privateKey"),
      value: hasCredentials ? t("stored") : common("none"),
    },
    ...(signedKey?.fields ?? []).map((field) => ({
      id: field.key,
      term: localizedFieldLabel(strategy, field, locale),
      value: <code>{field.value}</code>,
    })),
  ];

  return (
    <Card
      id="replace-key"
      title={t("title", { name })}
      description={t("description", { name })}
      headingLevel={2}
      actions={
        authFailed ? (
          <StatusChip tone="error">{states("auth_failed")}</StatusChip>
        ) : hasCredentials ? (
          <StatusChip tone="ok">{states("ok")}</StatusChip>
        ) : (
          <StatusChip tone="neutral">{t("noKey")}</StatusChip>
        )
      }
    >
      <KeyValueList items={facts} />
      {shared.length > 0 ? (
        <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
          {ads("sharedWith", { names: listNames(shared, locale) })}
        </p>
      ) : null}

      {replaced ? (
        <Banner
          tone="info"
          role="status"
          title={
            replaced.newKeyId
              ? t("replacedKey", { keyId: replaced.newKeyId })
              : t("replaced")
          }
          action={
            revokeUrl ? (
              <a href={revokeUrl} target="_blank" rel="noreferrer">
                {t("openKeys", { name })} ↗
              </a>
            ) : undefined
          }
        >
          {replaced.shared.length > 0 ? (
            <p className="m-0">
              {ads("replacedShared", {
                names: listNames(replaced.shared, locale),
              })}
            </p>
          ) : null}
          <p className="m-0">
            {appleAds
              ? ads("removeOldKey")
              : replaced.oldKeyId
                ? t("revokeOldKey", { keyId: replaced.oldKeyId, name })
                : t("revokeOld", { name })}
          </p>
        </Banner>
      ) : null}

      <Actions>
        <Button
          ref={opener}
          variant="secondary"
          disabled={!canUpdate}
          {...(canUpdate ? {} : { disabledReason: t("askToReplace") })}
          onClick={openForm}
        >
          {action}
        </Button>
      </Actions>

      <KeyFlyout
        open={open}
        title={action}
        description={t("checksFirst", { name })}
        formId={FORM_ID}
        dirty={dirty}
        pending={pending}
        submitLabel={t("checkAndReplace")}
        returnFocusTo={opener}
        onClose={close}
        onSubmit={(event) => void onSubmit(event)}
      >
        <SignedKeyFields
          strategy={strategy}
          values={values}
          errors={fieldErrors}
          disabled={pending}
          guideOpen={authFailed}
          keyPair={{
            workspaceId,
            value: keyPair,
            onChange: (value) => {
              setKeyPair(value);
              setFieldErrors({});
            },
          }}
          onChange={(key, value) => {
            setValues((current) => ({ ...current, [key]: value }));
            setFieldErrors((current) => ({ ...current, [key]: undefined }));
            setError(null);
          }}
        />
        {error ? (
          <Banner tone="error" role="alert" title={t("notChanged")}>
            {error}
          </Banner>
        ) : null}
      </KeyFlyout>
    </Card>
  );
}
