"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Select, type SelectOption } from "@netrics/ui/components/select";
import { useId } from "react";

import { RESOURCE_DIMENSION } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";
import type { WidgetPatch } from "@/lib/studio-document";
import { currencyChoiceOf, currencyPatch } from "@/lib/studio-inspector";
import {
  choiceValue,
  currencyOptionLabel,
  effectiveChoice,
  needsCurrency,
  workspaceChoiceLabel,
} from "@/lib/tile-currency";

import { useDegradableCatalog } from "../../context/studio-context";
import { useFocusAfterRetry, useListWords } from "../../shared/use-option-list";
import type { MetricBindingProps } from "./metric-binding";
import { useSidePlace } from "./metric-side";
import { useCurrencies } from "./use-metric-choices";

/*
 * A metric binding's Currency (spec "Per type", the metric row): a
 * `Select` of the display currency, the
 * conversions and the exact currencies, for amounts. What a choice
 * writes is the old field's (`currencyPatch`), unchanged.
 */

/** The workspace's display currency as a Select value (never ""). */
const WORKSPACE = ":workspace";

/**
 * The currency of an amount: the workspace's display currency (converted,
 * or the largest currency without one), a conversion into one currency,
 * or one currency exactly. While the conversion options cannot be read
 * (spec "States") the display currency and the exact ones are offered,
 * the field says why with "Try again: currencies", and a widget converted
 * into a currency keeps showing it. The Select's own `loadError` is not
 * used here: it would replace those options, which stay usable.
 */
export function CurrencyField({
  widget,
  metric,
  workspaceId,
  currency,
  side,
  update,
}: MetricBindingProps & { update: (patch: WidgetPatch) => void }) {
  const t = useT("studio.fields.metric");
  const words = useListWords();
  const place = useSidePlace(side);
  const locale = useLocale();
  const resourceId = widget.dimensions[RESOURCE_DIMENSION] ?? null;
  const perCurrency = needsCurrency(metric);
  const currencies = useCurrencies(
    workspaceId,
    perCurrency ? metric : undefined,
    widget.period,
    resourceId,
  );
  const catalog = useDegradableCatalog("currency");
  const failure = catalog?.loadError ? catalog : null;
  const currenciesFailed = currencies.list.status === "failed";
  // Try again goes once it is pressed: the focus to the field then.
  const selectId = useId();
  const pressedRetry = useFocusAfterRetry(
    failure !== null || currenciesFailed,
    () => document.getElementById(selectId),
  );
  if (!perCurrency) return null;
  const conversion = currency ?? { displayCurrency: null, convertible: [] };
  const conversionUnknown = failure !== null;
  const workspaceCurrency =
    conversion.convertible.length > 0 || conversionUnknown
      ? conversion.displayCurrency
      : null;
  const saved = currencyChoiceOf(widget);
  const keptConversion =
    conversionUnknown && saved.kind === "convert" ? saved : null;
  // A saved choice stays selectable while its options load.
  const choice =
    currencies.totals === null || keptConversion
      ? saved
      : effectiveChoice(
          choiceValue(saved),
          currencies.totals,
          conversion.convertible,
        );
  const converted = t("convertedGroup");
  const exact = t("exactGroup");
  const options: SelectOption[] = [
    {
      value: WORKSPACE,
      label: workspaceChoiceLabel(workspaceCurrency, currencies.totals, locale),
    },
    ...(keptConversion
      ? [
          {
            value: choiceValue(keptConversion),
            label: t("convertedTo", { currency: keptConversion.currency }),
            group: converted,
          },
        ]
      : []),
    ...conversion.convertible.map((code) => ({
      value: `convert:${code}`,
      label: t("convertedTo", { currency: code }),
      group: converted,
    })),
    ...(choice.kind === "only" &&
    !currencies.totals?.some((option) => option.currency === choice.currency)
      ? [{ value: choiceValue(choice), label: choice.currency, group: exact }]
      : []),
    ...(currencies.totals ?? []).map((option) => ({
      value: `only:${option.currency}`,
      label: currencyOptionLabel(option, locale),
      group: exact,
    })),
  ];
  const help = currenciesFailed
    ? null
    : !currencies.totals
      ? t("loadingCurrencies")
      : choice.kind === "only"
        ? t("onlyCurrency", { currency: choice.currency })
        : choice.kind === "convert" ||
            (choice.kind === "workspace" && workspaceCurrency)
          ? t("approximate")
          : t("largestCurrency");
  // The conversions' load error stays in sight whatever else is said.
  const line = (...parts: (string | null)[]) =>
    [failure?.loadError ?? null, ...parts].filter(Boolean).join(" ");
  return (
    <Field
      label={t("currency")}
      {...(currenciesFailed
        ? {
            // The reason the API gave stays in sight, as it was.
            error: line(
              words("currencies", { place }, currencies.error).failed,
            ),
          }
        : help || failure
          ? { description: line(help) }
          : {})}
      {...(failure || currenciesFailed
        ? {
            // One retry reads again what failed: the conversions, the
            // widget's currencies, or both.
            actions: (
              <Button
                size="small"
                variant="ghost"
                onClick={(event) => {
                  pressedRetry(event.currentTarget);
                  failure?.retry();
                  if (currenciesFailed) currencies.list.retry();
                }}
              >
                {
                  // Named by what it reads again and, on a compare
                  // widget, by its side: two can be in sight at once.
                  words(currenciesFailed ? "currencies" : "conversions", {
                    place,
                  }).retry
                }
              </Button>
            ),
          }
        : {})}
    >
      <Select
        id={selectId}
        options={options}
        value={choice.kind === "workspace" ? WORKSPACE : choiceValue(choice)}
        onValueChange={(value) => {
          const [kind, code] = value.split(":");
          update(
            currencyPatch(
              widget,
              (kind === "only" || kind === "convert") && code
                ? { kind, currency: code }
                : { kind: "workspace" },
            ),
          );
        }}
      />
    </Field>
  );
}
