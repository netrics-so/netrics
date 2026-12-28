"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { ZodError } from "zod";

import type {
  CurrencyConversionOptionsResponse,
  Workspace,
} from "@netrics/contracts";
import {
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  isLocale,
  type WorkspaceRole,
} from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Select } from "@netrics/ui/components/select";
import { isComposing } from "@netrics/ui/lib/composing";

import { FormFailure, useUnchangedReason } from "@/components/form-flyout";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ApiError, apiErrorMessage, updateWorkspace } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useHeaderLine } from "@/components/page/header-line";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { refusedAction } from "@/lib/refused-action";

import { DeleteWorkspaceCard } from "./delete-workspace-card";
import {
  sameSettings,
  settingsDraft,
  settingsFieldOfError,
  settingsPatch,
  settingsRebase,
  timeZoneOptions,
  type SettingsDraft,
} from "./settings-draft";

/** The Select's value for "Per currency, exact" and "Automatic". */
const NONE = "none";

type FieldErrors = Partial<Record<keyof SettingsDraft, string>>;

/*
 * The Settings page for owners and admins (spec "Settings", the settings
 * page pattern): the header with the one Save, the "General" and
 * "Currency" cards as one form, and for owners the danger card.
 *
 * One Save sends one `PATCH` with only the fields that changed
 * (settingsPatch); with nothing changed it is disabled and says why. A
 * field the server or the form refuses (a currency it cannot convert
 * into, an empty name) is that field's error and takes the focus; the
 * form stays dirty and keeps every typed value, and nothing is saved,
 * since the request is one. Anything else (403 after a role change, 404
 * for a workspace deleted meanwhile, 429, no answer) is told once at the
 * top of the form and takes the focus (FormFailure). A save says
 * "Settings saved." and refreshes the page, so the shell's switcher shows
 * the new name. There is no conflict detection (#1207): the server keeps
 * no version, and the last save wins.
 *
 * While the form differs from what is stored, the leave guard asks before
 * a link, Back or a reload drops it (`history`: Back asks too).
 */
export function SettingsForm({
  workspace,
  role,
  automaticLanguage,
  conversion,
  deletion,
}: {
  workspace: Workspace;
  /** The reader's role (the header line names it). */
  role: WorkspaceRole;
  /** The installation's default language's name: what "Automatic" means. */
  automaticLanguage: string;
  conversion: CurrencyConversionOptionsResponse;
  /** The danger card's facts for an owner; null: no danger card. */
  deletion: { onlyWorkspace: boolean; userId: string } | null;
}) {
  const t = useT("workspaceSettings");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const ids = useId();
  const fieldId = (field: keyof SettingsDraft) => `${ids}-${field}`;

  const [stored, setStored] = useState(() => settingsDraft(workspace));
  const [draft, setDraft] = useState(stored);
  // The stored name: a name being typed is not the header's yet.
  const headerLine = useHeaderLine(stored.name, role);
  // The server's values after a refresh (a save here, someone else's
  // rename read again after a refusal): the new baseline. Each field the
  // person left as it was takes the new value; one they changed keeps
  // their change (settingsRebase).
  const incoming = settingsDraft(workspace);
  const [seen, setSeen] = useState(incoming);
  if (!sameSettings(seen, incoming)) {
    setSeen(incoming);
    setStored(incoming);
    setDraft((current) => settingsRebase(stored, incoming, current));
  }
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);

  const patch = settingsPatch(stored, draft);
  const dirty = patch !== null;
  const unchangedReason = useUnchangedReason(dirty);
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });

  const zones = useMemo(
    () => timeZoneOptions(stored.timeZone, new Date(), locale),
    [stored.timeZone, locale],
  );
  const currencies =
    draft.displayCurrency &&
    !conversion.currencies.includes(draft.displayCurrency)
      ? [draft.displayCurrency, ...conversion.currencies]
      : conversion.currencies;

  function change(next: Partial<SettingsDraft>) {
    setDraft((current) => ({ ...current, ...next }));
    setErrors((current) => {
      const left = { ...current };
      for (const field of Object.keys(next) as (keyof SettingsDraft)[])
        delete left[field];
      return left;
    });
  }

  /** A field's error, with the focus on its control. */
  function refuse(field: keyof SettingsDraft, message: string) {
    setErrors({ [field]: message });
    requestAnimationFrame(() =>
      document.getElementById(fieldId(field))?.focus(),
    );
  }

  /** What a failed save says, in the reader's language. */
  function failureOf(cause: unknown): string {
    if (cause instanceof ApiError)
      return cause.status === 429
        ? t("tooMany")
        : apiErrorMessage(cause, locale);
    if (cause instanceof ZodError) return apiErrorMessage(cause, locale);
    return t("offline");
  }

  async function save() {
    if (sending.current || patch === null) return;
    setFailure(null);
    setErrors({});
    if (patch.name !== undefined && patch.name === "") {
      refuse("name", t("general.nameEmpty"));
      return;
    }
    sending.current = true;
    setSaving(true);
    try {
      const saved = await updateWorkspace(workspace.id, patch);
      // The new baseline is what the server stored; a value typed while
      // the request ran stays a change.
      setStored(settingsDraft(saved.workspace));
      notify({ kind: "success", title: t("saved") });
      refreshRoute();
    } catch (cause) {
      const code =
        cause instanceof ApiError
          ? cause.code
          : cause instanceof ZodError
            ? zodCode(cause)
            : null;
      const field = code ? settingsFieldOfError(code) : null;
      // A role changed or the workspace gone meanwhile: said at the top
      // like any failed save. The page is not read again under the
      // person's hands: what they typed stays until they reload.
      const refused = refusedAction(cause, (kind) =>
        kind === "gone"
          ? common("refused.workspaceGone")
          : common("refused.roleChanged"),
      );
      if (refused) {
        setFailure(refused);
        setAttempt((n) => n + 1);
      } else if (field) {
        refuse(
          field,
          code === "time_zone_unknown"
            ? t("general.timeZoneUnknown")
            : code === "name_empty"
              ? t("general.nameEmpty")
              : apiErrorMessage(cause, locale),
        );
      } else {
        setFailure(failureOf(cause));
        setAttempt((n) => n + 1);
      }
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save();
  }

  const languageOptions = [
    {
      value: NONE,
      label: t("general.automatic", { language: automaticLanguage }),
    },
    ...SUPPORTED_LOCALES.map((value) => ({
      value,
      label: LOCALE_NAMES[value],
    })),
  ];

  return (
    <>
      {leaveDialog}
      <PageHeader
        title={t("title")}
        description={headerLine}
        primaryAction={
          <Button
            icon="check"
            loading={saving}
            disabled={!dirty}
            {...(unchangedReason ? { disabledReason: unchangedReason } : {})}
            onClick={() => void save()}
          >
            {saving ? t("saving") : t("save")}
          </Button>
        }
      />
      {/* Page caps its children at its own width; the column is narrower. */}
      <div className="min-w-0">
        <div className="flex max-w-180 min-w-0 flex-col gap-6">
          <FormFailure title={failure} attempt={attempt} />
          <form
            noValidate
            onSubmit={onSubmit}
            className="flex min-w-0 flex-col gap-6"
          >
            <Card title={t("general.title")} headingLevel={2}>
              <div className="flex min-w-0 flex-col gap-5">
                <Field
                  label={t("general.name")}
                  {...(errors.name ? { error: errors.name } : {})}
                >
                  <Input
                    id={fieldId("name")}
                    value={draft.name}
                    maxLength={100}
                    autoComplete="off"
                    onChange={(event) => change({ name: event.target.value })}
                    onKeyDown={(event) => {
                      // Enter saves, as in any form; the Save is the header's.
                      // Not the Enter that ends an input method's composition.
                      if (
                        event.key !== "Enter" ||
                        isComposing(event.nativeEvent)
                      )
                        return;
                      event.preventDefault();
                      void save();
                    }}
                  />
                </Field>
                <Field
                  label={t("general.timeZone")}
                  description={t("general.timeZoneDescription")}
                  {...(errors.timeZone ? { error: errors.timeZone } : {})}
                >
                  <Combobox
                    id={fieldId("timeZone")}
                    options={zones}
                    value={draft.timeZone}
                    onValueChange={(value) => change({ timeZone: value })}
                    searchLabel={t("general.timeZoneSearch")}
                    emptyLabel={t("general.timeZoneEmpty")}
                  />
                </Field>
                <Field
                  label={t("general.screenLanguage")}
                  description={t("general.screenLanguageDescription")}
                >
                  <Select
                    id={fieldId("screenLocale")}
                    options={languageOptions}
                    value={draft.screenLocale ?? NONE}
                    onValueChange={(value) =>
                      change({ screenLocale: isLocale(value) ? value : null })
                    }
                  />
                </Field>
              </div>
            </Card>
            <Card title={t("currency.title")} headingLevel={2}>
              {conversion.enabled ? (
                <CurrencyField
                  id={fieldId("displayCurrency")}
                  value={draft.displayCurrency}
                  currencies={currencies}
                  source={conversion.source}
                  error={errors.displayCurrency}
                  onChange={(displayCurrency) => change({ displayCurrency })}
                />
              ) : (
                <p className="m-0 text-sm leading-5 text-ink-muted">
                  {t("currency.off")}
                </p>
              )}
            </Card>
          </form>
          {deletion ? (
            <DeleteWorkspaceCard
              workspaceId={workspace.id}
              name={stored.name}
              onlyWorkspace={deletion.onlyWorkspace}
              userId={deletion.userId}
            />
          ) : null}
        </div>
      </div>
    </>
  );
}

/** The code of a refusal the form finds before it sends (schema checks). */
function zodCode(error: ZodError): string | null {
  const field = error.issues[0]?.path[0];
  if (field === "timeZone") return "time_zone_unknown";
  if (field === "name") return "name_empty";
  return null;
}

/**
 * "Amounts in several currencies": per currency or converted into one,
 * with the hint and the link to the rates' source (a new tab) under it.
 */
function CurrencyField({
  id,
  value,
  currencies,
  source,
  error,
  onChange,
}: {
  id: string;
  value: string | null;
  currencies: readonly string[];
  source: { name: string; url: string };
  error: string | undefined;
  onChange: (value: string | null) => void;
}) {
  const t = useT("workspaceSettings.currency");
  const hintId = `${id}-hint`;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Field label={t("label")} {...(error ? { error } : {})}>
        <Select
          id={id}
          aria-describedby={hintId}
          options={[
            { value: NONE, label: t("perCurrency") },
            ...currencies.map((currency) => ({
              value: currency,
              label: t("convertedTo", { currency }),
            })),
          ]}
          value={value ?? NONE}
          onValueChange={(next) => onChange(next === NONE ? null : next)}
        />
      </Field>
      <p
        id={hintId}
        className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted"
      >
        {t.rich("hint", {
          source: (
            <a
              key="source"
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-small font-medium text-ink underline underline-offset-2 outline-none focus-visible:focus-ring"
            >
              {source.name}
            </a>
          ),
        })}
      </p>
    </div>
  );
}
