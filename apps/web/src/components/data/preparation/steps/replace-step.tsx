"use client";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./step-state";

/** A replace step: the value replaced and its replacement. */
export function ReplaceStep({
  state: { from, setFrom, to, setTo, fromNull, setFromNull, toNull, setToNull },
  t,
}: {
  state: StepFormState;
  t: WebTranslator<"data">;
}) {
  return (
    <div className="data-form-grid">
      {(["from", "to"] as const).map((side) => (
        <div className="field" key={side}>
          <label>
            {t(side)}
            <input
              value={side === "from" ? from : to}
              disabled={side === "from" ? fromNull : toNull}
              onChange={(e) =>
                side === "from"
                  ? setFrom(e.target.value)
                  : setTo(e.target.value)
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={side === "from" ? fromNull : toNull}
              onChange={(e) =>
                side === "from"
                  ? setFromNull(e.target.checked)
                  : setToNull(e.target.checked)
              }
            />
            {t("nullValue")}
          </label>
        </div>
      ))}
    </div>
  );
}
