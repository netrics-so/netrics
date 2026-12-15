import type { StoreTemplatePlan } from "@netrics/contracts";

import { useLocale, useT } from "@/lib/i18n/client";
import {
  itemSubject,
  itemValue,
  whyAsked,
  type Choice,
  type Decisions,
  type PlanItem,
} from "@/lib/store-updates";

import { useDescribe } from "./wording";

/** Decisions with `choice` for `ref`, or without it for null. */
export function withChoice(
  decisions: Decisions,
  ref: string,
  choice: Choice | null,
): Decisions {
  const next = { ...decisions };
  if (choice === null) delete next[ref];
  else next[ref] = choice;
  return next;
}

export function Decision({
  item,
  members = [item],
  plan,
  choices,
  value,
  onDecide,
}: {
  item: PlanItem;
  /**
   * The items the choice applies to: a slide's widgets with the slide
   * (#783), named under it. The item itself by default.
   */
  members?: PlanItem[];
  plan: StoreTemplatePlan;
  choices: [Choice, string][];
  value: Choice | undefined;
  onDecide: (ref: string, choice: Choice) => void;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const describe = useDescribe();
  const along = members.filter((member) => member !== item);
  const why = whyAsked(item, plan);
  const ours =
    item.current === undefined
      ? t("absent")
      : describe(itemSubject(item.ref, item.current));
  const theirs =
    item.next === undefined
      ? t("absent")
      : describe(itemSubject(item.ref, item.next));
  return (
    <li>
      <fieldset className="store-update-decision">
        <legend>
          <ItemText item={item} />
        </legend>
        <p className="muted">
          {why.kind === "removedDataset"
            ? why.dataset
              ? t("why.removedDataset", { dataset: why.dataset })
              : t("why.removedDatasetUnknown")
            : t(`why.${why.kind}`)}
        </p>
        {along.length ? (
          <p className="muted">
            {t("withWidgets", {
              count: along.length,
              names: new Intl.ListFormat(locale, {
                type: "conjunction",
              }).format(
                along.map((member) =>
                  describe(itemSubject(member.ref, itemValue(member))),
                ),
              ),
            })}
          </p>
        ) : null}
        {item.outcome === "choose" && ours !== theirs ? (
          <ul className="store-update-values">
            <li>{t("templateValue", { text: theirs })}</li>
            <li>{t("yourValue", { text: ours })}</li>
          </ul>
        ) : null}
        <div className="store-update-choices">
          {choices.map(([choice, label]) => (
            <label key={choice}>
              <input
                type="radio"
                name={item.ref}
                value={choice}
                checked={value === choice}
                onChange={() => onDecide(item.ref, choice)}
              />{" "}
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </li>
  );
}

function ItemText({ item }: { item: PlanItem }) {
  const describe = useDescribe();
  return <span>{describe(itemSubject(item.ref, itemValue(item)))}</span>;
}
