"use client";

import { ColorField } from "@netrics/ui/components/color-field";
import { Field } from "@netrics/ui/components/field";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { TextLink } from "@netrics/ui/components/text-link";
import Link from "next/link";
import type { ReactElement } from "react";

import type { DashboardSettings } from "@netrics/contracts";
import {
  SLIDE_SECONDS,
  checkAccentContrast,
  type BuiltinThemeKey,
  type Locale,
  type ThemeTokens,
} from "@netrics/domain";

import { themesHref } from "@/lib/build-links";
import { webTranslator, type WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { projectChoices } from "@/lib/project-scope";
import { typedStep } from "@/lib/studio-document";
import { builtinThemeName } from "@/lib/theme-name";

import { useStudio } from "../context/studio-context";
import {
  catalogList,
  type StudioProject,
} from "../context/use-studio-catalogs";
import { heldNumber, useHeld } from "../session/use-held";
import type { StudioThemes } from "../shared/studio-types";
import { useListLoadError } from "../shared/use-option-list";
import { ImageField } from "./image-field";
import { StudioProblems } from "./studio-problems";

/*
 * The slide inspector's Dashboard tab (spec "The slide inspector",
 * "Dashboard tab"; web UI redesign, stage 5): the dashboard's
 * problems at the top while it has any; its Name (required: an empty
 * name is an unfinished text, so Save refuses it) and Project ("No
 * project", the projects, an archived current one named so; when the
 * list failed to load, only the current project and the load error);
 * "Look": Theme (built-in and custom groups; a deleted custom theme
 * shown as unavailable and kept), Edit themes, Accent (the theme's when
 * empty, the contrast hint of #1327 in its warning or error wording, and
 * "Use the theme's accent"), Logo, Show header; "Rotation": Advance
 * automatically, Default duration, Transition.
 */

type TabWords = WebTranslator<"studio.dashboardTab">;

/** The select value of a dashboard's theme: "builtin:<key>" or "custom:<id>". */
export function themeChoice(
  settings: Pick<DashboardSettings, "themeBuiltin" | "themeId">,
): string {
  return settings.themeId
    ? `custom:${settings.themeId}`
    : `builtin:${settings.themeBuiltin ?? "netrics_dark"}`;
}

function parseThemeChoice(
  value: string,
): Pick<DashboardSettings, "themeBuiltin" | "themeId"> {
  const [kind, id] = value.split(":") as [string, string];
  return kind === "custom"
    ? { themeBuiltin: null, themeId: id }
    : { themeBuiltin: id, themeId: null };
}

/** What a brand accent's contrast means for TVs, as the inspector says it. */
export function accentHint(
  accent: string,
  tokens: ThemeTokens,
  locale: Locale,
): { level: "pass" | "warn" | "fail"; text: string } {
  const t = webTranslator(locale, "studio.dashboardTab");
  const check = checkAccentContrast(accent, tokens);
  const ratio = `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(check.ratio)}:1`;
  switch (check.level) {
    case "fail":
      return { level: check.level, text: t("contrastFail", { ratio }) };
    case "warn":
      return { level: check.level, text: t("contrastWarn", { ratio }) };
    default:
      return { level: check.level, text: t("contrastOk", { ratio }) };
  }
}

/**
 * The theme's options: the built-in ones, then the custom ones, each
 * under its group; a custom theme the dashboard names but the workspace
 * no longer has, kept and named as unavailable.
 */
export function themeOptions(
  themes: StudioThemes,
  current: string,
  locale: Locale,
  t: TabWords,
): SelectOption[] {
  const options: SelectOption[] = [
    ...themes.builtins.map((theme) => ({
      value: `builtin:${theme.key}`,
      label: builtinThemeName(theme.key, locale),
      group: t("builtIn"),
    })),
    ...themes.custom.map((theme) => ({
      value: `custom:${theme.id}`,
      label: theme.name,
      group: t("custom"),
    })),
  ];
  if (!options.some((option) => option.value === current))
    options.push(
      current.startsWith("custom:")
        ? { value: current, label: t("themeUnavailable"), group: t("custom") }
        : {
            value: current,
            label: builtinThemeName(
              current.slice("builtin:".length) as BuiltinThemeKey,
              locale,
            ),
            group: t("builtIn"),
          },
    );
  return options;
}

/**
 * The Project field's options (#573): "No project", the projects that
 * are not archived, and the current one even when it is, named so.
 */
export function projectOptions(
  projects: readonly StudioProject[],
  value: string | null,
  t: TabWords,
): SelectOption[] {
  return [
    { value: "", label: t("noProject") },
    ...projectChoices(projects, value).map((project) => ({
      value: project.id,
      label:
        project.archivedAt === null
          ? project.name
          : t("archived", { name: project.name }),
    })),
  ];
}

const NAME_ID = "inspector-dashboard-name";
const ACCENT_ID = "inspector-dashboard-accent";
const DURATION_ID = "inspector-dashboard-duration";

export function DashboardTab({
  removed,
}: {
  /** The inspector's removal notice (the logo's Remove offers Undo). */
  removed?: (input: { text: string }) => void;
} = {}): ReactElement {
  const t = useT("studio.dashboardTab");
  const session = useT("studio.session");
  const inspector = useT("studio.inspector");
  const locale = useLocale();
  const { workspaceId, catalogs } = useStudio();
  const { draft, baseTheme, projects, problems, dispatch } = useStudio();
  const { settings } = draft;
  const update = (patch: Partial<DashboardSettings>) =>
    dispatch({ type: "updateSettings", patch });
  // Typed (or picked by dragging): its changes join one undo step while
  // it goes on (#1466).
  const type = (patch: Partial<DashboardSettings>) =>
    dispatch({ type: "updateSettings", patch, step: "typing" });
  const own = problems.filter((problem) => problem.slideId === null);
  // An emptied Name is held: the draft keeps the last one and Save waits.
  const name = useHeld({
    key: "field:dashboard:name",
    value: draft.name,
    at: {
      widgetId: null,
      slideId: null,
      tab: "dashboard",
      fieldId: NAME_ID,
      label: t("name"),
    },
    parse: (text) =>
      text.trim() === ""
        ? { ok: false, issue: t("nameMissing") }
        : { ok: true, value: text },
  });
  // A colour not yet a colour is held; the field keeps its own text.
  const accent = useHeld({
    key: "field:dashboard:accent",
    value: settings.accentColor,
    at: {
      widgetId: null,
      slideId: null,
      tab: "dashboard",
      fieldId: ACCENT_ID,
      label: t("accent"),
    },
    parse: (_text, colour: string | null) =>
      colour === null
        ? { ok: false, issue: null }
        : { ok: true, value: colour },
  });

  // When the projects could not be read: the current one only, and the
  // load error with Try again on the field.
  const projectList: StudioProject[] =
    projects ??
    (draft.projectId
      ? [{ id: draft.projectId, name: t("currentProject"), archivedAt: null }]
      : []);
  const projectsLoadError = useListLoadError({
    projects: catalogList(catalogs.projects),
  });

  const theme = themeChoice(settings);
  const themeGone = !themeOptionsHave(catalogs.themes, theme);
  const hint = settings.accentColor
    ? accentHint(settings.accentColor, baseTheme.tokens, locale)
    : null;
  // A whole number outside 5 to 3,600 goes into the draft as before: the
  // dashboard's problem says so and Save refuses it. Only a text that is
  // no number is held as unfinished; an emptied one says what to enter.
  const duration = useHeld({
    key: "field:dashboard:duration",
    value: settings.defaultSlideSeconds,
    at: {
      widgetId: null,
      slideId: null,
      tab: "dashboard",
      fieldId: DURATION_ID,
      label: t("duration"),
    },
    parse: (text, parsed: number | null) =>
      text.trim() === ""
        ? { ok: false, issue: t("durationMissing") }
        : /^\d+$/.test(text.trim())
          ? { ok: true, value: Number(text.trim()) }
          : heldNumber()(text, parsed),
  });

  return (
    <>
      {own.length > 0 ? (
        <StudioProblems problems={own} title={session("problems")} />
      ) : null}
      <Field label={t("name")} {...(name.issue ? { error: name.issue } : {})}>
        <Input
          id={NAME_ID}
          value={name.text}
          maxLength={100}
          required
          onChange={(event) => {
            const text = event.target.value;
            const read = name.onTextChange(text);
            if (read.ok)
              dispatch({ type: "rename", name: read.value, step: "typing" });
          }}
        />
      </Field>
      <Field label={t("project")}>
        <Select
          value={draft.projectId ?? ""}
          options={projectOptions(projectList, draft.projectId, t)}
          onValueChange={(value) =>
            dispatch({ type: "setProject", projectId: value || null })
          }
          {...(projectsLoadError ? { loadError: projectsLoadError } : {})}
        />
      </Field>
      <InspectorSection title={t("look")}>
        <Field
          label={t("theme")}
          {...(themeGone ? { description: t("themeUnavailableHint") } : {})}
          actions={
            <TextLink size="small" asChild>
              <Link href={themesHref(workspaceId)}>{t("editThemes")}</Link>
            </TextLink>
          }
          actionsAfterControl
        >
          <Select
            value={theme}
            options={themeOptions(catalogs.themes, theme, locale, t)}
            onValueChange={(value) => update(parseThemeChoice(value))}
          />
        </Field>
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <ColorField
              id={ACCENT_ID}
              label={t("accent")}
              value={settings.accentColor ?? baseTheme.tokens.accent}
              pickerLabel={t("accentPicker")}
              invalidLabel={t("accentInvalid")}
              {...(hint === null
                ? { description: t("accentTheme") }
                : hint.level === "fail"
                  ? { error: hint.text }
                  : hint.level === "warn"
                    ? { warning: hint.text }
                    : { description: hint.text })}
              // A typed hex, and the picker's colours while it is open,
              // join; closing the picker on a colour ends that pick.
              onValueChange={(accentColor) => type({ accentColor })}
              onPickCommitted={() => dispatch({ type: "endTyping" })}
              onTextChange={accent.onTextChange}
            />
          </div>
          {settings.accentColor !== null ? (
            // In line with the swatch and its text, below the label row.
            <div className="mt-7 shrink-0">
              <IconButton
                variant="ghost"
                icon="reset"
                label={t("useThemeAccent")}
                onClick={() => {
                  update({ accentColor: null });
                  // The button goes: the focus to the accent's own text.
                  document.getElementById(ACCENT_ID)?.focus();
                }}
              />
            </div>
          ) : null}
        </div>
        <ImageField
          label={t("logo")}
          value={settings.logoImageId}
          allowNone
          {...(removed ? { removed } : {})}
          onChange={(logoImageId) => update({ logoImageId })}
        />
        <Switch
          label={t("header")}
          description={t("headerHelp")}
          checked={settings.showHeader}
          onCheckedChange={(showHeader) => update({ showHeader })}
        />
      </InspectorSection>
      <InspectorSection title={t("rotation")}>
        <Switch
          label={t("advance")}
          description={t("advanceHelp")}
          checked={settings.autoAdvance}
          onCheckedChange={(autoAdvance) => update({ autoAdvance })}
        />
        <Field label={t("duration")}>
          <NumberField
            id={DURATION_ID}
            value={
              Number.isNaN(settings.defaultSlideSeconds)
                ? null
                : settings.defaultSlideSeconds
            }
            min={SLIDE_SECONDS.min}
            max={SLIDE_SECONDS.max}
            step={1}
            unit={t("seconds")}
            text={duration.text}
            onTextChange={(text, parsed) => {
              // A number the field takes reaches the draft through
              // onValueChange; a whole number it does not take, here.
              const read = duration.onTextChange(text, parsed);
              if (read.ok && read.value !== null && parsed === null)
                type({ defaultSlideSeconds: read.value });
            }}
            onValueChange={(seconds, how) => {
              // Emptied: held as unfinished above; the draft keeps its own.
              // Typed digits join; each step (the arrows, +, −) is its own.
              if (seconds !== null)
                dispatch({
                  type: "updateSettings",
                  patch: { defaultSlideSeconds: seconds },
                  ...(typedStep(how) ? { step: "typing" as const } : {}),
                });
            }}
            labels={{
              increment: inspector("increase"),
              decrement: inspector("decrease"),
            }}
          />
        </Field>
        <SegmentedControl
          label={t("transition")}
          value={settings.transition}
          options={[
            { value: "fade", label: t("fade") },
            { value: "none", label: t("none") },
          ]}
          onValueChange={(transition) =>
            update({
              transition: transition as DashboardSettings["transition"],
            })
          }
        />
      </InspectorSection>
    </>
  );
}

/** Whether the workspace still has the theme the dashboard names. */
function themeOptionsHave(themes: StudioThemes, choice: string): boolean {
  return (
    !choice.startsWith("custom:") ||
    themes.custom.some((theme) => `custom:${theme.id}` === choice)
  );
}
