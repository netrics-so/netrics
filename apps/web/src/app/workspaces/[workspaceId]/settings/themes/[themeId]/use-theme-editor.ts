"use client";

import { useMemo, useRef, useState } from "react";

import type { WorkspaceTheme } from "@netrics/contracts";
import {
  BUILTIN_THEMES,
  THEME_COLOR_TOKENS,
  checkThemeContrast,
  type ContrastCheck,
  type ContrastLevel,
  type ThemeColorToken,
  type ThemeFontScale,
  type ThemeTokens,
} from "@netrics/domain";
import { isFullHex, parseHex } from "@netrics/ui/lib/hex-color";

import {
  goneBy,
  kept,
  SAVED,
  useSaveConflict,
} from "@/components/data/editor/use-save-conflict";
import { ApiError, apiErrorMessage, loadTheme, updateTheme } from "@/lib/api";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";

type Texts = Record<ThemeColorToken, string>;

/** What the editor holds: the name, the colours taken, the fields' text. */
export type ThemeDraft = {
  name: string;
  /** Every colour a whole valid one: what the preview draws. */
  tokens: ThemeTokens;
  /** Each colour field's text, also one that names no colour yet. */
  texts: Texts;
};

/** One text pair of the contrast table. */
export type ThemePair = {
  /** `{foreground}-{background}`, e.g. `text-surface`. */
  id: string;
  /** "Text on surface", in the reader's language. */
  label: string;
  /** Rounded down to two decimals. */
  ratio: number;
  /** At least 4.5:1 (AA). */
  passes: boolean;
  /** pass (AA), warn (below AA), fail (below 3:1: the server refuses). */
  level: ContrastLevel;
};

/** Field errors from the contrast check or the server. */
export type ThemeFieldErrors = {
  name?: string;
  tokens: Partial<Record<ThemeColorToken, string>>;
};

const textsOf = (tokens: ThemeTokens): Texts =>
  Object.fromEntries(
    THEME_COLOR_TOKENS.map((token) => [token, tokens[token]]),
  ) as Texts;

type EditorT = WebTranslator<"themes.editor">;
type TokensT = WebTranslator<"themes.tokens">;

/** "Text on surface"; German nouns keep their capital ("Text auf Fläche"). */
export function pairLabel(
  check: Pick<ContrastCheck, "foreground" | "background">,
  t: EditorT,
  tokens: TokensT,
): string {
  const background = tokens(`${check.background}.label`);
  return t("pair", {
    foreground: tokens(`${check.foreground}.label`),
    background: tokens.locale === "de" ? background : background.toLowerCase(),
  });
}

/** A ratio as the reader writes numbers: "4.62" or "4,62". */
export function ratioNumber(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(ratio);
}

/**
 * The theme editor's state (spec "Themes", Editor): the draft of a saved
 * theme, its contrast pairs, whether it differs from what is saved, why
 * Save cannot run, and Save, Reset to the base and Reload.
 *
 * - Each colour field's text is kept here (ColorField `text` with
 *   `onTextChange`): a text that names no colour keeps the last colour
 *   in `tokens` (the preview), blocks Save with its reason and counts as
 *   unsaved; nothing of it is sent.
 * - Unsaved is any difference from the saved theme: the name as it will
 *   be saved (trimmed), a colour taken or typed, the text size. A theme
 *   opened and not touched is clean.
 * - Save sends the version it was opened (or last saved, or reloaded)
 *   at, the trimmed name and the colours; an untouched colour goes back
 *   exactly as it came. One save at a time: a second call while one
 *   runs sends nothing. Afterwards the fields not changed meanwhile take
 *   what the server answered.
 * - A refusal lands where it belongs: a taken name at the name, a pair
 *   below 3:1 at its colours, a newer version as the save conflict's
 *   choice (`conflict`, #1207: the draft stays; "Load theirs" asks, then
 *   loads the server's version; "Save mine anyway" saves the draft
 *   naming the version there now, then `onSaved` as after a save),
 *   anything else as `error`.
 * - `reset` puts the base built-in's colours and text size back (unsaved
 *   until saved).
 */
export function useThemeEditor(
  workspaceId: string,
  theme: WorkspaceTheme,
  options: {
    /** "Save mine anyway" saved: what the page does after a save. */
    onSaved?: (theme: WorkspaceTheme) => void;
    /** The page's way back (All themes), offered when the theme is gone. */
    leave?: { label: string; onLeave: () => void };
  } = {},
) {
  const t = useT("themes.editor");
  const list = useT("themes.list");
  const tokenText = useT("themes.tokens");
  const conflictText = useT("data");
  const locale = useLocale();
  const [stored, setStored] = useState(theme);
  const [name, setNameState] = useState(theme.name);
  const [tokens, setTokens] = useState<ThemeTokens>(theme.tokens);
  const [texts, setTexts] = useState<Texts>(() => textsOf(theme.tokens));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ThemeFieldErrors>({
    tokens: {},
  });
  const busy = useRef(false);

  const checks = useMemo(() => checkThemeContrast(tokens), [tokens]);
  const pairs: ThemePair[] = checks.map((check) => ({
    id: `${check.foreground}-${check.background}`,
    label: pairLabel(check, t, tokenText),
    ratio: check.ratio,
    passes: check.level === "pass",
    level: check.level,
  }));
  const failing = pairs.filter((pair) => !pair.passes).length;
  const tooLow = checks.filter((check) => check.level === "fail");
  const belowAa = checks.filter((check) => check.level === "warn");

  // A colour of a pair below 3:1 says so at its field (the lowest pair
  // it is part of); the server's word wins until the field changes.
  const tokenErrors: ThemeFieldErrors["tokens"] = {};
  for (const token of THEME_COLOR_TOKENS) {
    const worst = tooLow
      .filter(
        (check) => check.foreground === token || check.background === token,
      )
      .sort((a, b) => a.ratio - b.ratio)[0];
    const message =
      serverErrors.tokens[token] ??
      (worst
        ? t("pairTooLow", {
            pair: pairLabel(worst, t, tokenText),
            ratio: ratioNumber(worst.ratio, locale),
          })
        : undefined);
    if (message) tokenErrors[token] = message;
  }
  const fieldErrors: ThemeFieldErrors = {
    ...(serverErrors.name ? { name: serverErrors.name } : {}),
    tokens: tokenErrors,
  };
  // A colour of a pair below AA (still saveable) says so at its field,
  // in place of its help text, unless it has an error.
  const fieldWarnings: Partial<Record<ThemeColorToken, string>> = {};
  for (const token of THEME_COLOR_TOKENS) {
    if (tokenErrors[token]) continue;
    const worst = belowAa
      .filter(
        (check) => check.foreground === token || check.background === token,
      )
      .sort((a, b) => a.ratio - b.ratio)[0];
    if (worst)
      fieldWarnings[token] = t("pairBelowAa", {
        pair: pairLabel(worst, t, tokenText),
        ratio: ratioNumber(worst.ratio, locale),
      });
  }

  const invalid = THEME_COLOR_TOKENS.some(
    (token) => parseHex(texts[token]) === null,
  );
  const dirty =
    name.trim() !== stored.name ||
    tokens.fontScale !== stored.tokens.fontScale ||
    THEME_COLOR_TOKENS.some(
      (token) =>
        tokens[token] !== stored.tokens[token] ||
        (texts[token] !== stored.tokens[token] &&
          parseHex(texts[token]) !== stored.tokens[token]),
    );
  const saveBlockedReason = invalid
    ? t("invalidColours")
    : name.trim() === ""
      ? list("nameRequired")
      : tooLow.length > 0
        ? t("raiseContrast")
        : null;

  function setName(next: string) {
    setNameState(next);
    setServerErrors(({ name: _dropped, ...rest }) => rest);
  }

  function clearTokenError(token: ThemeColorToken) {
    setServerErrors((current) => {
      if (!(token in current.tokens)) return current;
      const { [token]: _dropped, ...rest } = current.tokens;
      return { ...current, tokens: rest };
    });
  }

  /** A whole valid colour taken (`#rrggbb`): the preview draws it. */
  function setToken(token: ThemeColorToken, hex: string) {
    setTokens((current) => ({ ...current, [token]: hex }));
    // The field's text names it already, unless it was set from here.
    setTexts((current) =>
      parseHex(current[token]) === hex ? current : { ...current, [token]: hex },
    );
    clearTokenError(token);
  }

  /**
   * A field's text changed: `colour` is what it names, or null. Only a
   * whole six-digit colour is taken while typing, as ColorField takes it:
   * "#1a2" is on its way to "#1a2b3c", so the preview, the pairs and the
   * fields' messages keep the last colour; a short form arrives through
   * setToken once the field takes it (paste, leaving it, Enter).
   */
  function setText(
    token: ThemeColorToken,
    text: string,
    colour: string | null,
  ) {
    setTexts((current) => ({ ...current, [token]: text }));
    if (colour !== null && isFullHex(text))
      setTokens((current) => ({ ...current, [token]: colour }));
    clearTokenError(token);
  }

  function setTextSize(size: ThemeFontScale) {
    setTokens((current) => ({ ...current, fontScale: size }));
  }

  /** Puts a theme's colours and size into the draft, texts included. */
  function take(next: ThemeTokens) {
    setTokens(next);
    setTexts(textsOf(next));
    setServerErrors((current) => ({ ...current, tokens: {} }));
  }

  function reset() {
    take({ ...BUILTIN_THEMES[stored.base].tokens });
  }

  function replace(next: WorkspaceTheme) {
    setStored(next);
    setNameState(next.name);
    take(next.tokens);
    setServerErrors({ tokens: {} });
    setError(null);
  }

  // Someone else saved first (#1207). The choice is this theme's: the
  // theme the page shows is the key (a route to another theme mounts the
  // page anew; the key holds even if it did not).
  const conflict = useSaveConflict({
    key: theme.id,
    errorText: (cause) => apiErrorMessage(cause, locale),
    isGone: goneBy("theme_not_found"),
    leave: options.leave ?? { label: "", onLeave: () => {} },
    overwrite: async (signal) => {
      // Why a normal Save could not run either (a pair below 3:1).
      if (saveBlockedReason) return kept(saveBlockedReason);
      if (busy.current) return kept();
      busy.current = true;
      try {
        const { theme: current } = await loadTheme(workspaceId, stored.id);
        if (signal.aborted) return kept();
        const saved = await send(current.version);
        if (signal.aborted) return kept();
        options.onSaved?.(saved);
        return SAVED;
      } catch (cause) {
        // A refusal of a field (a taken name) goes to its field.
        if (placeRefusal(cause))
          return kept(conflictText("saveConflict.fixFirst"));
        throw cause;
      } finally {
        busy.current = false;
      }
    },
    load: async (signal) => {
      const { theme: theirs } = await loadTheme(workspaceId, stored.id);
      if (!signal.aborted) replace(theirs);
    },
  });

  /** A refusal of a field (name, a pair's colours) at its field: true. */
  function placeRefusal(cause: unknown): boolean {
    const code = cause instanceof ApiError ? cause.code : null;
    if (code === "theme_name_taken") {
      setServerErrors((current) => ({
        ...current,
        name: apiErrorMessage(cause, locale),
      }));
      return true;
    }
    if (
      code === "contrast_too_low" &&
      cause instanceof ApiError &&
      cause.details.contrast?.length
    ) {
      const next: ThemeFieldErrors["tokens"] = {};
      for (const pair of cause.details.contrast) {
        const message = t("pairTooLow", {
          pair: pairLabel(pair, t, tokenText),
          ratio: ratioNumber(pair.ratio, locale),
        });
        next[pair.foreground] ??= message;
        next[pair.background] ??= message;
      }
      setServerErrors((current) => ({ ...current, tokens: next }));
      return true;
    }
    return false;
  }

  async function save(): Promise<boolean> {
    if (busy.current || saveBlockedReason) return false;
    try {
      // While the conflict's choice is open, only its Banner overwrites.
      const outcome = await conflict.guard(async () => {
        busy.current = true;
        setError(null);
        try {
          await send(stored.version);
        } finally {
          busy.current = false;
        }
      });
      return outcome.status === "done";
    } catch (cause) {
      if (!placeRefusal(cause)) setError(apiErrorMessage(cause, locale));
      return false;
    }
  }

  /**
   * Sends the draft naming `version` (the one loaded, or the one there now
   * for "Save mine anyway"); the saved theme, or it rejects.
   */
  async function send(version: number): Promise<WorkspaceTheme> {
    setSaving(true);
    // The colour each field names; an untouched one exactly as it came.
    const sent: ThemeTokens = { ...tokens };
    for (const token of THEME_COLOR_TOKENS)
      if (texts[token] !== tokens[token])
        sent[token] = parseHex(texts[token]) ?? tokens[token];
    const body = { version, name: name.trim(), tokens: sent };
    try {
      const { theme: saved } = await updateTheme(workspaceId, stored.id, body);
      setStored(saved);
      setServerErrors({ tokens: {} });
      // What was not changed while the request ran takes the server's
      // answer (a trimmed name, a tidied colour).
      setNameState((current) =>
        current.trim() === body.name ? saved.name : current,
      );
      setTokens((current) => {
        const next = { ...current };
        for (const token of THEME_COLOR_TOKENS)
          if (current[token] === body.tokens[token])
            next[token] = saved.tokens[token];
        if (current.fontScale === body.tokens.fontScale)
          next.fontScale = saved.tokens.fontScale;
        return next;
      });
      setTexts((current) => {
        const next = { ...current };
        for (const token of THEME_COLOR_TOKENS)
          if (parseHex(current[token]) === body.tokens[token])
            next[token] = saved.tokens[token];
        return next;
      });
      return saved;
    } finally {
      setSaving(false);
    }
  }

  const draft: ThemeDraft = { name, tokens, texts };
  return {
    /** The theme as last saved (or loaded). */
    stored,
    draft,
    setName,
    setToken,
    setText,
    setTextSize,
    pairs,
    failing,
    /** Pairs below 3:1: Save is blocked until they are raised. */
    tooLow: tooLow.length,
    fieldErrors,
    fieldWarnings,
    dirty,
    saveBlockedReason,
    saving,
    /** Someone else saved first: the choice (#1207). */
    conflict,
    error,
    save,
    reset,
  };
}

export type ThemeEditorState = ReturnType<typeof useThemeEditor>;
