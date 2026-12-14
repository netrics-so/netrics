"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { Field } from "@netrics/ui/components/field";
import { Textarea } from "@netrics/ui/components/textarea";
import { useT } from "@/lib/i18n/client";
import { ItemFlyout } from "../editor/item-flyout";

/**
 * Paste a whole table (#958): CSV or tab-separated text with its column
 * names on the first line replaces the fields and rows, each column
 * typed by what its values read as. A text that does not read as a table
 * is marked at its field, kept, and focused.
 */
export function PasteFlyout({
  open,
  table,
  onImport,
  onClose,
  onDirtyChange,
}: {
  open: boolean;
  table: string;
  /** False when the text is not a table. */
  onImport: (text: string) => boolean;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useT("data");
  const formId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (text.trim() && onImport(text)) return;
    setError(t("tableRequired"));
    area.current?.focus();
  }
  return (
    <ItemFlyout
      open={open}
      title={t("referenceEditor.pasteTitle")}
      description={table}
      formId={formId}
      dirty={!!text.trim()}
      submitLabel={t("importTable")}
      onClose={onClose}
      onSubmit={submit}
      onDirtyChange={onDirtyChange}
    >
      <Field
        label={t("pasteTable")}
        description={t("referenceEditor.pasteDescription")}
        error={error ?? undefined}
      >
        <Textarea
          ref={area}
          rows={10}
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
      </Field>
    </ItemFlyout>
  );
}
