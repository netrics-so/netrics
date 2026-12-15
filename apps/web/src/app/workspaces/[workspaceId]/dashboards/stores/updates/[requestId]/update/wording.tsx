import { useT } from "@/lib/i18n/client";
import type { ItemSubject } from "@/lib/store-updates";

const STEP_TYPES = {
  select: "select",
  rename: "rename",
  cast: "cast",
  replace: "replace",
  filter: "filter",
  calculate: "calculate",
  deduplicate: "deduplicate",
  append: "append",
  join: "join",
  group: "group",
  source: "source",
} as const;
const AGGREGATIONS = {
  sum: "sum",
  count: "count",
  distinct_count: "distinct_count",
  avg: "avg",
  min: "min",
  max: "max",
  last: "lastAggregate",
  any: "any",
  all: "all",
} as const;
const WIDGET_TYPES = [
  "measure",
  "metric",
  "line",
  "bar",
  "table",
  "compare",
  "gauge",
  "image",
  "text",
  "clock",
  "status",
  "countdown",
  "review",
] as const;
const known = <T extends string>(
  options: Readonly<Record<string, T>>,
  key: string,
): T | undefined =>
  Object.prototype.hasOwnProperty.call(options, key) ? options[key] : undefined;

/** One line per item, from its value: what it is and its name. */
export function useDescribe() {
  const t = useT("storeUpdate"),
    data = useT("data");
  return (subject: ItemSubject): string => {
    switch (subject.kind) {
      case "measure": {
        const how =
          subject.how.kind === "aggregate"
            ? (() => {
                const key = known(AGGREGATIONS, subject.how.op);
                return key ? data(key) : subject.how.op;
              })()
            : t(`item.${subject.how.kind}`);
        return t("item.measure", { name: subject.name, how });
      }
      case "dimension":
        return t("item.dimension", { name: subject.name });
      case "step": {
        const key = known(STEP_TYPES, subject.type);
        const type = key ? data(key) : subject.type;
        return subject.name
          ? t("item.step", { type, name: subject.name })
          : t("item.stepUnnamed", { type });
      }
      case "output":
        return t("item.output", { name: subject.name });
      case "relationship":
        return t("item.relationship");
      case "widget": {
        const type = (WIDGET_TYPES as readonly string[]).includes(subject.type)
          ? t(`widgetTypes.${subject.type as (typeof WIDGET_TYPES)[number]}`)
          : t("widgetTypes.widget");
        return subject.title
          ? t("item.widget", { title: subject.title, type })
          : t("item.widgetUntitled", { type });
      }
      case "filter":
        return t("item.filter", { name: subject.name });
      case "slide":
        return subject.name
          ? t("item.slide", { name: subject.name })
          : t("item.slideUntitled");
      case "setting":
        return t("item.setting", { name: subject.name });
    }
  };
}
