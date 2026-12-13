"use client";
import type { DataField, TextReading } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { useT } from "@/lib/i18n/client";
import type { ReadingQuestion as Question } from "./reference-question";

/**
 * Under a field: the question about values that read in two ways (1.234
 * is 1234 or 1.234), with one button per reading; once answered, which
 * reading is in use and a button to switch to the other.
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
  const { count, value, answers, answered } = question;
  const [inUse, other] = answers;
  return (
    <span
      data-reading-question={field.id}
      className="flex flex-col items-start gap-2 pb-2"
    >
      <span>
        {answered
          ? t("referenceEditor.readingInUse", {
              count,
              value,
              meaning: inUse.meaning,
            })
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
              onClick={() => onAnswer(answer.reading)}
            >
              {answer.meaning}
            </Button>
          ))
        )}
      </span>
    </span>
  );
}
