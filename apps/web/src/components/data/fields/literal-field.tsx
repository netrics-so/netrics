"use client";
import { useId } from "react";
import type { DataLiteral, DataType } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Actions } from "@netrics/ui/components/actions";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  literalEdit,
  literalFromInput,
  literalInputText,
} from "@/lib/literal-input";
import {
  listItemsText,
  listLiteral,
  literalInputMode,
  literalInputType,
  literalTextInvalid,
} from "../lib/builder-logic";
import { literalProblem, useShowIncomplete } from "./incomplete";
import { useListKeys, useRemoveFocus } from "./removable";

import { useLiteralText } from "../lib/use-literal-text";

export { emptyLiteral } from "../lib/builder-logic";

/**
 * A typed input for one literal: date, datetime (UTC), number, switch or
 * text. A value that does not read as its type is an error tied to it.
 */
export function LiteralField({
  label,
  type,
  literal,
  onChange,
  currency = false,
  invalid = false,
}: {
  label: string;
  type: DataType;
  literal: DataLiteral | undefined;
  onChange: (literal: DataLiteral) => void;
  /** Offer a currency code next to a decimal value. */
  currency?: boolean;
  invalid?: boolean;
}) {
  const t = useT("data"),
    locale = useLocale();
  const [[text = "", code = ""], setText] = useLiteralText(literal, (l) => [
    // A stored literal of another type (an integer in a decimal column)
    // still shows its value; the caller picks a type that can read it.
    l ? literalInputText(l, locale) : "",
    l?.currency ?? "",
  ]);
  const emit = (nextText: string, nextCode: string) => {
    const next = literalEdit(type, nextText, nextCode, locale, literal);
    setText([nextText, nextCode], next);
    onChange(next);
  };
  const bad = literalTextInvalid(type, text, locale);
  // After an apply found the rows incomplete, an empty value says so.
  const empty = useShowIncomplete() && text.trim() === "";
  if (type === "boolean") {
    const on = literal?.value === true;
    return (
      <Switch
        label={label}
        description={t(on ? "builder.true" : "builder.false")}
        checked={on}
        onCheckedChange={(next) => emit(next ? "true" : "false", "")}
        {...(invalid ? { "aria-invalid": true } : {})}
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-3">
      <Field
        label={label}
        className="min-w-40 flex-1"
        {...(bad
          ? { error: literalProblem(type, t) }
          : empty
            ? { error: t("stepForm.required") }
            : type === "timestamp"
              ? { description: t("builder.utc") }
              : {})}
      >
        <Input
          type={literalInputType(type)}
          step={type === "timestamp" ? 1 : undefined}
          inputMode={literalInputMode(type)}
          autoComplete="off"
          value={text}
          aria-invalid={invalid || undefined}
          onChange={(e) => emit(e.target.value, code)}
        />
      </Field>
      {currency && type === "decimal" ? (
        <Field label={t("builder.currency")} className="w-28">
          <Input
            maxLength={3}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => emit(text, e.target.value.toUpperCase())}
          />
        </Field>
      ) : null}
    </div>
  );
}

/** The value list of an `in` comparison: one typed input per item. */
export function ListField({
  label,
  type,
  literal,
  onChange,
  invalid = false,
}: {
  label: string;
  type: DataType;
  literal: DataLiteral | undefined;
  onChange: (literal: DataLiteral) => void;
  invalid?: boolean;
}) {
  const t = useT("data"),
    locale = useLocale(),
    id = useId();
  const [items, setItems] = useLiteralText(literal, (l) =>
    listItemsText(l, type, locale),
  );
  const keys = useListKeys(items.length);
  const focus = useRemoveFocus();
  const emit = (next: string[]) => {
    const list = listLiteral(type, next, locale);
    setItems(next, list);
    onChange(list);
  };
  const set = (index: number, value: string) =>
    emit(items.map((v, i) => (i === index ? value : v)));
  return (
    <FieldGroup label={label}>
      <div className="flex min-w-0 flex-col gap-2">
        {items.map((item, index) => {
          const name = label + " " + (index + 1);
          return (
            <div
              className="flex min-w-0 items-center gap-2"
              key={keys.keys[index]}
            >
              <div className="min-w-0 flex-1">
                {type === "boolean" ? (
                  <Select
                    aria-label={name}
                    aria-invalid={invalid || undefined}
                    value={item || null}
                    placeholder={t("choose")}
                    options={[
                      { value: "true", label: t("builder.true") },
                      { value: "false", label: t("builder.false") },
                    ]}
                    onValueChange={(value) => set(index, value)}
                  />
                ) : (
                  <Input
                    id={index === 0 ? id : undefined}
                    aria-label={name}
                    type={literalInputType(type)}
                    step={type === "timestamp" ? 1 : undefined}
                    autoComplete="off"
                    value={item}
                    aria-invalid={
                      invalid ||
                      (item !== "" && !literalFromInput(type, item, locale)) ||
                      undefined
                    }
                    onChange={(e) => set(index, e.target.value)}
                  />
                )}
              </div>
              {items.length > 1 ? (
                <Actions>
                  <Button
                    {...focus.removeProps}
                    variant="ghost"
                    size="small"
                    icon="trash"
                    aria-label={t("builder.removeValue", { number: index + 1 })}
                    onClick={() => {
                      keys.removed(index);
                      focus.removing(index);
                      emit(items.filter((_, i) => i !== index));
                    }}
                  >
                    {t("builder.remove")}
                  </Button>
                </Actions>
              ) : null}
            </div>
          );
        })}
        <Actions>
          <Button
            {...focus.addProps}
            variant="secondary"
            size="small"
            icon="plus"
            onClick={() => {
              keys.added();
              emit([...items, ""]);
            }}
          >
            {t("builder.addValue")}
          </Button>
        </Actions>
      </div>
    </FieldGroup>
  );
}
