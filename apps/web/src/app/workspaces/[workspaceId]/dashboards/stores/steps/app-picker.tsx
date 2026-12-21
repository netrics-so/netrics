"use client";

import { useState } from "react";

import { Combobox } from "@netrics/ui/components/combobox";

import { useT } from "@/lib/i18n/client";

import { APPS_PAGE, pageOfApps } from "../install-steps";
import type { AppChoice } from "../use-store-install";

/*
 * The wizard's app picker (spec "Templates": `MappingApps` paged at 50
 * becomes a Combobox): the apps of the chosen sources, searched by name,
 * app id or source, 50 at a time with "Show 50 more", each option with
 * its source as the second line. Single for the scope, `multiple` for a
 * product link, where an app of another link is shown but cannot be
 * ticked. While the apps are refreshed it says so; a refresh that failed
 * for a source says so with Try again, and the known apps stay.
 *
 * Field passes `id`, `aria-describedby` and `aria-invalid` to it; they
 * reach the Combobox's trigger.
 */

type Common = {
  apps: readonly AppChoice[];
  /** Apps of another product link: listed, not choosable. */
  taken?: ReadonlySet<string>;
  refreshing: boolean;
  refreshFailed: boolean;
  onRetry: () => void;
  disabled?: boolean;
  /** What "nothing matches" says; the wizard's (refresh on the first step) by default. */
  emptyLabel?: string;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
};

export type AppPickerProps = Common &
  (
    | {
        multiple: true;
        value: readonly string[];
        onValueChange: (value: string[]) => void;
      }
    | {
        multiple?: false;
        value: string | null;
        onValueChange: (value: string | null) => void;
      }
  );

export function AppPicker(props: AppPickerProps) {
  const t = useT("storeInstall");
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  const { apps, taken, refreshing, refreshFailed, onRetry, disabled } = props;
  const { shown, total } = pageOfApps(apps, query, pages);
  const options = shown.map((app) => ({
    value: app.key,
    label: app.name,
    description: t(taken?.has(app.key) ? "apps.optionLinked" : "apps.option", {
      account: app.account,
      id: app.appId,
    }),
    ...(taken?.has(app.key) ? { disabled: true } : {}),
  }));
  const common = {
    options,
    searchLabel: t("apps.search"),
    emptyLabel: props.emptyLabel ?? t("apps.empty"),
    search: {
      value: query,
      onValueChange: (value: string) => {
        setQuery(value);
        setPages(1);
      },
    },
    loading: refreshing,
    loadingLabel: t("apps.loading"),
    statusLabel: t("apps.status", { shown: shown.length, total }),
    ...(shown.length < total
      ? {
          more: {
            label: t("apps.more", {
              count: Math.min(APPS_PAGE, total - shown.length),
            }),
            onLoad: () => setPages((value) => value + 1),
          },
        }
      : {}),
    ...(refreshFailed
      ? {
          loadError: {
            label: t("apps.refreshFailed"),
            retryLabel: t("apps.retry"),
            onRetry,
          },
        }
      : {}),
    labelOf: (value: string) =>
      apps.find((app) => app.key === value)?.name ?? null,
    disabled,
    ...(props.id ? { id: props.id } : {}),
    ...(props["aria-describedby"]
      ? { "aria-describedby": props["aria-describedby"] }
      : {}),
    ...(props["aria-invalid"] !== undefined
      ? { "aria-invalid": props["aria-invalid"] }
      : {}),
  };
  return props.multiple ? (
    <Combobox
      {...common}
      multiple
      value={props.value}
      onValueChange={props.onValueChange}
      summary={(chosen) => t("products.appsSummary", { count: chosen.length })}
      selectShownLabel={t("apps.selectShown")}
      clearShownLabel={t("apps.clearShown")}
    />
  ) : (
    <Combobox
      {...common}
      value={props.value}
      onValueChange={props.onValueChange}
      placeholder={t("scope.appPlaceholder")}
    />
  );
}
