"use client";

import { LOCALE_NAMES, SUPPORTED_LOCALES, type Locale } from "@netrics/domain";
import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";

import { AUTO, useLanguageChoice } from "@/components/shell/language-setting";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * The Language card (spec "Account"; ADR 0016): "Automatic ({language})",
 * then each language in its own name. It saves when it changes, with the
 * account menu's own state and storage (useLanguageChoice and saveLanguage
 * in components/shell/language-setting.tsx: PATCH /v1/me, then the server
 * components render again in the new language), and says so in the
 * notice bar in the new language. A failed save puts the choice back and
 * is the field's error, worded by languageSaveFailure (never the
 * browser's own text).
 */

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
  const notify = useNotify();
  const { value, pending, error, choose } = useLanguageChoice(
    current,
    (chosen) =>
      notify({
        kind: "success",
        title: webTranslator(chosen ?? automatic, "account.language")("saved"),
      }),
  );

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
