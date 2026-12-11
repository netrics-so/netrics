"use client";
import { DATA_TYPES, type DataType, type Locale } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./step-state";

/** A cast step: the type a column becomes and how its text is read. */
export function CastStep({
  state: { toType, setToType, onError, setOnError, castRead, setCastRead },
  castReadable,
  locale,
  t,
}: {
  state: StepFormState;
  /** The column is text and the type is read from it (#958). */
  castReadable: boolean;
  locale: Locale;
  t: WebTranslator<"data">;
}) {
  return (
    <div className="data-form-grid">
      <label className="field">
        {t("type")}
        <select
          value={toType}
          onChange={(e) => setToType(e.target.value as DataType)}
        >
          {DATA_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`types.${type}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {t("onError")}
        <select
          value={onError}
          onChange={(e) => setOnError(e.target.value as typeof onError)}
        >
          <option value="reject">{t("reject")}</option>
          <option value="null">{t("useNull")}</option>
        </select>
      </label>
      {castReadable ? (
        <div className="field">
          <label className="check">
            <input
              type="checkbox"
              checked={!!castRead}
              onChange={(e) =>
                setCastRead(
                  e.target.checked
                    ? {
                        decimalSeparator: locale === "de" ? "," : ".",
                        dateOrder: "dmy",
                      }
                    : null,
                )
              }
            />
            {t("readValues")}
          </label>
          <p className="help">{t("readValuesHint")}</p>
        </div>
      ) : null}
      {castReadable && castRead ? (
        <>
          <label className="field">
            {t("decimalSeparator")}
            <select
              value={castRead.decimalSeparator ?? "."}
              onChange={(e) =>
                setCastRead({
                  ...castRead,
                  decimalSeparator: e.target.value as "." | ",",
                })
              }
            >
              <option value=".">{t("decimalPointOption")}</option>
              <option value=",">{t("decimalCommaOption")}</option>
            </select>
          </label>
          <label className="field">
            {t("dateOrder")}
            <select
              value={castRead.dateOrder ?? "dmy"}
              onChange={(e) =>
                setCastRead({
                  ...castRead,
                  dateOrder: e.target.value as "dmy" | "mdy",
                })
              }
            >
              <option value="dmy">{t("dayFirstOption")}</option>
              <option value="mdy">{t("monthFirstOption")}</option>
            </select>
          </label>
        </>
      ) : null}
    </div>
  );
}
