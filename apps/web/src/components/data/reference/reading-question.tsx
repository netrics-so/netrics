"use client";
import { useEffect, useRef } from "react";
import type { DataField, TextReading } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { useT } from "@/lib/i18n/client";
import type { ReadingQuestion as Question } from "./reference-question";

/**
 * Under a field: the question about values that read in two ways (1.234
 * is 1234 or 1.234), with one button per reading; once answered, which
 * reading is in use (as the user said, or as the column's other values
 * say) and a button to switch to the other. The answer's focus moves to
 * that switch, not to the page.
 */
export function ReadingQuestion({
  field,
  question,
  disabled,
  onAnswer,
}: {
  field: DataField;
  question: Question;
  disabled?: boolean;
  onAnswer: (reading: TextReading) => void;
}) {
  const t = useT("data");
  const { count, value, answers, answered, byValues } = question;
  const [inUse, other] = answers;
  const box = useRef<HTMLSpanElement>(null);
  const justAnswered = useRef(false);
  useEffect(() => {
    if (answered && justAnswered.current)
      box.current?.querySelector("button")?.focus();
    justAnswered.current = false;
  }, [answered]);
  return (
    <span
      ref={box}
      data-reading-question={field.id}
      className="flex flex-col items-start gap-2 pb-2"
    >
      <span>
        {answered
          ? t(
              byValues
                ? "referenceEditor.readingByValues"
                : "referenceEditor.readingInUse",
              { count, value, meaning: inUse.meaning },
            )
          : t("referenceEditor.readingQuestion", { count, value })}
      </span>
      <span className="flex flex-wrap gap-2">
        {answered ? (
          <Button
            variant="secondary"
            size="small"
            disabled={disabled}
            aria-label={t("referenceEditor.readingSwitchLabel", {
              field: field.name,
              value,
              meaning: other.meaning,
            })}
            onClick={() => onAnswer(other.reading)}
          >
            {t("referenceEditor.readingSwitch", { meaning: other.meaning })}
          </Button>
        ) : (
          answers.map((answer) => (
            <Button
              key={answer.meaning}
              variant="secondary"
              size="small"
              disabled={disabled}
              aria-label={t("referenceEditor.readingAnswer", {
                field: field.name,
                value,
                meaning: answer.meaning,
              })}
              onClick={() => {
                justAnswered.current = true;
                onAnswer(answer.reading);
              }}
            >
              {answer.meaning}
            </Button>
          ))
        )}
      </span>
    </span>
  );
}
