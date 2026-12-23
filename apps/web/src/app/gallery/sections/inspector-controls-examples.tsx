"use client";

import { Field } from "@netrics/ui/components/field";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Slider } from "@netrics/ui/components/slider";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryState } from "../section";

/*
 * The inspector's controls in their states. Client components: each
 * example keeps its value in state and stays usable.
 */

function useText() {
  return useT("gallery.inspectorControls");
}

function NumberExample({
  label,
  initial,
  min,
  max,
  unit,
  description,
  error,
  disabled,
  placeholder,
  typed,
}: {
  label: string;
  initial: number | null;
  min?: number;
  max?: number;
  unit?: string;
  description?: string;
  error?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Typed into the field after it shows, as a person would. */
  typed?: string;
}) {
  const t = useText();
  const [value, setValue] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = box.current?.querySelector("input");
    if (typed === undefined || !(input instanceof HTMLInputElement)) return;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, typed);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, [typed]);
  return (
    <div ref={box} className="w-full">
      <Field
        label={label}
        {...(description ? { description } : {})}
        {...(error ? { error } : {})}
      >
        <NumberField
          value={value}
          onValueChange={setValue}
          {...(min !== undefined ? { min } : {})}
          {...(max !== undefined ? { max } : {})}
          {...(unit ? { unit } : {})}
          {...(placeholder ? { placeholder } : {})}
          disabled={disabled}
          labels={{ increment: t("increase"), decrement: t("decrease") }}
        />
      </Field>
    </div>
  );
}

/** NumberField: empty, with a unit, at both limits, unfinished, disabled. */
export function NumberFieldStates() {
  const t = useText();
  return (
    <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-6 phone:grid-cols-2 narrow:grid-cols-3">
      <GalleryState caption={t("empty")}>
        <NumberExample
          label={t("duration")}
          description={t("durationDescription")}
          initial={null}
          min={5}
          max={3600}
          unit={t("seconds")}
          placeholder="15"
        />
      </GalleryState>
      <GalleryState caption={t("withUnit")}>
        <NumberExample
          label={t("duration")}
          initial={12}
          min={5}
          max={3600}
          unit={t("seconds")}
        />
      </GalleryState>
      <GalleryState caption={t("pair")}>
        {/* The 304 px inspector's body (264 px): two fields of 126 px,
            each at one of its limits. */}
        <div className="grid w-full max-w-66 grid-cols-2 gap-3">
          <NumberExample label={t("column")} initial={12} min={1} max={12} />
          <NumberExample label={t("row")} initial={1} min={1} max={8} />
        </div>
      </GalleryState>
      <GalleryState caption={t("invalid")}>
        <NumberExample
          label={t("column")}
          initial={4}
          min={1}
          max={12}
          typed="1,"
          error={t("columnError")}
        />
      </GalleryState>
      <GalleryState caption={t("disabled")}>
        <NumberExample
          label={t("limit")}
          initial={10}
          min={1}
          max={100}
          disabled
        />
      </GalleryState>
    </div>
  );
}

/** Slider: a value in words, a long label, disabled. */
export function SliderStates() {
  const t = useText();
  const [dim, setDim] = useState(40);
  const [logo, setLogo] = useState(64);
  const percent = (value: number) => t("percent", { value });
  return (
    <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-6 phone:grid-cols-2 narrow:grid-cols-3">
      <Slider
        label={t("dim")}
        value={dim}
        onValueChange={setDim}
        min={0}
        max={80}
        step={5}
        valueText={percent}
      />
      <Slider
        label={t("logoSize")}
        value={logo}
        onValueChange={setLogo}
        min={24}
        max={160}
        step={8}
        valueText={(value) => `${value} px`}
      />
      <GalleryState caption={t("disabled")}>
        <div className="w-full">
          <Slider
            label={t("dimDisabled")}
            value={0}
            onValueChange={() => {}}
            min={0}
            max={80}
            step={5}
            valueText={percent}
            disabled
          />
        </div>
      </GalleryState>
    </div>
  );
}

/**
 * SegmentedControl with icons: alone (the label as the name and the
 * tooltip), beside their labels, and full width on phones (#1303).
 */
export function SegmentStates() {
  const t = useText();
  const [view, setView] = useState<string | null>("line");
  const [theme, setTheme] = useState<string | null>("system");
  const [display, setDisplay] = useState<string | null>("screen");
  return (
    <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-6 phone:grid-cols-2 narrow:grid-cols-3">
      <GalleryState caption={t("iconsOnly")}>
        <SegmentedControl
          label={t("view")}
          options={[
            {
              value: "value",
              label: t("value"),
              icon: "dashboard",
              labelHidden: true,
            },
            {
              value: "line",
              label: t("line"),
              icon: "activity",
              labelHidden: true,
            },
            {
              value: "table",
              label: t("table"),
              icon: "table",
              labelHidden: true,
            },
          ]}
          value={view}
          onValueChange={setView}
        />
      </GalleryState>
      <GalleryState caption={t("iconsAndLabels")}>
        <SegmentedControl
          label={t("theme")}
          options={[
            { value: "light", label: t("light"), icon: "theme-light" },
            { value: "dark", label: t("dark"), icon: "theme-dark" },
            { value: "system", label: t("system"), icon: "theme-system" },
          ]}
          value={theme}
          onValueChange={setTheme}
        />
      </GalleryState>
      <div className="flex min-w-0 flex-col gap-2">
        <SegmentedControl
          label={t("display")}
          width="full"
          options={[
            { value: "screen", label: t("screenView") },
            { value: "scroll", label: t("scrollView") },
          ]}
          value={display}
          onValueChange={setDisplay}
        />
        <p className="m-0 text-xs text-ink-muted">{t("fullWidth")}</p>
      </div>
    </div>
  );
}
