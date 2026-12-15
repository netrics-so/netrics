import type { ReactNode } from "react";

import type { StoreTemplatePlan } from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useLocale, useT } from "@/lib/i18n/client";
import {
  distinctLines,
  groupItems,
  itemSubject,
  itemValue,
  recordChanges,
  removalGroups,
  type Choice,
  type Decisions,
  type PlanRecord,
} from "@/lib/store-updates";

import { Decision } from "./decisions";
import { useDescribe } from "./wording";

/**
 * One record of the plan as a Card (spec "A template update", Review):
 * named by the record, its kind and state as chips, what the template
 * changes in counts under the name, then each item that asks for a
 * decision as a RadioGroup, grouped ("Your choice", "Proposed for
 * removal"), and every other item behind a Disclosure. A record with
 * nothing to show renders nothing. `idOf` gives a decision's id (its
 * lead item's ref), the target of its "Before you continue" line.
 */
export function RecordReview({
  record,
  plan,
  decisions,
  onDecide,
  scope,
  idOf,
}: {
  record: PlanRecord;
  plan: StoreTemplatePlan;
  decisions: Decisions;
  onDecide: (ref: string, choice: Choice | null) => void;
  scope: boolean;
  idOf: (lead: string) => string;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const describe = useDescribe();
  const groups = groupItems(record);
  const shown =
    groups.choose.length +
    groups.removal.length +
    groups.template.length +
    groups.customer.length;
  if (shown === 0) return null;
  if (scope && isWholeRemoval(record))
    return (
      <RecordRemoval
        record={record}
        decisions={decisions}
        onDecide={onDecide}
        id={idOf(record.key)}
      />
    );
  const { template, kept } = recordChanges(record);
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const changes = template.length
    ? t("changes.fromTemplate", {
        changes: list.format(
          template.map(({ topic, change, count }) =>
            t(`changes.${topic}.${change}`, { count }),
          ),
        ),
      })
    : undefined;
  const details = groups.template.length + groups.customer.length;
  return (
    <Card
      title={record.name}
      {...(changes ? { description: changes } : {})}
      actions={<RecordChips record={record} />}
      data-testid="update-record"
    >
      {kept ? (
        <p className="m-0 text-[13px] leading-5 text-ink-muted">
          {t("changes.kept", { count: kept })}
        </p>
      ) : null}
      {groups.choose.length ? (
        <ItemGroup title={t("groups.choose")}>
          {groups.choose.map((item) => (
            <li key={item.ref} className={ROW}>
              <Decision
                id={idOf(item.ref)}
                item={item}
                plan={plan}
                choices={[
                  ["template", t("useTemplate")],
                  ["customer", t("keepMine")],
                ]}
                value={decisions[item.ref]}
                onDecide={onDecide}
              />
            </li>
          ))}
        </ItemGroup>
      ) : null}
      {groups.removal.length ? (
        <ItemGroup title={t("groups.removal")}>
          {removalGroups(record).map(({ lead, members }) => (
            <li key={lead.ref} className={ROW}>
              <Decision
                id={idOf(lead.ref)}
                item={lead}
                members={members}
                plan={plan}
                choices={[
                  ["remove", t("remove")],
                  ["keep", t("keep")],
                ]}
                value={
                  members.every(
                    (member) => decisions[member.ref] === decisions[lead.ref],
                  )
                    ? decisions[lead.ref]
                    : undefined
                }
                onDecide={(_, choice) => {
                  for (const member of members) onDecide(member.ref, choice);
                }}
              />
            </li>
          ))}
        </ItemGroup>
      ) : null}
      {details ? (
        <Disclosure
          label={t("changes.details", { count: details })}
          data-testid="record-details"
        >
          {groups.template.length ? (
            <DetailGroup
              title={t("groups.template")}
              lines={groups.template.map(
                (item) =>
                  `${describe(itemSubject(item.ref, itemValue(item)))} · ${t(`change.${item.change}`)}`,
              )}
            />
          ) : null}
          {groups.customer.length ? (
            <DetailGroup
              title={t("groups.customer")}
              lines={groups.customer.map((item) =>
                describe(itemSubject(item.ref, itemValue(item))),
              )}
            />
          ) : null}
        </Disclosure>
      ) : null}
    </Card>
  );
}

/** A decision's row in its group: a hairline between rows. */
const ROW = "py-3 first:pt-0 last:pb-0";

/** The record's kind, and whether it is new or holds unpublished work. */
function RecordChips({ record }: { record: PlanRecord }) {
  const t = useT("storeUpdate");
  return (
    <>
      {record.hasUnpublishedDraft ? (
        <StatusChip tone="warning">{t("unpublishedDraft")}</StatusChip>
      ) : null}
      {record.recordId === null ? (
        <StatusChip tone="ok">{t("newRecord")}</StatusChip>
      ) : null}
      <StatusChip tone="neutral">{t(`kinds.${record.kind}`)}</StatusChip>
    </>
  );
}

/** A record whose every item is proposed for removal. */
export const isWholeRemoval = (record: PlanRecord) =>
  record.items.length > 0 &&
  record.items.every((item) => item.outcome === "propose_removal");

/**
 * The preparation of a connection the install no longer reads: removing
 * and keeping both detach it from the template (it stays, with the
 * customer's changes), so it is one acknowledgement for all its items:
 * one "Detach" Checkbox, not a RadioGroup.
 */
function RecordRemoval({
  record,
  decisions,
  onDecide,
  id,
}: {
  record: PlanRecord;
  decisions: Decisions;
  onDecide: (ref: string, choice: Choice | null) => void;
  id: string;
}) {
  const t = useT("storeUpdate");
  const detached = record.items.every(
    (item) => decisions[item.ref] === "remove",
  );
  return (
    <Card
      title={record.name}
      description={t("why.scopeRemoval")}
      actions={<RecordChips record={record} />}
      data-testid="update-record"
    >
      <Checkbox
        id={id}
        label={t("detach")}
        checked={detached}
        onCheckedChange={(checked) => {
          for (const item of record.items)
            onDecide(item.ref, checked ? "remove" : null);
        }}
      />
    </Card>
  );
}

/** A group of decisions under its small heading. */
function ItemGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h4 className="eyebrow m-0 text-ink-muted">{title}</h4>
      <ul className="m-0 flex list-none flex-col divide-y divide-line-soft p-0">
        {children}
      </ul>
    </div>
  );
}

/** Item lines in the details, each distinct one once, with how often. */
function DetailGroup({ title, lines }: { title: string; lines: string[] }) {
  const t = useT("storeUpdate");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h4 className="m-0 text-[13px] leading-5 font-semibold text-ink">
        {title}
      </h4>
      <ul className="m-0 flex list-disc flex-col gap-1 ps-4">
        {distinctLines(lines).map(({ text, count }) => (
          <li key={text}>
            {text}
            {count > 1 ? <> {t("changes.times", { count })}</> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
