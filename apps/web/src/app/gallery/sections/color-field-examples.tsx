"use client";

import { BUILTIN_THEMES } from "@netrics/domain";
import { ColorField } from "@netrics/ui/components/color-field";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryState } from "../section";

/** Colours are data: the built-in dashboard themes' own. */
const LIGHT = BUILTIN_THEMES.light.tokens;
const DARK = BUILTIN_THEMES.netrics_dark.tokens;

/*
 * The colour field's states. Client components: a ColorField is
 * controlled, so each example keeps its colour in state and stays usable.
 */

function Example({
  label,
  value: initial,
  description,
  error,
  disabled,
  readOnly,
  typed,
  testId,
}: {
  label: string;
  value: string;
  description?: string;
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  /** Typed into the field after it shows, as a person would. */
  typed?: string;
  testId?: string;
}) {
  const t = useT("gallery.colorField");
  const [value, setValue] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = box.current?.querySelector("input[type=text]");
    if (typed === undefined || !(input instanceof HTMLInputElement)) return;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, typed);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, [typed]);
  return (
    <div ref={box} className="w-full">
      <ColorField
        label={label}
        value={value}
        onValueChange={setValue}
        pickerLabel={t("pick", { label })}
        invalidLabel={t("invalid")}
        {...(description ? { description } : {})}
        {...(error ? { error } : {})}
        disabled={disabled}
        readOnly={readOnly}
        {...(testId ? { "data-testid": testId } : {})}
      />
    </div>
  );
}

export function ColorFieldStates() {
  const t = useT("gallery.colorField");
  const s = useT("gallery.states");
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <GalleryState caption={t("valid")}>
        <Example
          label={t("background")}
          description={t("backgroundDescription")}
          value={LIGHT.background}
          testId="gallery-color-field-valid"
        />
      </GalleryState>
      <GalleryState caption={t("typing")}>
        <Example
          label={t("accent")}
          value={LIGHT.accent}
          typed="#12"
          testId="gallery-color-field-typing"
        />
      </GalleryState>
      <GalleryState caption={t("error")}>
        <Example
          label={t("text")}
          value={DARK.muted}
          error={t("contrastError")}
        />
      </GalleryState>
      <GalleryState caption={s("disabled")}>
        <Example label={t("surface")} value={LIGHT.surface} disabled />
      </GalleryState>
      <GalleryState caption={t("readOnly")}>
        <Example label={t("background")} value={DARK.background} readOnly />
      </GalleryState>
      <GalleryState caption={t("long")}>
        <Example
          label={t("longLabel")}
          description={t("backgroundDescription")}
          value={DARK.accent}
        />
      </GalleryState>
    </div>
  );
}
