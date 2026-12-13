"use client";
import type { ColumnInference, DataType, TextReading } from "@netrics/domain";
import { cn } from "@netrics/ui/lib/cn";
import { useT } from "@/lib/i18n/client";

/**
 * What type inference found for a column (#958): how sure it is, what it
 * assumed, and why a column stayed text or does not read as the chosen
 * type. Rows count from 1.
 */
export function InferenceHint({
  id,
  inference,
  type,
  reading,
  assumed,
  failure,
  asksReading,
}: {
  /** For the type control's aria-describedby. */
  id?: string;
  inference: ColumnInference;
  /** The type chosen now. */
  type: DataType;
  /** How the chosen type reads the values, when it is not the detected one. */
  reading?: TextReading | undefined;
  assumed?: boolean | undefined;
  failure?: { index: number; value: string } | undefined;
  /**
   * The host asks which reading is meant where values fit two (the
   * reference editor), instead of reading them by the language's.
   */
  asksReading?: boolean | undefined;
}) {
  const t = useT("data");
  const lines: string[] = [];
  const typeName = (value: DataType) => t(`types.${value}`);
  if (type !== inference.type)
    lines.push(t("inference.detectedType", { type: typeName(inference.type) }));
  if (failure)
    lines.push(
      t("inference.failure", {
        row: failure.index + 1,
        value: failure.value,
        type: typeName(type),
      }),
    );
  else if (type === inference.type) {
    if (inference.confidence === "empty") lines.push(t("inference.empty"));
    else if (type === "string" && inference.ambiguousDates)
      lines.push(
        t(
          asksReading
            ? "inference.ambiguousDatesAsk"
            : "inference.ambiguousDates",
        ),
      );
    else if (type === "string" && inference.nearMiss)
      lines.push(
        t("inference.nearMiss", {
          row: inference.nearMiss.index + 1,
          value: inference.nearMiss.value,
          type: typeName(inference.nearMiss.type),
        }),
      );
    else {
      lines.push(
        t(
          inference.confidence === "assumed"
            ? "inference.assumed"
            : "inference.detected",
          { count: inference.values },
        ),
      );
      // How the values were read, whether the data or the language decided.
      lines.push(...readingText(inference.written));
      for (const assumption of inference.assumptions)
        if (assumption === "boolean_digits")
          lines.push(t("inference.booleanDigits"));
        else if (assumption === "time_zone")
          lines.push(t("inference.timeZone"));
    }
  } else if (type !== "string" && type !== "json" && reading && assumed) {
    lines.push(
      ...readingText(
        type === "date" || type === "timestamp"
          ? { dateOrder: reading.dateOrder ?? "dmy" }
          : { decimalSeparator: reading.decimalSeparator ?? "." },
      ),
    );
  }
  function readingText(by: TextReading): string[] {
    return [
      ...(by.decimalSeparator
        ? [
            t(
              by.decimalSeparator === ","
                ? "inference.decimalComma"
                : "inference.decimalPoint",
            ),
          ]
        : []),
      ...(by.dateOrder
        ? [
            t(
              by.dateOrder === "mdy"
                ? "inference.monthFirst"
                : "inference.dayFirst",
            ),
          ]
        : []),
    ];
  }
  if (!lines.length) return null;
  return (
    <p
      id={id}
      data-slot="inference-hint"
      data-confidence={failure ? "failed" : inference.confidence}
      data-invalid={failure ? true : undefined}
      className={cn(
        "m-0 text-[13px] leading-5 break-words",
        failure ? "text-bad" : "text-ink-muted",
      )}
    >
      {lines.join(" ")}
    </p>
  );
}
