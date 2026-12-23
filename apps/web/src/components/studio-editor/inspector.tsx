"use client";

import { useState } from "react";

import type { DashboardSettings } from "@netrics/contracts";
import {
  SLIDE_SECONDS,
  checkAccentContrast,
  isHexColor,
  type Locale,
  type ThemeTokens,
} from "@netrics/domain";

import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { builtinThemeName } from "@/lib/theme-name";
import { ProjectSelect } from "@/components/project-select";
import { CatalogLoadError } from "./context/studio-context";

import {
  type StudioAction,
  type StudioDocument,
  type StudioProblem,
} from "@/lib/studio-document";

import { ImagePicker } from "./image-picker";
import type { PickableImage, StudioThemes } from "./studio-types";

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
) {
  const t = webTranslator(locale, "studio.settings");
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

function Problems({ problems }: { problems: StudioProblem[] }) {
  const t = useT("studio.settings");
  if (problems.length === 0) return null;
  return (
    <ul className="inspector-problems" aria-label={t("problems")}>
      {problems.map((problem, index) => (
        <li key={index}>{problem.message}</li>
      ))}
    </ul>
  );
}

/** Dashboard settings: shown when no widget is selected. */
export function DashboardSettingsPanel({
  document,
  themes,
  baseTokens,
  projects,
  images,
  problems,
  themesHref,
  dispatch,
  onUploadImage,
}: {
  document: StudioDocument;
  themes: StudioThemes;
  /** The chosen theme's tokens before the brand accent. */
  baseTokens: ThemeTokens;
  /**
   * The workspace's projects; null when they could not be loaded: the
   * field then shows only the current project, with the load error.
   */
  projects: Array<{
    id: string;
    name: string;
    archivedAt: string | null;
  }> | null;
  images: PickableImage[];
  problems: StudioProblem[];
  themesHref: string;
  dispatch: (action: StudioAction) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
}) {
  const locale = useLocale();
  const t = useT("studio.settings");
  const states = useT("studio.states");
  const { settings } = document;
  const update = (patch: Partial<DashboardSettings>) =>
    dispatch({ type: "updateSettings", patch });
  // The text field may hold an unfinished colour; the document only a valid one.
  const [accentText, setAccentText] = useState(settings.accentColor ?? "");
  const [accentFor, setAccentFor] = useState(settings.accentColor);
  if (accentFor !== settings.accentColor) {
    setAccentFor(settings.accentColor);
    setAccentText(settings.accentColor ?? "");
  }
  const hint = settings.accentColor
    ? accentHint(settings.accentColor, baseTokens, locale)
    : null;

  return (
    <section
      className="inspector-section"
      aria-labelledby="inspector-dashboard"
    >
      <h2 id="inspector-dashboard">{t("title")}</h2>
      <Problems problems={problems} />
      <div className="field">
        <label htmlFor="dashboard-name">{t("name")}</label>
        <input
          id="dashboard-name"
          type="text"
          value={document.name}
          maxLength={100}
          required
          onChange={(event) =>
            dispatch({ type: "rename", name: event.target.value })
          }
        />
      </div>
      <ProjectSelect
        id="dashboard-project"
        projects={
          projects ??
          (document.projectId
            ? [
                {
                  id: document.projectId,
                  name: states("currentProject"),
                  archivedAt: null,
                },
              ]
            : [])
        }
        value={document.projectId}
        disabled={projects === null}
        onChange={(projectId) => dispatch({ type: "setProject", projectId })}
      />
      <CatalogLoadError catalog="projects" />

      <fieldset>
        <legend>{t("look")}</legend>
        <div className="field">
          <label htmlFor="dashboard-theme">{t("theme")}</label>
          <select
            id="dashboard-theme"
            value={themeChoice(settings)}
            onChange={(event) => update(parseThemeChoice(event.target.value))}
          >
            <optgroup label={t("builtIn")}>
              {themes.builtins.map((theme) => (
                <option key={theme.key} value={`builtin:${theme.key}`}>
                  {builtinThemeName(theme.key, locale)}
                </option>
              ))}
            </optgroup>
            {themes.custom.length > 0 ? (
              <optgroup label={t("custom")}>
                {themes.custom.map((theme) => (
                  <option key={theme.id} value={`custom:${theme.id}`}>
                    {theme.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
          <p className="help">
            <a href={themesHref}>{t("editThemes")}</a>
          </p>
        </div>
        <div className="field">
          <label className="check">
            <input
              type="checkbox"
              checked={settings.accentColor !== null}
              onChange={(event) =>
                update({
                  accentColor: event.target.checked ? baseTokens.accent : null,
                })
              }
            />
            {t("accent")}
          </label>
          {settings.accentColor !== null ? (
            <div className="accent-row">
              <input
                type="color"
                aria-label={t("accentPicker")}
                value={settings.accentColor}
                onChange={(event) =>
                  update({ accentColor: event.target.value.toLowerCase() })
                }
              />
              <input
                type="text"
                aria-label={t("accentHex")}
                aria-describedby="accent-hint"
                value={accentText}
                maxLength={7}
                spellCheck={false}
                onChange={(event) => {
                  const value = event.target.value.trim();
                  setAccentText(value);
                  if (isHexColor(value.toLowerCase())) {
                    update({ accentColor: value.toLowerCase() });
                  }
                }}
              />
            </div>
          ) : null}
          {hint ? (
            <p
              id="accent-hint"
              className={`help contrast-${hint.level}`}
              role={hint.level === "fail" ? "alert" : undefined}
            >
              {hint.text}
            </p>
          ) : null}
        </div>
        <ImagePicker
          id="dashboard-logo"
          label={t("logo")}
          noneLabel={t("noLogo")}
          images={images}
          value={settings.logoImageId}
          onChange={(logoImageId) => update({ logoImageId })}
          onUpload={onUploadImage}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={settings.showHeader}
            onChange={(event) => update({ showHeader: event.target.checked })}
          />
          {t("header")}
        </label>
      </fieldset>

      <fieldset>
        <legend>{t("rotation")}</legend>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.autoAdvance}
            onChange={(event) => update({ autoAdvance: event.target.checked })}
          />
          {t("advance")}
        </label>
        {!settings.autoAdvance ? (
          <p className="help">{t("firstOnly")}</p>
        ) : null}
        <div className="field">
          <label htmlFor="dashboard-duration">{t("duration")}</label>
          <input
            id="dashboard-duration"
            type="number"
            inputMode="numeric"
            min={SLIDE_SECONDS.min}
            max={SLIDE_SECONDS.max}
            value={
              Number.isNaN(settings.defaultSlideSeconds)
                ? ""
                : settings.defaultSlideSeconds
            }
            onChange={(event) =>
              update({
                defaultSlideSeconds: Math.round(Number(event.target.value)),
              })
            }
          />
        </div>
        <div className="field">
          <label htmlFor="dashboard-transition">{t("transition")}</label>
          <select
            id="dashboard-transition"
            value={settings.transition}
            onChange={(event) =>
              update({
                transition: event.target
                  .value as DashboardSettings["transition"],
              })
            }
          >
            <option value="fade">{t("fade")}</option>
            <option value="none">{t("noTransition")}</option>
          </select>
        </div>
      </fieldset>
    </section>
  );
}

export { WidgetPanel } from "./widget-panel";
