"use client";

import { useEffect, useRef, useState } from "react";

import {
  isLocale,
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  type Locale,
} from "@netrics/domain";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ApiError, apiErrorMessage, setMyLocale } from "@/lib/api";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The user's language (ADR 0016) in the account menu, the same setting
 * as on the Account page: Auto (the installation's default, else the
 * browser) or a language, each named in itself. Saving re-renders the
 * server components, so the page, the menu included, switches at once.
 */

export const AUTO = "auto";

/**
 * What a failed save says, in `uiLocale`: the API's refusal in its own
 * words (apiErrorMessage), a request that never arrived as "Could not
 * reach netrics" (the browser's TypeError), anything else as the general
 * failure. Never the browser's or the runtime's own text.
 */
export function languageSaveFailure(cause: unknown, uiLocale: Locale): string {
  if (cause instanceof ApiError) return apiErrorMessage(cause, uiLocale);
  if (cause instanceof TypeError)
    return webTranslator(uiLocale, "authErrors")("network");
  return webTranslator(uiLocale, "apiErrors")("generic");
}

/**
 * Stores the user's language (null: Auto) and re-renders the server
 * components in it (`refresh`). Null when it worked, else the error to
 * show, in `uiLocale` (the account menu, the Account page, the command
 * palette).
 */
export async function saveLanguage(
  next: Locale | null,
  refresh: () => void,
  uiLocale: Locale,
): Promise<string | null> {
  try {
    await setMyLocale(next);
    refresh();
    return null;
  } catch (cause) {
    return languageSaveFailure(cause, uiLocale);
  }
}

/**
 * The language control's state, shared by the account menu's setting and
 * the Account page's card: the shown value (AUTO or a language), which
 * follows the stored setting; `choose` saves at once, puts the choice back
 * and sets `error` when it fails, and does nothing while a save runs or
 * for the value already shown. `onSaved` gets the stored value after a
 * save that worked.
 */
export function useLanguageChoice(
  language: Locale | null,
  onSaved?: (next: Locale | null) => void,
): {
  value: string;
  pending: boolean;
  error: string | null;
  choose(next: string): Promise<void>;
} {
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const [value, setValue] = useState<string>(language ?? AUTO);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    setValue(language ?? AUTO);
  }, [language]);

  async function choose(next: string) {
    if (busy.current || next === value) return;
    busy.current = true;
    const previous = value;
    const chosen = isLocale(next) ? next : null;
    setValue(next);
    setPending(true);
    setError(null);
    const failure = await saveLanguage(chosen, () => refreshRoute(), locale);
    if (failure !== null) {
      setValue(previous);
      setError(failure);
    } else {
      onSaved?.(chosen);
    }
    busy.current = false;
    setPending(false);
  }

  return { value, pending, error, choose };
}

export function LanguageSetting({
  language,
}: {
  /** The stored setting; null is Auto. */
  language: Locale | null;
}) {
  const t = useT("shell.account");
  const { value, error, choose } = useLanguageChoice(language);

  return (
    <SegmentedControl
      label={t("language")}
      value={value}
      onValueChange={(next) => void choose(next)}
      options={[
        { value: AUTO, label: t("languageAuto") },
        ...SUPPORTED_LOCALES.map((code) => ({
          value: code,
          label: LOCALE_NAMES[code],
        })),
      ]}
      error={error ?? undefined}
      className="w-full [&>[data-slot=segmented-control]]:w-full"
    />
  );
}
