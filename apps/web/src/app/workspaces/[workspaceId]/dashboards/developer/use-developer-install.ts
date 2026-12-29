"use client";

import { useState } from "react";

import {
  DEVELOPER_TEMPLATE_CONNECTIONS_MAX,
  type DeveloperTemplateOptions,
} from "@netrics/contracts";

import {
  getDeveloperTemplateOptions,
  installDeveloperTemplate,
} from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import { readyIds, useTemplateInstall } from "@/lib/template-install";
import {
  templateInstallKey,
  type MadeInstall,
} from "@/lib/template-install-session";

/*
 * The Developer Portfolio install wizard's steps, state and request
 * (stage 3, plan Task 23; spec "Templates"), apart from its markup
 * (install-wizard.tsx).
 *
 * The step lives in the URL (`?step=`, packages/ui README "Wizard") and
 * never resolves ahead of what is filled in (Review Focus 4): the choices
 * live in memory, so a reload steps back to Sources (the leave guard asks
 * first while anything was changed).
 *
 * What both template wizards share (the sources' read, the session's
 * install, sending once, a refused source, the request id, Install
 * another) is lib/template-install's useTemplateInstall: a reload, a link
 * to an earlier step, Back from the new dashboard or a Leave while it was
 * on its way shows Done for the install (while the server still lists it
 * and its dashboard exists), never a fresh wizard that would make a
 * second portfolio; "Install another" on Done forgets it on purpose.
 */

export const DEVELOPER_INSTALL_STEPS = ["sources", "review", "done"] as const;
export type DeveloperInstallStep = (typeof DEVELOPER_INSTALL_STEPS)[number];

const isStep = (value: string | undefined): value is DeveloperInstallStep =>
  (DEVELOPER_INSTALL_STEPS as readonly (string | undefined)[]).includes(value);

/**
 * The step a URL opens: "done" for any step once installed (and only
 * then), never ahead of what is filled in; unknown → "sources".
 * `sources`: the ready sources chosen, once the Sources step was
 * confirmed in this visit within the limit (0 before).
 */
export function resolveDeveloperStep(
  param: string | undefined,
  state: { sources: number; installed: boolean },
): DeveloperInstallStep {
  if (state.installed) return "done";
  if (!isStep(param) || param === "sources" || state.sources === 0)
    return "sources";
  return "review";
}

/** A step's URL on the wizard's page. */
export function developerStepHref(
  base: string,
  step: DeveloperInstallStep,
): string {
  return `${base}?step=${step}`;
}

/**
 * Where an install the server refused belongs: a source it cannot use
 * (setup unfinished, deleted, not of the template's connectors) at the
 * sources. Null: any other failure, said on the review, choices kept.
 */
export function installErrorField(code: string): "sources" | null {
  switch (code) {
    case "connection_setup_pending":
    case "connection_not_found":
    case "developer_connector_required":
      return "sources";
    default:
      return null;
  }
}

/** What Done shows: the finished install. */
export type DeveloperInstallResult = MadeInstall;

/**
 * The session storage key of a workspace's Developer Portfolio install
 * (lib/template-install-session).
 */
export function storedInstallKey(workspaceId: string): string {
  return templateInstallKey("developer", workspaceId);
}

export type DeveloperConnection =
  DeveloperTemplateOptions["connections"][number];

export type DeveloperInstallInput = {
  workspaceId: string;
  /** The page's read of the sources; null: it failed, read here. */
  options: DeveloperTemplateOptions | null;
  /**
   * The member's active project: the dashboard, preparations and
   * measures start in it (#573).
   */
  projectId: string | null;
};

export function useDeveloperInstall(input: DeveloperInstallInput) {
  const { workspaceId, projectId } = input;
  const t = useT("developerInstall");
  const defaultName = useT("developerTemplate")("defaultName");

  const [name, setNameState] = useState(defaultName);
  const [selected, setSelected] = useState<string[]>(() =>
    readyIds(input.options),
  );
  const [confirmed, setConfirmed] = useState(false);

  const core = useTemplateInstall<DeveloperTemplateOptions, "sources">({
    template: "developer",
    workspaceId,
    options: input.options,
    readOptions: () => getDeveloperTemplateOptions(workspaceId),
    onFirstOptions: (value) => setSelected(readyIds(value)),
    errorField: installErrorField,
    sourcesField: "sources",
    fieldMessage: () => t("errors.sourceGone"),
    // Back to Sources: the choice there has to change first.
    dropUnusable: (usable) => {
      setConfirmed(false);
      setSelected((current) => current.filter((id) => usable.has(id)));
    },
    chosen: (): readonly DeveloperConnection[] => chosenConnections,
    messages: {
      sourceGone: t("errors.sourceGone"),
      sourceUnusable: (count, names) =>
        t("errors.sourceUnusable", { count, names }),
    },
  });
  const { options } = core;

  const connections = options?.connections ?? [];
  /** The chosen sources that are ready (what the install sends), in order. */
  const chosenConnections = connections.filter(
    (connection) =>
      !connection.setupPending && selected.includes(connection.id),
  );
  const chosen: ReadonlySet<string> = new Set(
    chosenConnections.map((connection) => connection.id),
  );
  const limitError =
    chosen.size > DEVELOPER_TEMPLATE_CONNECTIONS_MAX
      ? t("sources.tooMany", { max: DEVELOPER_TEMPLATE_CONNECTIONS_MAX })
      : null;
  /** What Create cannot be sent without (Review's "Before you create it"). */
  const missing: "name"[] = name.trim() ? [] : ["name"];

  function setName(value: string) {
    core.changed();
    setNameState(value);
  }
  /** Ticks or unticks a ready source; a source being set up stays out. */
  function toggle(id: string) {
    const connection = connections.find((entry) => entry.id === id);
    if (!connection || connection.setupPending) return;
    core.changed();
    setSelected((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id],
    );
  }
  /** Continue on Sources: true when a ready source and no more than the limit are chosen. */
  function confirmSources(): boolean {
    if (chosen.size === 0 || limitError) return false;
    setConfirmed(true);
    return true;
  }

  /** Sends the install once (useTemplateInstall); true once it is made. */
  const install = () =>
    core.install({
      name: name.trim(),
      send: async (requestId) => {
        const answer = await installDeveloperTemplate(workspaceId, {
          ...(projectId ? { projectId } : {}),
          requestId,
          name: name.trim(),
          connections: chosenConnections.map((connection) => connection.id),
          links: [],
        });
        return {
          dashboardId: answer.dashboardId,
          omitted: answer.omittedProjects ?? [],
        };
      },
    });

  /** "Install another": forgets the finished install, starts anew. */
  const startOver = () =>
    core.startOver(() => {
      setNameState(defaultName);
      setSelected(readyIds(options));
      setConfirmed(false);
    });

  return {
    options,
    optionsState: core.optionsState,
    reloadOptions: core.reloadOptions,
    name,
    setName,
    chosen,
    /** The chosen ready sources, in the options' order. */
    chosenConnections,
    toggle,
    limitError,
    confirmSources,
    /** For resolveDeveloperStep: chosen, once confirmed in this visit. */
    sources: confirmed && !limitError ? chosen.size : 0,
    missing,
    /** Changed and not installed: leaving asks. */
    dirty: core.dirty,
    submitting: core.submitting,
    error: core.error,
    /** Review offers a new setup (see useTemplateInstall). */
    reusedRequest: core.reusedRequest,
    /** A refused source, said at the sources. */
    fieldError: core.fieldError?.message ?? null,
    result: core.result,
    /** The session's install was looked for: the step can be shown. */
    checked: core.checked,
    install,
    startOver,
  };
}

export type DeveloperInstall = ReturnType<typeof useDeveloperInstall>;
