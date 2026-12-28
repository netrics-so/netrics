"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";

import type {
  ConnectionDetail,
  ConnectorCatalogEntry,
  StoredConnectionPreviewResponse,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

import {
  LoadErrorBanner,
  errorDetail,
  failureDetail,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import {
  apiErrorMessage,
  previewStoredConnection,
  updateConnection,
} from "@/lib/api";
import {
  coerceConfigValues,
  initialConfigValues,
  parseConfigSchema,
} from "@/lib/config-schema";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

import { AppPicker } from "./app-picker";
import { ConfigFields } from "./config-fields";

/** Where Google documents the Play report bucket and its permissions. */
const PLAY_REPORT_GUIDE =
  "https://support.google.com/googleplay/android-developer/answer/6135870?hl=en";

/** What the last "Check access" found. */
type Checked =
  | { kind: "ok"; preview: StoredConnectionPreviewResponse }
  | { kind: "refused"; detail: ErrorDetail | null }
  | { kind: "failed"; detail: ErrorDetail };

/**
 * A store connection's settings and apps (App Store Connect, Google
 * Play): the connector's settings (the main ones, then "Advanced
 * settings" in a Disclosure), "Check access and find apps", the apps to
 * collect (AppPicker: all, or chosen ones with search and pages, so 0
 * and 500 apps both work), and one save for settings and selection,
 * which needs a passed check.
 *
 * `mode` "edit" (the connector's card on Settings, plan Task 18): the
 * name is General's. "finish" (FinishSetup): there is no General yet,
 * so the name is asked here too, and saving starts the import.
 *
 * The check's answer stays in the card: access granted, a refusal in
 * the viewer's language, or a failed request with what to do about it.
 * A save is told by a notice. Unsaved changes ask before the page is
 * left (lib/leave-guard).
 */
export function StoreConnectionSettings({
  workspaceId,
  connection,
  connector,
  mode = "edit",
  finishedHref,
}: {
  workspaceId: string;
  connection: ConnectionDetail;
  connector: ConnectorCatalogEntry;
  mode?: "edit" | "finish";
  /** Where a finished setup goes (Add source's done step); else its page. */
  finishedHref?: string;
}) {
  const t = useT("connections.apps");
  const common = useT("common");
  const locale = useLocale();
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const finishing = mode === "finish";
  const fields = useMemo(
    () => parseConfigSchema(connector.configSchema),
    [connector],
  );
  const google = connection.connectorId === "google-play";
  const primaryKeys = google
    ? ["reportBucket", "ratingStorefront"]
    : ["vendorNumber", "ratingStorefront"];
  const primary = fields.filter((field) => primaryKeys.includes(field.key));
  const advanced = fields.filter((field) => !primaryKeys.includes(field.key));
  const [values, setValues] = useState(() =>
    initialConfigValues(fields, connection.config),
  );
  const [name, setName] = useState(connection.name);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [selection, setSelection] = useState<string[] | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [pending, setPending] = useState<"check" | "save" | null>(null);
  const busy = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // A setting the check cannot run without, or that the server named:
  // shown at its field, never as advice about the key.
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  // The server's English at a field in a German page: marked `lang`.
  const [fieldLangs, setFieldLangs] = useState<
    Record<string, string | undefined>
  >({});
  const [dirty, setDirty] = useState(false);
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });
  const preview = checked?.kind === "ok" ? checked.preview : null;

  function change(key: string, value: string) {
    setDirty(true);
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    setFieldLangs((current) => ({ ...current, [key]: undefined }));
    // Other settings may reach other apps: check again before saving.
    setChecked(null);
    setSaveError(null);
  }

  /**
   * Shows `errors` at their fields and moves the focus to the first. A
   * field under Advanced settings opens its Disclosure first; it then
   * stays open until the user closes it (the Disclosure is not
   * controlled, so fixing the value never closes it under the caret).
   */
  function showAtFields(
    errors: Record<string, string>,
    langs: Record<string, string | undefined> = {},
  ) {
    // The fields are enabled again first: a disabled one cannot take it.
    flushSync(() => {
      setPending(null);
      setFieldErrors(errors);
      setFieldLangs(langs);
    });
    const first = fields.find((field) => errors[field.key]);
    const control = first
      ? document.getElementById(`config-${first.key}`)
      : null;
    const section = control?.closest("details");
    if (section && !section.open) section.open = true;
    control?.focus();
  }

  /** The setting a server message names (by key or label), if any. */
  function fieldOf(message: string): string | null {
    const lower = message.toLowerCase();
    return (
      fields.find(
        (field) =>
          lower.includes(`"${field.key.toLowerCase()}"`) ||
          lower.includes(field.label.toLowerCase()),
      )?.key ?? null
    );
  }

  async function check() {
    if (busy.current) return;
    setSaveError(null);
    setChecked(null);
    // Required settings first: the provider cannot be asked without them.
    const missing = Object.fromEntries(
      fields
        .filter(
          (field) => field.required && (values[field.key] ?? "").trim() === "",
        )
        .map((field) => [
          field.key,
          t("fieldRequired", { field: field.label }),
        ]),
    );
    if (Object.keys(missing).length > 0) {
      showAtFields(missing);
      return;
    }
    setFieldErrors({});
    setFieldLangs({});
    busy.current = true;
    setPending("check");
    try {
      const result = await previewStoredConnection(workspaceId, connection.id, {
        config: coerceConfigValues(fields, values),
      });
      if (!result.check.ok) {
        const message = result.check.message ?? null;
        const field = message ? fieldOf(message) : null;
        if (field && message) {
          const detail = failureDetail(
            { code: result.check.code, message },
            locale,
          );
          showAtFields(
            { [field]: detail.text },
            { [field]: detail.english ? "en" : undefined },
          );
          return;
        }
        setChecked({
          kind: "refused",
          detail: message
            ? failureDetail({ code: result.check.code, message }, locale)
            : null,
        });
        return;
      }
      setChecked({ kind: "ok", preview: result });
      if (!initialized) {
        setSelection(result.selection);
        setInitialized(true);
      }
    } catch (cause) {
      const detail = errorDetail(cause, locale);
      const field = fieldOf(detail.text);
      if (field)
        showAtFields(
          { [field]: detail.text },
          { [field]: detail.english ? "en" : undefined },
        );
      else setChecked({ kind: "failed", detail });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !preview) return;
    busy.current = true;
    setPending("save");
    setSaveError(null);
    try {
      await updateConnection(workspaceId, connection.id, {
        ...(finishing ? { name: name.trim() } : {}),
        config: coerceConfigValues(fields, values),
        resources: selection,
      });
      setDirty(false);
      notify({ kind: "success", title: t("saved") });
      sourcesChanged(
        connection.setupPending
          ? {
              href:
                finishedHref ??
                `/workspaces/${workspaceId}/connections/${connection.id}?setup=finished`,
              replace: true,
            }
          : undefined,
      );
    } catch (cause) {
      setSaveError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  const disabled = pending !== null;
  const saveLabel = connection.setupPending ? t("start") : t("save");

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      aria-label={t("formLabel")}
      onSubmit={(event) => void save(event)}
      noValidate
    >
      {finishing ? (
        <Field label={t("name")}>
          <Input
            id="store-connection-name"
            required
            maxLength={100}
            autoComplete="off"
            value={name}
            disabled={disabled}
            onChange={(event) => {
              setName(event.target.value);
              setDirty(true);
            }}
          />
        </Field>
      ) : null}
      <ConfigFields
        fields={primary}
        values={values}
        disabled={disabled}
        errors={fieldErrors}
        errorLangs={fieldLangs}
        onChange={change}
      />
      {google ? (
        <p className="m-0 text-[13px] leading-5">
          <a href={PLAY_REPORT_GUIDE} target="_blank" rel="noreferrer">
            {t("reportGuide")} ↗
          </a>
        </p>
      ) : null}
      {advanced.length > 0 ? (
        <Disclosure label={t("advanced")}>
          <div className="flex min-w-0 flex-col gap-4 pt-2">
            <ConfigFields
              fields={advanced}
              values={values}
              disabled={disabled}
              errors={fieldErrors}
              errorLangs={fieldLangs}
              onChange={change}
            />
          </div>
        </Disclosure>
      ) : null}
      <p className="m-0 max-w-prose text-[13px] leading-5 text-ink-muted">
        {t("scopeHelp")}
      </p>
      <Actions>
        <Button
          variant="secondary"
          loading={pending === "check"}
          disabled={pending === "save"}
          onClick={() => void check()}
        >
          {t("check")}
        </Button>
      </Actions>

      {checked?.kind === "ok" ? (
        <Banner tone="info" role="status" title={t("accessOk")}>
          {checked.preview.resources.length === 0 ? (
            <p className="m-0">{t("empty")}</p>
          ) : (
            <p className="m-0">
              {t("found", { count: checked.preview.resources.length })}
            </p>
          )}
        </Banner>
      ) : checked?.kind === "refused" ? (
        <LoadErrorBanner
          alert
          title={t("accessFailed")}
          description={t("accessFailedDescription")}
          detail={checked.detail}
        />
      ) : checked?.kind === "failed" ? (
        <LoadErrorBanner
          alert
          title={t("checkFailedTitle")}
          description={t("checkFailedDescription")}
          detail={checked.detail}
        />
      ) : null}

      {preview ? (
        <AppPicker
          resources={preview.resources}
          value={selection}
          onChange={(value) => {
            setDirty(true);
            setSelection(value);
          }}
          disabled={disabled}
        />
      ) : null}

      {saveError ? (
        <Banner tone="error" role="alert" title={t("saveFailed")}>
          {saveError}
        </Banner>
      ) : null}
      <Actions>
        <Button
          type="submit"
          loading={pending === "save"}
          disabled={!preview || pending === "check"}
          {...(!preview ? { disabledReason: t("checkFirst") } : {})}
        >
          {saveLabel}
        </Button>
      </Actions>
      {leaveDialog}
    </form>
  );
}
