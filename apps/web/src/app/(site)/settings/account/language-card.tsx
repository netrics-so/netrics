"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  isLocale,
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  type Locale,
} from "@netrics/domain";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";

import { ApiError, apiErrorMessage, setMyLocale } from "@/lib/api";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * The Language card (spec "Account"; ADR 0016): "Automatic ({language})",
 * then each language in its own name. It saves when it changes, as the
 * account menu's control does (the same storage, setMyLocale: PATCH
 * /v1/me, then the server components render again in the new language),
 * and says so in the notice bar in the new language. A failed save puts
 * the choice back and is the field's error, in the language the page is
 * in: the API's refusal in its words, a request that did not arrive as
 * "Could not reach netrics" (never the browser's own English).
 */

const AUTO = "auto";

export function LanguageCard({
  current,
  automatic,
}: {
  /** The stored setting; null is Automatic. */
  current: Locale | null;
  /** The language Automatic resolves to for this request. */
  automatic: Locale;
}) {
  const t = useT("account.language");
  const errors = useT("authErrors");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const [value, setValue] = useState<string>(current ?? AUTO);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    setValue(current ?? AUTO);
  }, [current]);

  async function choose(next: string) {
    if (busy.current || next === value) return;
    busy.current = true;
    const previous = value;
    const chosen = isLocale(next) ? next : null;
    setValue(next);
    setPending(true);
    setError(null);
    let failure: string | null = null;
    try {
      await setMyLocale(chosen);
      router.refresh();
    } catch (cause) {
      failure =
        cause instanceof ApiError
          ? apiErrorMessage(cause, locale)
          : errors("network");
    }
    if (failure !== null) {
      setValue(previous);
      setError(failure);
    } else {
      notify({
        kind: "success",
        title: webTranslator(chosen ?? automatic, "account.language")("saved"),
      });
    }
    busy.current = false;
    setPending(false);
  }

  return (
    <Card title={t("title")}>
      <Field
        label={t("label")}
        labelHidden
        description={t("hint")}
        {...(error !== null ? { error } : {})}
      >
        <Select
          id="account-language"
          options={[
            {
              value: AUTO,
              label: t("automatic", { language: LOCALE_NAMES[automatic] }),
            },
            ...SUPPORTED_LOCALES.map((code) => ({
              value: code,
              label: LOCALE_NAMES[code],
            })),
          ]}
          value={value}
          disabled={pending}
          onValueChange={(next) => void choose(String(next))}
        />
      </Field>
    </Card>
  );
}
