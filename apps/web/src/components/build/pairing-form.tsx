"use client";

import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import { FormFailure } from "@/components/form-flyout";
import { useT } from "@/lib/i18n/client";

import type { Pairing } from "./use-pairing";

/*
 * The pairing form (spec "Pair a screen"), in the Screens flyout and on
 * /devices/approve: Code (the `code` Input, grouped as the TV shows it,
 * with the closed "No code yet?" under it: where a screen shows one),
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

/** Nothing to subscribe to: the page's address does not change its host. */
const noChanges = () => () => {};

/**
 * The host the browser shows for this app ("app.netrics.so",
 * "localhost:3000"), where a browser on a TV opens /kiosk: the address
 * the person is using, as the request's host was on the old welcome page.
 * Empty during the server render and hydration; the "No code yet?" text
 * is closed until then.
 */
function useAppHost(): string {
  return useSyncExternalStore(
    noChanges,
    () => window.location.host,
    () => "",
  );
}

/** The format of a pairing code, as the TV shows it. */
const CODE_PLACEHOLDER = "XXXX-XXXX";

export function PairingForm({
  id,
  pairing,
  dashboards,
  workspaces,
  workspaceId,
  workspaceName,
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
  /**
   * The workspace that gets the screen, said in words above the button
   * whatever the select shows (device-code phishing: spec "Pair a
   * screen").
   */
  workspaceName: string;
  onWorkspaceChange?: (id: string) => void;
  /** The Code field takes the focus as the form mounts ("Pair another"). */
  autoFocusCode?: boolean;
  onSubmit: () => void;
}) {
  const t = useT("devices.pairing");
  const codeInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const { submitting, codeError, dashboardError, nameError, error } = pairing;
  const host = useAppHost();

  // A Pair screen that came back with a problem at a field (or was
  // refused before a request): the focus goes there, the Code first. Any
  // other failure is told at the top of the form, which takes the focus
  // (FormFailure). Not when the lookup finds a wrong code while the
  // person types.
  const showId = `${useId()}show`;
  const [attempt, setAttempt] = useState(0);
  const focusPending = useRef<Element | null | false>(false);
  useEffect(() => {
    if (focusPending.current === false || submitting) return;
    const had = focusPending.current;
    focusPending.current = false;
    if (codeError) codeInput.current?.focus();
    else if (nameError) nameInput.current?.focus();
    else if (dashboardError)
      // The Combobox enables its trigger a moment after the form: a
      // task later, unless the person has moved on meanwhile.
      window.setTimeout(() => {
        const active = document.activeElement;
        if (active === null || active === document.body || active === had)
          document.getElementById(showId)?.focus();
      }, 0);
  }, [attempt, submitting, codeError, nameError, dashboardError, showId]);

  // A code that came with the link (nobody typed it) and that the lookup
  // rejects: the Code field takes the focus, while nothing else has it.
  const typed = useRef(false);
  useEffect(() => {
    if (!codeError || typed.current) return;
    const active = document.activeElement;
    if (active === null || active === document.body) codeInput.current?.focus();
  }, [codeError]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    focusPending.current = document.activeElement;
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
      <FormFailure title={error} attempt={attempt} />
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
          onChange={(event) => {
            typed.current = true;
            pairing.setCode(event.target.value);
          }}
        />
      </Field>
      {/* Where a screen shows its code (spec "The first run, as one
          path"): the TV app, or a browser at this app's /kiosk. */}
      <Disclosure label={t("noCode")}>
        <p className="m-0">{t("noCodeText", { host })}</p>
      </Disclosure>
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
          id={showId}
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
          onFocus={(event) =>
            pairing.setNameFocused(true, event.currentTarget.value)
          }
          onBlur={(event) =>
            pairing.setNameFocused(false, event.currentTarget.value)
          }
          onChange={(event) => pairing.setName(event.target.value)}
        />
      </Field>
      {/* Always in sight above the button: where the screen goes, and
          the one check against a screen someone else holds up. */}
      <div className="flex min-w-0 flex-col gap-1 text-[13px] leading-5 break-words text-ink-muted">
        <p className="m-0">{t("target", { workspace: workspaceName })}</p>
        <p className="m-0">{t("caution")}</p>
      </div>
    </form>
  );
}
