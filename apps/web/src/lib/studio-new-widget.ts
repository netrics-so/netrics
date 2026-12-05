import type { WorkspaceMetric } from "@netrics/contracts";
import {
  RESOURCE_DIMENSION,
  amountCurrency,
  isPerCurrencyUnit,
  type Locale,
  type RowsWidgetBinding,
  type WidgetType,
} from "@netrics/domain";

import type { NewWidget } from "./studio-document";
import { pickableMetrics } from "./format-metric";
import { webTranslator } from "./i18n/catalogs";
import { itemsBindingFor, itemsModels } from "./studio-items";
import {
  rowsBindingForModel,
  rowsBindingForTable,
  rowsNeedsConsent,
  startingRowsLimit,
} from "./studio-rows";
import { stateBindingFor, stateModels } from "./studio-state";
import { tableBindingFor, type BindableTable } from "./studio-tables";
import { needsCurrency } from "./tile-currency";

// What "Add widget" creates (ADR 0015, section 2): every type with
// sensible defaults, so a widget saves as it is. The inspector (#225)
// changes the data binding and style afterwards.

/** Metrics a new data widget can start with: displayable, one currency. */
function startingMetrics(metrics: readonly WorkspaceMetric[]) {
  return pickableMetrics(metrics).filter((metric) => !needsCurrency(metric));
}

/** A dimension a bar widget can group by: resources first. */
function groupBy(metric: WorkspaceMetric): string | null {
  if (metric.dimensions.includes(RESOURCE_DIMENSION)) {
    return RESOURCE_DIMENSION;
  }
  return (
    metric.dimensions.find((dimension) => dimension !== "currency") ?? null
  );
}

/**
 * A new widget of `type` with defaults, or null with the reason it cannot
 * be made yet (no metric to show, no image uploaded).
 */
export function newWidget(
  type: WidgetType,
  input: {
    models?: import("@netrics/contracts").PublishedModelCatalog["models"];
    metrics: readonly WorkspaceMetric[];
    /** Workspace images, newest first. */
    imageIds: readonly string[];
    /** The language of the reasons and of a new text widget's text. */
    locale: Locale;
    /** Now, for a new countdown's target (a week ahead). */
    now?: Date;
    /** The workspace's goals, by name: a new goal widget shows the first. */
    goals?: ReadonlyArray<{ id: string; name: string }>;
    /** Connections that keep review text (latest review), first first. */
    reviewConnectionIds?: readonly string[];
    /** The dashboard's shared filters: no item title among their dimensions. */
    filters?: readonly import("@netrics/domain").DashboardDataFilter[];
    /** Tables a measure widget can read without a model (#947). */
    tables?: readonly BindableTable[];
  },
):
  | {
      widget: NewWidget;
      /** The shared filters with the mappings proposed for it (#947). */
      filters?: import("@netrics/domain").DashboardDataFilter[];
    }
  | { reason: string } {
  const t = webTranslator(input.locale, "studio.newWidget");
  switch (type) {
    case "measure": {
      const model = input.models?.find((model) => model.measures.length);
      if (!model) {
        // Without a published model, a table the widget reads directly
        // (#947), with the filter mappings an exact match proposes.
        const table = input.tables?.find((table) => !table.rowLimitExceeded);
        if (!table) return { reason: t("noModels") };
        const made = tableBindingFor(
          table,
          input.filters ?? [],
          input.models ?? [],
        );
        return {
          widget: {
            type,
            title: null,
            binding: made.binding,
            options: { view: "value", limit: 20 },
          },
          ...(made.filters.some(
            (filter, index) => filter !== input.filters?.[index],
          )
            ? { filters: made.filters }
            : {}),
        };
      }
      return {
        widget: {
          type,
          title: null,
          binding: {
            modelId: model.modelId,
            measureIds: [model.measures[0]!.id],
            groupBy: [],
            exclusions: [],
          },
          options: { view: "value", limit: 20 },
        },
      };
    }
    case "items": {
      const binding = itemsModels(input.models ?? [])
        .map((model) => itemsBindingFor(model, input.filters))
        .find((binding) => binding !== null);
      if (!binding) return { reason: t("noImageModels") };
      return {
        widget: {
          type,
          title: null,
          binding,
          options: {
            layout: "grid",
            count: 6,
            rotateSeconds: 8,
            imageFit: "cover",
            showTime: true,
          },
        },
      };
    }
    case "rows": {
      // The rows of a table (#948), with the filter mappings an exact match
      // proposes; else the distinct combinations of a model's dimensions.
      // The first usable source that needs no confirmation wins (#948
      // review): nothing after it is read. Where every usable source starts
      // on a column that needs one, the first of them.
      const limit = startingRowsLimit(input.locale);
      const tables = input.tables ?? [],
        models = input.models ?? [];
      const plain = (made: RowsWidgetBinding) =>
        !rowsNeedsConsent(made, tables, models);
      type Made = {
        binding: RowsWidgetBinding;
        filters?: import("@netrics/domain").DashboardDataFilter[];
      };
      let chosen = null as Made | null;
      let fallback = null as Made | null;
      for (const table of tables) {
        if (table.rowLimitExceeded) continue;
        const made = rowsBindingForTable(
          table,
          input.filters ?? [],
          models,
          limit,
        );
        if (!made) continue;
        if (plain(made.binding)) {
          chosen = made;
          break;
        }
        fallback ??= made;
      }
      for (const model of chosen ? [] : models) {
        const made = rowsBindingForModel(model, tables, models, limit);
        if (!made) continue;
        if (plain(made)) {
          chosen = { binding: made };
          break;
        }
        fallback ??= { binding: made };
      }
      // The Studio asks for the confirmation before it adds the widget
      // (`useRowsWidgetConsent`), after the server's check of it.
      const picked = chosen ?? fallback;
      if (!picked) return { reason: t("noModels") };
      return {
        widget: { type, title: null, binding: picked.binding, options: {} },
        ...(picked.filters?.some(
          (filter, index) => filter !== input.filters?.[index],
        )
          ? { filters: picked.filters }
          : {}),
      };
    }
    case "state": {
      const binding = stateModels(input.models ?? [])
        .map((model) => stateBindingFor(model, input.filters))
        .find((binding) => binding !== null);
      if (!binding) return { reason: t("noStateModels") };
      return {
        widget: {
          type,
          title: null,
          binding,
          options: {
            layout: "list",
            item: null,
            limit: 8,
            showChanged: true,
            states: {},
          },
        },
      };
    }
    case "metric":
    case "line": {
      const metric = startingMetrics(input.metrics)[0];
      if (!metric) {
        return { reason: t("noMetrics") };
      }
      const binding = {
        title: null,
        connectionId: metric.connectionId,
        metricKey: metric.key,
        aggregation: metric.aggregations[0]!,
        period: "last_7_days" as const,
        dimensions: {},
        displayCurrency: null,
        resourceName: null,
        allResourcesName: null,
      };
      return type === "metric"
        ? {
            widget: {
              type,
              ...binding,
              options: { showSparkline: true, showChange: true },
            },
          }
        : {
            widget: {
              type,
              ...binding,
              options: { showPrevious: true, showAxis: true },
            },
          };
    }
    case "bar":
    case "table": {
      const metric = startingMetrics(input.metrics).find(
        (candidate) => groupBy(candidate) !== null,
      );
      if (!metric) {
        return { reason: t("noBreakdown") };
      }
      const binding = {
        title: null,
        connectionId: metric.connectionId,
        metricKey: metric.key,
        aggregation: metric.aggregations[0]!,
        period: "last_30_days" as const,
        dimensions: {},
        displayCurrency: null,
        resourceName: null,
        allResourcesName: null,
      };
      return type === "bar"
        ? {
            widget: {
              type,
              ...binding,
              options: { groupBy: groupBy(metric)!, limit: 5 },
            },
          }
        : {
            widget: {
              type,
              ...binding,
              options: {
                groupBy: groupBy(metric)!,
                limit: 5,
                showChange: true,
                showOthers: false,
              },
            },
          };
    }
    case "compare": {
      // Two metrics without currency, so the default percent format fits
      // (ADR 0019 section 10): the first as numerator, another one (if
      // there is one) as denominator.
      const plain = startingMetrics(input.metrics).filter(
        (metric) =>
          amountCurrency(metric.unit) === null &&
          !isPerCurrencyUnit(metric.unit),
      );
      const numerator = plain[0];
      if (!numerator) {
        return { reason: t("noMetrics") };
      }
      const denominator =
        plain.find(
          (metric) =>
            metric.key !== numerator.key ||
            metric.connectionId !== numerator.connectionId,
        ) ?? numerator;
      return {
        widget: {
          type,
          title: null,
          connectionId: numerator.connectionId,
          metricKey: numerator.key,
          aggregation: numerator.aggregations[0]!,
          period: "last_7_days",
          dimensions: {},
          displayCurrency: null,
          resourceName: null,
          allResourcesName: null,
          denominator: {
            connectionId: denominator.connectionId,
            metricKey: denominator.key,
            aggregation: denominator.aggregations[0]!,
            dimensions: {},
            resourceName: null,
            allResourcesName: null,
          },
          options: { format: "percent", ratioLabel: null, showChange: true },
        },
      };
    }
    case "gauge": {
      // The Studio requires a goal for a new gauge (ADR 0019 section 5).
      const goal = input.goals?.[0];
      if (!goal) {
        return { reason: t("noGoals") };
      }
      return {
        widget: {
          type,
          title: null,
          goalId: goal.id,
          goalName: goal.name,
          options: { showTimeLeft: true },
        },
      };
    }
    case "image": {
      const imageId = input.imageIds[0];
      if (!imageId) {
        return { reason: t("noImage") };
      }
      return {
        widget: {
          type,
          title: null,
          imageId,
          options: { fit: "contain", align: "center" },
        },
      };
    }
    case "text":
      return {
        widget: {
          type,
          title: null,
          text: t("text"),
          options: { size: "body", align: "start" },
        },
      };
    case "review": {
      const connectionId = input.reviewConnectionIds?.[0];
      if (!connectionId) {
        return { reason: t("noReviews") };
      }
      return {
        widget: {
          type,
          title: null,
          connectionId,
          dimensions: {},
          imageId: null,
          resourceName: null,
          options: { minRating: 1, requireText: true, showAuthor: true },
        },
      };
    }
    case "clock":
      return {
        widget: {
          type,
          title: null,
          options: {
            showDate: true,
            hour12: false,
            timeZone: null,
            dateStyle: "short",
            showZone: false,
          },
        },
      };
    case "status":
      // Every source of the workspace, with the age of its last sync
      // (ADR 0019 section 7).
      return {
        widget: {
          type,
          title: null,
          options: { connectionIds: null, showAge: true },
        },
      };
    case "countdown":
      return {
        widget: {
          type,
          title: null,
          options: {
            target: defaultCountdownTarget(input.now ?? new Date()),
            timeZone: null,
            showTarget: true,
            doneText: null,
          },
        },
      };
  }
}

/**
 * A new countdown's target: a week from `now` at 10:00, a date the user
 * then changes ("YYYY-MM-DDTHH:mm" from the browser's calendar day).
 */
export function defaultCountdownTarget(now: Date): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}T10:00`;
}
