"use client";

import { Combobox, type ComboboxOption } from "@netrics/ui/components/combobox";
import type { ComponentProps, ReactElement } from "react";

import { useT } from "@/lib/i18n/client";
import { resourceOptionLabel, type TileResources } from "@/lib/tile-resource";

/**
 * "All apps" as the picker's value (a value is text, never ""): a colon
 * starts no resource id, so no app can be taken for it.
 */
export const ALL_APPS = ":all";

/** What a `Field` sets on its control: its id, description and state. */
type FieldWiring = Pick<
  ComponentProps<typeof Combobox>,
  "id" | "aria-describedby" | "aria-invalid"
>;

/**
 * The app (or site, or the connector's other noun) a metric or a latest
 * review reads (#194; ADR 0019 section 12): all of them added up, or one.
 * A stored one the list lost stays listed under its stored name, so it is
 * never shown blank. Its field (label, line) is the caller's; a list that
 * could not be read is said by the picker (`loadError`, with its retry).
 */
export function AppPicker({
  value,
  onValueChange,
  apps,
  plural,
  storedName = null,
  loadError,
  ...field
}: FieldWiring & {
  /** The chosen app's id, or `ALL_APPS`. */
  value: string;
  onValueChange(value: string): void;
  /** The connection's apps; null while they are read. */
  apps: TileResources | null;
  /** The noun's plural ("apps", "sites"), as the words name them. */
  plural: string;
  /** The name stored with the chosen app, for one the list lost. */
  storedName?: string | null;
  /** The apps could not be read (`useListLoadError`). */
  loadError?: ComponentProps<typeof Combobox>["loadError"] | undefined;
}): ReactElement {
  const t = useT("studio.fields.appPicker");
  // "All apps" in the widget panel's words, the one place that says it.
  const panel = useT("studio.widgetPanel");
  const options: ComboboxOption[] = [
    { value: ALL_APPS, label: panel("allResources", { plural }) },
    ...(value !== ALL_APPS && !apps?.some((app) => app.id === value)
      ? [{ value, label: storedName ?? value }]
      : []),
    ...(apps ?? []).map((app) => ({
      value: app.id,
      label: resourceOptionLabel(app),
    })),
  ];
  return (
    <Combobox
      {...field}
      options={options}
      value={value}
      onValueChange={onValueChange}
      searchLabel={t("search", { plural })}
      emptyLabel={t("empty")}
      {...(loadError ? { loadError } : {})}
    />
  );
}
