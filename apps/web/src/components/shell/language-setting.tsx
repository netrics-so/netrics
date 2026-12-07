"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import {
  isLocale,
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  type Locale,
} from "@netrics/domain";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";

import { apiErrorMessage, setMyLocale } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The user's language (ADR 0016) in the account menu, the same setting
 * as on the Account page: Auto (the installation's default, else the
 * browser) or a language, each named in itself. Saving re-renders the
 * server components, so the page, the menu included, switches at once.
 */

const AUTO = "auto";

export function LanguageSetting({
  language,
}: {
  /** The stored setting; null is Auto. */
  language: Locale | null;
}) {
  const t = useT("shell.account");
  const locale = useLocale();
  const router = useRouter();
  const [value, setValue] = useState<string>(language ?? AUTO);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setValue(language ?? AUTO);
  }, [language]);

  async function choose(next: string) {
    if (pending || next === value) return;
    const previous = value;
    setValue(next);
    setPending(true);
    setError(null);
    try {
      await setMyLocale(isLocale(next) ? next : null);
      router.refresh();
    } catch (cause) {
      setValue(previous);
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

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
