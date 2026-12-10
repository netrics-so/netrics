"use client";
import {
  Fragment,
  type KeyboardEvent,
  type SyntheticEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  applyFormulaCompletion,
  formatDataFormula,
  formulaArgumentHint,
  formulaCompletions,
  type DataField,
  type FormulaCompletion,
} from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Textarea } from "@netrics/ui/components/textarea";
import { cn } from "@netrics/ui/lib/cn";
import { useT } from "@/lib/i18n/client";
import { formulaKeyAction, opensByItself } from "../formula-input";
import type { BuilderNoun } from "./condition-builder";

// The legacy FormulaInput stays for the legacy ExpressionEditor; the key
// handling is shared.
export {
  formulaKeyAction,
  opensByItself,
  type FormulaKey,
} from "../formula-input";

/**
 * The formula textarea with suggestions (functions, columns, operators),
 * the current function's parameters, help text and "Insert a column"
 * buttons. A combobox: typing a name opens the suggestions, Ctrl+Space
 * opens them anywhere, the arrows move, Enter or Tab accept, Escape
 * closes; nothing of it needs a pointer.
 */
export function FormulaInput({
  id,
  value,
  fields,
  onChange,
  describedBy,
  invalid = false,
  noun = "column",
}: {
  id: string;
  value: string;
  fields: readonly DataField[];
  onChange: (text: string) => void;
  describedBy?: string;
  invalid?: boolean;
  /** What the fields are, for the suggestion list. */
  noun?: BuilderNoun;
}) {
  const t = useT("data");
  const input = useRef<HTMLTextAreaElement>(null);
  // Until the field is used, the cursor is at the end of the text.
  const [selection, setSelection] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const pendingCursor = useRef<number | null>(null);
  const composing = useRef(false);
  const cursor =
    selection === null ? value.length : Math.min(selection, value.length);
  const result = useMemo(
    () => formulaCompletions(value, cursor, fields),
    [value, cursor, fields],
  );
  const hint = useMemo(
    () => formulaArgumentHint(value, cursor),
    [value, cursor],
  );
  const items = open ? result.items : [];
  const expanded = items.length > 0;
  const current = Math.min(active, Math.max(items.length - 1, 0));
  const listId = id + "-suggestions",
    hintId = id + "-hint",
    helpId = id + "-help";

  useEffect(() => {
    const at = pendingCursor.current;
    if (at === null || !input.current) return;
    pendingCursor.current = null;
    input.current.setSelectionRange(at, at);
  }, [value]);

  // The active suggestion stays in view while the arrows move.
  useEffect(() => {
    if (!expanded) return;
    document
      .getElementById(`${id}-suggestion-${current}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [expanded, current, id]);

  const accept = (item: FormulaCompletion) => {
    const next = applyFormulaCompletion(value, result, item);
    pendingCursor.current = next.cursor;
    setSelection(next.cursor);
    setOpen(false);
    onChange(next.text);
  };
  const track = (event: SyntheticEvent<HTMLTextAreaElement>) =>
    setSelection(event.currentTarget.selectionStart);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const action = formulaKeyAction(
      {
        key: event.code === "Space" ? " " : event.key,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        isComposing: event.nativeEvent.isComposing || composing.current,
        keyCode: event.keyCode,
      },
      expanded,
    );
    if (!action) return;
    event.preventDefault();
    if (action === "open") {
      setActive(0);
      setOpen(true);
    } else if (action === "next" || action === "previous") {
      const step = action === "next" ? 1 : -1;
      setActive((current + step + items.length) % items.length);
    } else if (action === "accept") accept(items[current]!);
    else {
      event.stopPropagation();
      setOpen(false);
    }
  };
  const kindLabel = (item: FormulaCompletion) =>
    t(
      `completion.kinds.${item.kind === "field" && noun === "measure" ? "measure" : item.kind}`,
    );
  const highlighted = hint
    ? hint.argument < hint.signature.params.length
      ? hint.argument
      : hint.signature.rest
        ? hint.signature.params.length - 1
        : -1
    : -1;

  return (
    <div data-slot="formula-input" className="flex min-w-0 flex-col gap-2">
      <div className="relative min-w-0">
        <Textarea
          ref={input}
          id={id}
          value={value}
          onChange={(e) => {
            const at = e.target.selectionStart;
            setSelection(at);
            setActive(0);
            // Text an input method is still composing opens nothing.
            setOpen(
              !composing.current &&
                opensByItself(
                  formulaCompletions(e.target.value, at, fields),
                  at,
                ),
            );
            onChange(e.target.value);
          }}
          onCompositionStart={() => {
            composing.current = true;
            setOpen(false);
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            const at = e.currentTarget.selectionStart;
            setOpen(
              opensByItself(
                formulaCompletions(e.currentTarget.value, at, fields),
                at,
              ),
            );
          }}
          onSelect={track}
          onClick={track}
          onKeyDown={onKeyDown}
          onBlur={() => setOpen(false)}
          required
          rows={3}
          maxLength={10000}
          spellCheck={false}
          autoComplete="off"
          placeholder={t("formulaPlaceholder")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          aria-activedescendant={
            expanded ? `${id}-suggestion-${current}` : undefined
          }
          aria-describedby={[describedBy, hint ? hintId : null, helpId]
            .filter(Boolean)
            .join(" ")}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={t("completion.label")}
          hidden={!expanded}
          className={cn(
            "absolute inset-x-0 top-full z-(--z-layer) m-0 mt-1.5 max-h-64 list-none overflow-y-auto overscroll-contain rounded-card bg-surface p-1 text-ink shadow-menu",
          )}
        >
          {items.map((item, index) => (
            <li
              key={item.kind + item.insert}
              id={`${id}-suggestion-${index}`}
              role="option"
              aria-selected={index === current}
              onMouseDown={(e) => {
                // Keep focus in the textarea.
                e.preventDefault();
                accept(item);
              }}
              className={cn(
                "flex min-h-10 cursor-pointer flex-wrap items-baseline justify-between gap-x-3 rounded-control px-3 py-2 text-sm",
                index === current && "bg-fill",
              )}
            >
              <span className="min-w-0 font-mono break-all">{item.label}</span>
              <span className="text-[13px] text-ink-muted">
                {kindLabel(item)}
                {item.type ? " · " + t(`types.${item.type}`) : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {hint ? (
        <p
          id={hintId}
          aria-live="polite"
          className="m-0 font-mono text-[13px] leading-5 break-words text-ink-muted"
        >
          {hint.fn}(
          {hint.signature.params.map((param, index) => {
            const name = t(`completion.params.${param.name}`);
            return (
              <Fragment key={index}>
                {index > 0 ? ", " : ""}
                {index === highlighted ? (
                  <strong className="font-semibold text-ink">{name}</strong>
                ) : (
                  name
                )}
              </Fragment>
            );
          })}
          {hint.signature.rest ? ", …" : ""})
        </p>
      ) : null}
      <p
        id={helpId}
        className="m-0 text-[13px] leading-5 break-words text-ink-muted"
      >
        {t("formulaHelp")}
      </p>
      {fields.length ? (
        <div role="group" aria-label={t("insertColumn")}>
          <Actions className="gap-1.5">
            {fields.map((f) => (
              <Button
                key={f.id}
                variant="secondary"
                size="small"
                className="max-w-full"
                onClick={() =>
                  onChange(
                    value +
                      formatDataFormula(
                        { kind: "field", fieldId: f.id },
                        fields,
                      ),
                  )
                }
              >
                <span className="min-w-0 truncate">{f.name}</span>
              </Button>
            ))}
          </Actions>
        </div>
      ) : null}
    </div>
  );
}
