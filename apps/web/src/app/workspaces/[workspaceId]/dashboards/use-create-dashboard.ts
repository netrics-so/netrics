"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  CreateDashboardRequest,
  DashboardTemplateOptionsResponse,
  WorkspaceImage,
} from "@netrics/contracts";
import {
  BUILTIN_THEMES,
  DEFAULT_THEME_KEY,
  checkAccentContrast,
  type ScreenFormat,
} from "@netrics/domain";

import {
  ApiError,
  apiErrorMessage,
  createDashboard,
  createDashboardFromTemplate,
  fetchResourceIcon,
  getDashboardTemplates,
} from "@/lib/api";
import type { NewDashboardChoice } from "@/lib/build-links";
import { brandAccent } from "@/lib/dominant-color";
import { useLocale, useT } from "@/lib/i18n/client";
import { READ_TIMEOUT_MS, readIconPixels } from "@/lib/icon-pixels";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { inProject } from "@/lib/project-scope";

/*
 * "New dashboard" without its markup (spec "Create dashboard"): the
 * requests, the icon fetch and the accent reading of the old
 * create-dashboard-form.tsx, moved unchanged, and what the flyout reads
 * from them.
 *
 * - Blank, or a template (ADR 0015 section 9, #226). Templates are built
 *   on the server; what they can be built from (the Overview's sources,
 *   the Brand's apps and sites) is read once per opening. The Brand
 *   template's icon is fetched by the server too, and its accent is the
 *   icon's dominant colour made readable on the default theme, or the
 *   theme's own accent. An accent nobody chose and none read sends
 *   nothing: the server then uses the theme's (no colour is invented
 *   here and stored as the person's choice).
 * - A new dashboard starts in the active project (#573).
 * - `busyReason` says why Create cannot run now (the icon or its colour
 *   is being read, the sources are loading or failed, there is no source,
 *   no app chosen, an accent that is not a colour or too hard to read).
 * - Errors land where they belong: a name that is empty after trimming or
 *   too long at the name (`nameError`, nothing sent); a template that can
 *   no longer be built (`none_connected`, `resource_not_found`,
 *   `template_unsupported`) at the template choice (`templateError`, and
 *   what it can be built from is read again); anything else in `error`
 *   (the flyout's banner). Every input stays.
 * - `dirty` once anything beyond the opening choice was typed or chosen
 *   (the Start with choice alone is not; a name typed and cleared is
 *   not), and clean again once created.
 * - `submit` sends once (a second call while one runs returns null) and
 *   answers the new dashboard's id. After a create it stays busy while
 *   the caller navigates, released when the browser restores the page
 *   from its back/forward cache or after NAVIGATION_GIVE_UP_MS. Once the
 *   request succeeded, `created` names the dashboard and submit sends
 *   nothing more: the same input never makes a second one.
 */

type BrandResource =
  DashboardTemplateOptionsResponse["brand"]["resources"][number];

/** New dashboards start on the default theme; the accent is checked on it. */
const SURFACE = BUILTIN_THEMES[DEFAULT_THEME_KEY].tokens.surface;
const THEME_ACCENT = BUILTIN_THEMES[DEFAULT_THEME_KEY].tokens.accent;

/** The longest name the API takes. */
const NAME_MAX = 100;

/** A colour typed out in full: the short form is still on its way. */
const FULL_HEX = /^#?[0-9a-f]{6}$/i;

/** Errors of a template that can no longer be built: the choice's. */
const TEMPLATE_ERRORS = new Set([
  "none_connected",
  "resource_not_found",
  "template_unsupported",
]);

/** The Combobox value of a Brand resource. */
export function resourceKey(resource: {
  connectionId: string;
  resourceId: string;
}): string {
  return `${resource.connectionId}|${resource.resourceId}`;
}

/** A blank dashboard, in the active project when there is one (#573). */
export function blankDashboardRequest(
  name: string,
  format: ScreenFormat,
  projectId: string | null,
): CreateDashboardRequest {
  return inProject(
    { name, ...(format === "16x9" ? {} : { primaryFormat: format }) },
    projectId,
  );
}

export type CreateDashboardTemplates =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | {
      state: "ready";
      /** The connections an Overview reads; empty: it cannot be made. */
      sources: string[];
      /** What a Brand dashboard can be made for. */
      resources: BrandResource[];
    };

export type CreatedDashboard = { id: string; name: string };

export type IconState = "idle" | "loading" | "ready" | "missing" | "slow";

export type AccentState = "fromIcon" | "chosen" | "tooLow" | "theme";

export type CreateDashboard = {
  choice: NewDashboardChoice;
  setChoice(choice: NewDashboardChoice): void;
  /** A blank dashboard's primary format (ADR 0017); templates are 16:9. */
  format: ScreenFormat;
  setFormat(format: ScreenFormat): void;
  name: string;
  setName(name: string): void;
  /** The Brand's app or site (`resourceKey`), "" for none. */
  target: string;
  setTarget(key: string): void;
  /** What the templates can be built from, read once per opening. */
  templates: CreateDashboardTemplates;
  retryTemplates(): void;
  /** The chosen app's icon, once fetched. */
  icon: WorkspaceImage | null;
  /**
   * The chosen app's icon: none chosen, being fetched, fetched, none to
   * be had, or given up after READ_TIMEOUT_MS (the theme accent then).
   */
  iconState: IconState;
  /** True when the chosen app has no icon (or it could not be fetched). */
  iconMissing: boolean;
  /** The icon's colour is being read. */
  readingColour: boolean;
  /** The accent reads (3:1 or more) but is below AA (4.5:1). */
  accentBelowAa: boolean;
  /** The accent shown: chosen, read from the icon, or the theme's. */
  accent: string;
  /** A colour taken (the ColorField's onValueChange). */
  setAccent(hex: string): void;
  /** The accent field's text, kept here for the ColorField's `text`. */
  accentText: string;
  /** Every change of that text, with the colour it names or null. */
  setAccentText(text: string, value: string | null): void;
  /** What the accent is; null while no app is chosen or it is read. */
  accentState: AccentState | null;
  /** The accent's contrast on the theme's surface, e.g. 4.2. */
  accentRatio: number | null;
  /** Why Create is disabled; null when it may run. */
  busyReason: string | null;
  dirty: boolean;
  submitting: boolean;
  /** A failure for the banner. */
  error: string | null;
  /** A failure of the name. */
  nameError: string | null;
  /** A failure of the template chosen (its choice or its app). */
  templateError: string | null;
  /** The new dashboard's id, or null when nothing was created. */
  submit(): Promise<string | null>;
  /**
   * The dashboard made, once the request succeeded: from then on submit
   * sends nothing, and the form is clean. Shown when the way to it was
   * released (the navigation gave up, or the page came back from the
   * back/forward cache).
   */
  created: CreatedDashboard | null;
};

export function useCreateDashboard(input: {
  workspaceId: string;
  projectId: string | null;
  initial: NewDashboardChoice;
}): CreateDashboard {
  const { workspaceId, projectId } = input;
  const locale = useLocale();
  const t = useT("createDashboard");
  const [choice, setChoiceState] = useState<NewDashboardChoice>(input.initial);
  const [format, setFormat] = useState<ScreenFormat>("16x9");
  const [name, setNameState] = useState("");
  const [templates, setTemplates] = useState<CreateDashboardTemplates>({
    state: "loading",
  });
  const [reading, setReading] = useState(0);
  const [target, setTargetState] = useState("");
  const [icon, setIcon] = useState<WorkspaceImage | null>(null);
  const [iconState, setIconState] = useState<IconState>("idle");
  // The accent read from the icon (null: none, the theme's), the one the
  // person chose (null: none), and the field's text.
  const [readAccent, setReadAccent] = useState<string | null>(null);
  const [ownAccent, setOwnAccent] = useState<string | null>(null);
  const [accentText, setAccentTextState] = useState(THEME_ACCENT);
  const [accentTextNames, setAccentTextNames] = useState(true);
  // Reading the icon's colour; Create waits for it (#248).
  const [readingAccent, setReadingAccent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  // The dashboard made: never made twice from the same input.
  const [created, setCreated] = useState<CreatedDashboard | null>(null);
  const createdRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const busy = useRef(false);

  // What the templates can be built from, once per opening (and again
  // after a retry, or when the server said the chosen one is gone).
  useEffect(() => {
    let cancelled = false;
    getDashboardTemplates(workspaceId)
      .then((loaded) => {
        if (cancelled) return;
        setTemplates({
          state: "ready",
          sources: loaded.overview.sources.map(
            (source) => source.connectionName,
          ),
          resources: loaded.brand.resources,
        });
      })
      .catch((cause: unknown) => {
        if (!cancelled)
          setTemplates({
            state: "failed",
            message: apiErrorMessage(cause, locale),
          });
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, locale, reading]);
  const retryTemplates = useCallback(() => {
    setTemplates({ state: "loading" });
    setReading((n) => n + 1);
  }, []);

  const resources = useMemo(
    () => (templates.state === "ready" ? templates.resources : []),
    [templates],
  );
  const selected: BrandResource | undefined = resources.find(
    (entry) => resourceKey(entry) === target,
  );
  const selectedKey = selected ? resourceKey(selected) : null;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // The chosen app's icon and the accent read from it.
  useEffect(() => {
    const chosen = selectedRef.current;
    setIcon(null);
    setReadAccent(null);
    setOwnAccent(null);
    setAccentTextState(THEME_ACCENT);
    setAccentTextNames(true);
    setReadingAccent(false);
    if (!chosen) {
      setIconState("idle");
      return;
    }
    if (!chosen.iconSupported) {
      setIconState("missing");
      return;
    }
    let cancelled = false;
    setIconState("loading");
    // The icon may take as long as its colour may (READ_TIMEOUT_MS): a
    // request that hangs gives way to the theme accent, and Create is
    // free again. A late answer is ignored.
    const giveUpIcon = setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      setIconState("slow");
    }, READ_TIMEOUT_MS);
    fetchResourceIcon(workspaceId, chosen.connectionId, chosen.resourceId)
      .then(async ({ image }) => {
        clearTimeout(giveUpIcon);
        if (cancelled) return;
        setIcon(image);
        setIconState("ready");
        setReadingAccent(true);
        // Always settles (null after a timeout): the theme accent then.
        const pixels = await readIconPixels(image.url);
        if (cancelled) return;
        const read = pixels ? brandAccent(pixels, SURFACE) : null;
        setReadAccent(read);
        setAccentTextState(read ?? THEME_ACCENT);
        setReadingAccent(false);
      })
      .catch(() => {
        clearTimeout(giveUpIcon);
        if (!cancelled) {
          setIconState("missing");
          setReadingAccent(false);
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(giveUpIcon);
    };
  }, [selectedKey, workspaceId]);

  const accent = ownAccent ?? readAccent ?? THEME_ACCENT;
  const contrast = selected
    ? checkAccentContrast(accent, { surface: SURFACE })
    : null;
  const accentState: AccentState | null =
    !selected || iconState === "loading" || readingAccent || !contrast
      ? null
      : contrast.level === "fail"
        ? "tooLow"
        : ownAccent !== null
          ? "chosen"
          : readAccent !== null
            ? "fromIcon"
            : "theme";

  const templateReason =
    templates.state === "loading"
      ? t("reasons.loading")
      : templates.state === "failed"
        ? t("reasons.loadFailed")
        : null;
  const busyReason =
    choice === "blank"
      ? null
      : (templateReason ??
        (choice === "overview"
          ? templates.state === "ready" && templates.sources.length === 0
            ? t("reasons.noSource")
            : null
          : !selected
            ? t("reasons.chooseApp")
            : iconState === "loading"
              ? t("reasons.fetchingIcon")
              : readingAccent
                ? t("reasons.readingColour")
                : !accentTextNames
                  ? t("reasons.accentInvalid")
                  : contrast?.level === "fail"
                    ? t("reasons.tooLow")
                    : null));

  const dirty =
    !done &&
    (name.trim() !== "" ||
      (choice === "blank" && format !== "16x9") ||
      (choice === "brand" && (target !== "" || ownAccent !== null)));

  const setChoice = useCallback((next: NewDashboardChoice) => {
    setChoiceState(next);
    setError(null);
    setTemplateError(null);
  }, []);
  const setName = useCallback((next: string) => {
    setNameState(next);
    setNameError(null);
  }, []);
  const setTarget = useCallback(
    (key: string) => {
      const next = resources.find((entry) => resourceKey(entry) === key);
      // The app's name fills the name while it is empty or still the
      // name of the app chosen before; a name of one's own stays.
      setNameState((current) =>
        current.trim() === "" || current === selectedRef.current?.name
          ? (next?.name ?? current)
          : current,
      );
      setTargetState(key);
      setTemplateError(null);
      setError(null);
    },
    [resources],
  );
  const setAccent = useCallback((hex: string) => {
    setOwnAccent(hex.toLowerCase());
    setAccentTextState(hex.toLowerCase());
    setAccentTextNames(true);
  }, []);
  const setAccentText = useCallback(
    (text: string, value: string | null) => {
      setAccentTextState(text);
      setAccentTextNames(value !== null);
      // Six digits typed are a colour; "#abc" is on its way to six (the
      // field gives the short form once it is left or Enter is pressed).
      // The field's echo of the colour shown is no choice of one's own.
      if (value !== null && FULL_HEX.test(text.trim()) && value !== accent)
        setOwnAccent(value);
    },
    [accent],
  );

  // Busy until the page has left: released when the browser restores
  // this page from its back/forward cache, or when the navigation never
  // lands.
  const giveUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useCallback(() => {
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = null;
    busy.current = false;
    setSubmitting(false);
  }, []);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) release();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      if (giveUp.current) clearTimeout(giveUp.current);
    };
  }, [release]);

  async function submit(): Promise<string | null> {
    if (busy.current || createdRef.current) return null;
    const trimmed = name.trim();
    if (choice === "blank" && trimmed === "") {
      setNameError(t("nameRequired"));
      return null;
    }
    if (trimmed.length > NAME_MAX) {
      setNameError(t("nameTooLong"));
      return null;
    }
    if (busyReason !== null) return null;
    busy.current = true;
    setSubmitting(true);
    setError(null);
    setNameError(null);
    setTemplateError(null);
    try {
      const { dashboard } =
        choice === "blank"
          ? await createDashboard(
              workspaceId,
              blankDashboardRequest(trimmed, format, projectId),
            )
          : choice === "overview"
            ? await createDashboardFromTemplate(
                workspaceId,
                inProject(
                  {
                    template: "overview" as const,
                    ...(trimmed ? { name: trimmed } : {}),
                  },
                  projectId,
                ),
              )
            : await createDashboardFromTemplate(
                workspaceId,
                inProject(
                  {
                    template: "brand" as const,
                    connectionId: selected!.connectionId,
                    resourceId: selected!.resourceId,
                    ...(trimmed ? { name: trimmed } : {}),
                    accentColor: ownAccent ?? readAccent,
                    logoImageId: icon?.id ?? null,
                  },
                  projectId,
                ),
              );
      // Clean, and busy while the caller navigates.
      setDone(true);
      createdRef.current = true;
      setCreated({ id: dashboard.id, name: dashboard.name });
      giveUp.current = setTimeout(release, NAVIGATION_GIVE_UP_MS);
      return dashboard.id;
    } catch (cause) {
      busy.current = false;
      setSubmitting(false);
      const message = apiErrorMessage(cause, locale);
      if (cause instanceof ApiError && TEMPLATE_ERRORS.has(cause.code)) {
        setTemplateError(message);
        // What it can be built from has changed: read it again.
        setReading((n) => n + 1);
      } else setError(message);
      return null;
    }
  }

  return {
    choice,
    setChoice,
    format,
    setFormat,
    name,
    setName,
    target,
    setTarget,
    templates,
    retryTemplates,
    icon,
    iconState,
    iconMissing: iconState === "missing",
    readingColour: readingAccent,
    accentBelowAa: contrast?.level === "warn",
    accent,
    setAccent,
    accentText,
    setAccentText,
    accentState,
    accentRatio: contrast?.ratio ?? null,
    busyReason,
    dirty,
    submitting,
    error,
    nameError,
    templateError,
    submit,
    created,
  };
}
