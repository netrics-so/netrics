import type { StoreTemplatePlan } from "@netrics/contracts";
import { RadioGroup } from "@netrics/ui/components/radio-group";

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

/**
 * One item the customer decides on, as a RadioGroup: named by the item's
 * text, described by why it is asked (and the widgets a slide takes with
 * it), each answer with the version it keeps where the two differ. No
 * answer is chosen for the customer. `id` reaches the radiogroup, the
 * target of its "Before you continue" line.
 */
export function Decision({
  id,
  item,
  members = [item],
  plan,
  choices,
  value,
  onDecide,
}: {
  id: string;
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
  const label = describe(itemSubject(item.ref, itemValue(item)));
  // A conflict shows a version under its answer where the two read
  // differently, unless it reads as the group's name already (the
  // template's version usually does).
  const versions: Partial<Record<Choice, string>> =
    item.outcome === "choose" && ours !== theirs
      ? {
          ...(theirs !== label ? { template: theirs } : {}),
          ...(ours !== label ? { customer: ours } : {}),
        }
      : {};
  const reason =
    why.kind === "removedDataset"
      ? why.dataset
        ? t("why.removedDataset", { dataset: why.dataset })
        : t("why.removedDatasetUnknown")
      : t(`why.${why.kind}`);
  const widgets = along.length
    ? t("withWidgets", {
        count: along.length,
        names: new Intl.ListFormat(locale, { type: "conjunction" }).format(
          along.map((member) =>
            describe(itemSubject(member.ref, itemValue(member))),
          ),
        ),
      })
    : null;
  return (
    <RadioGroup
      id={id}
      label={label}
      // Two sentences: why it is asked, then what goes along with it.
      description={widgets ? `${reason} ${widgets}` : reason}
      options={choices.map(([choice, answer]) => ({
        value: choice,
        label: answer,
        ...(versions[choice] ? { description: versions[choice] } : {}),
      }))}
      value={value ?? null}
      onValueChange={(next) => {
        if (next) onDecide(item.ref, next as Choice);
      }}
    />
  );
}
