"use client";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { StepFormState } from "./step-state";

/** A replace step: the value replaced and its replacement. */
export function ReplaceStep({
  state: {
    from,
    setFrom,
    to,
    setTo,
    fromNull,
    setFromNull,
    toNull,
    setToNull,
    fieldErrors,
  },
  t,
}: {
  state: StepFormState;
  t: WebTranslator<"data">;
}) {
  const sides = [
    {
      key: "from",
      value: from,
      set: setFrom,
      empty: fromNull,
      setEmpty: setFromNull,
    },
    { key: "to", value: to, set: setTo, empty: toNull, setEmpty: setToNull },
  ] as const;
  return (
    <div className="grid min-w-0 gap-4 phone:grid-cols-2">
      {sides.map((side) => (
        // A group per side: its "Empty (null)" reads with the side's name.
        <div
          key={side.key}
          role="group"
          aria-label={t(side.key)}
          className="flex min-w-0 flex-col gap-1"
        >
          <Field label={t(side.key)} error={fieldErrors[side.key]}>
            <Input
              value={side.value}
              disabled={side.empty}
              autoComplete="off"
              onChange={(event) => side.set(event.target.value)}
            />
          </Field>
          <Checkbox
            label={t("nullValue")}
            checked={side.empty}
            onCheckedChange={side.setEmpty}
          />
        </div>
      ))}
    </div>
  );
}
