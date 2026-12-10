"use client";
import { useId, useState } from "react";
import type { DataLiteral, DataType } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { Switch } from "@netrics/ui/components/switch";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  listFromInput,
  literalEdit,
  literalFromInput,
  literalInputText,
} from "@/lib/literal-input";

// The legacy LiteralField stays for the legacy ExpressionEditor.
export { emptyLiteral } from "../literal-field";

/**
 * Local input text that follows the literal: when the literal changes from
 * outside (another column, a reset), the text is read from it again.
 */
function useLiteralText<T>(
  literal: T,
  text: (literal: T) => string[],
): [string[], (next: string[], emitted: T) => void] {
  const [state, setState] = useState(() => ({
    literal,
    text: text(literal),
  }));
  let current = state;
  if (state.literal !== literal) {
    current = { literal, text: text(literal) };
    setState(current);
  }
  return [
    current.text,
    (next, emitted) => setState({ literal: emitted, text: next }),
  ];
}

const inputType = (type: DataType) =>
  type === "date" ? "date" : type === "timestamp" ? "datetime-local" : "text";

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
  const bad =
    text !== "" &&
    type !== "boolean" &&
    literalFromInput(type, text, locale) === null;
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
          ? { error: t("builder.invalidValue", { type: t(`types.${type}`) }) }
          : type === "timestamp"
            ? { description: t("builder.utc") }
            : {})}
      >
        <Input
          type={inputType(type)}
          step={type === "timestamp" ? 1 : undefined}
          inputMode={
            type === "integer"
              ? "numeric"
              : type === "number" || type === "decimal"
                ? "decimal"
                : undefined
          }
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
    l && Array.isArray(l.value)
      ? l.value.map((item) =>
          literalInputText(
            { kind: "literal", type, value: item as unknown },
            locale,
          ),
        )
      : [""],
  );
  const emit = (next: string[]) => {
    const list = listFromInput(type, next, locale) ?? {
      kind: "literal" as const,
      type: "json" as const,
      value: null,
    };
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
            <div className="flex min-w-0 items-center gap-2" key={index}>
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
                    type={inputType(type)}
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
                <IconButton
                  icon="trash"
                  variant="ghost"
                  label={t("builder.removeValue", { number: index + 1 })}
                  onClick={() => emit(items.filter((_, i) => i !== index))}
                />
              ) : null}
            </div>
          );
        })}
        <div>
          <Button
            variant="secondary"
            size="small"
            icon="plus"
            onClick={() => emit([...items, ""])}
          >
            {t("builder.addValue")}
          </Button>
        </div>
      </div>
    </FieldGroup>
  );
}
