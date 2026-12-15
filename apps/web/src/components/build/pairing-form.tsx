"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { useT } from "@/lib/i18n/client";

import type { Pairing } from "./use-pairing";

/*
 * The pairing form (spec "Pair a screen"), in the Screens flyout and on
 * /devices/approve: Code (the `code` Input, grouped as the TV shows it),
 * Workspace (only when the person can pair in more than one), Show (the
 * dashboard Combobox, "No dashboard" allowed) and Name (suggested by the
 * code's platform). The buttons are the caller's (a flyout's footer, a
 * card's), tied to it by `id`. A failed Pair screen puts the focus on the
 * first field it names; any other failure is the form's alert, and every
 * field keeps what was in it (usePairing).
 */

/** The Show choice "No dashboard" (dashboard ids are UUIDs). */
export const NO_DASHBOARD = "none";

/**
 * The Show field's options: the dashboards given (the workspace's
 * pickable ones: its active project's and unassigned, #573), then "No
 * dashboard".
 */
export function pairingDashboardOptions(
  dashboards: ReadonlyArray<{ id: string; name: string }>,
  noDashboardLabel: string,
): ComboboxOption[] {
  return [
    ...dashboards.map((dashboard) => ({
      value: dashboard.id,
      label: dashboard.name,
    })),
    { value: NO_DASHBOARD, label: noDashboardLabel },
  ];
}

/** The format of a pairing code, as the TV shows it. */
const CODE_PLACEHOLDER = "XXXX-XXXX";

export function PairingForm({
  id,
  pairing,
  dashboards,
  workspaces,
  workspaceId,
  onWorkspaceChange,
  autoFocusCode = false,
  onSubmit,
}: {
  /** The form's id, for the submit button outside it. */
  id: string;
  pairing: Pairing;
  /** The dashboards the screen may show (the workspace's pickable ones). */
  dashboards: ReadonlyArray<{ id: string; name: string }>;
  /** Where the person may pair; the select shows with more than one. */
  workspaces?: ReadonlyArray<{ id: string; name: string }>;
  workspaceId: string;
  onWorkspaceChange?: (id: string) => void;
  /** The Code field takes the focus as the form mounts ("Pair another"). */
  autoFocusCode?: boolean;
  onSubmit: () => void;
}) {
  const t = useT("devices.pairing");
  const codeInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const { submitting, codeError, dashboardError, nameError, error } = pairing;

  // A Pair screen that came back with a problem at a field (or was
  // refused before a request): the focus goes there, the Code first. Not
  // when the lookup finds a wrong code while the person types elsewhere.
  const [attempt, setAttempt] = useState(0);
  const focusPending = useRef(false);
  useEffect(() => {
    if (!focusPending.current || submitting) return;
    focusPending.current = false;
    if (codeError) codeInput.current?.focus();
    else if (nameError) nameInput.current?.focus();
  }, [attempt, submitting, codeError, nameError]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    focusPending.current = true;
    setAttempt((count) => count + 1);
    onSubmit();
  }

  return (
    <form
      id={id}
      className="flex min-w-0 flex-col gap-5"
      onSubmit={submit}
      noValidate
    >
      <Field label={t("code")} {...(codeError ? { error: codeError } : {})}>
        <Input
          ref={codeInput}
          variant="code"
          autoFocus={autoFocusCode}
          // Room for a pasted code with spaces; it is cut to eight.
          maxLength={20}
          placeholder={CODE_PLACEHOLDER}
          value={pairing.code}
          disabled={submitting}
          onChange={(event) => pairing.setCode(event.target.value)}
        />
      </Field>
      {workspaces && workspaces.length > 1 && onWorkspaceChange ? (
        <Field label={t("workspace")}>
          <Select
            options={workspaces.map((workspace) => ({
              value: workspace.id,
              label: workspace.name,
            }))}
            value={workspaceId}
            onValueChange={onWorkspaceChange}
            disabled={submitting}
          />
        </Field>
      ) : null}
      <Field
        label={t("show")}
        {...(dashboardError ? { error: dashboardError } : {})}
      >
        <Combobox
          options={pairingDashboardOptions(dashboards, t("noDashboard"))}
          value={pairing.dashboardId ?? NO_DASHBOARD}
          onValueChange={(value) =>
            pairing.setDashboardId(
              value === null || value === NO_DASHBOARD ? null : value,
            )
          }
          searchLabel={t("searchDashboards")}
          emptyLabel={t("noDashboardMatches")}
          unavailableLabel={t("dashboardGone")}
          disabled={submitting}
        />
      </Field>
      <Field
        label={t("name")}
        description={t("nameDescription")}
        {...(nameError ? { error: nameError } : {})}
      >
        <Input
          ref={nameInput}
          autoComplete="off"
          maxLength={100}
          value={pairing.name}
          {...(pairing.suggestedName
            ? { placeholder: pairing.suggestedName }
            : {})}
          disabled={submitting}
          onChange={(event) => pairing.setName(event.target.value)}
        />
      </Field>
      {error ? <Banner tone="error" role="alert" title={error} /> : null}
    </form>
  );
}
