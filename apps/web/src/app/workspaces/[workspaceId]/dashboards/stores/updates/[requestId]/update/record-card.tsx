import type { ReactNode } from "react";

import type { StoreTemplatePlan } from "@netrics/contracts";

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

export function RecordReview({
  record,
  plan,
  decisions,
  onDecide,
  scope,
}: {
  record: PlanRecord;
  plan: StoreTemplatePlan;
  decisions: Decisions;
  onDecide: (ref: string, choice: Choice | null) => void;
  scope: boolean;
}) {
  const t = useT("storeUpdate");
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
      />
    );
  return (
    <section className="card store-update-record">
      <h3>
        <span className="store-update-kind">{t(`kinds.${record.kind}`)}</span>{" "}
        {record.name}
      </h3>
      {record.recordId === null ? (
        <p className="muted">{t("newRecord")}</p>
      ) : null}
      {record.hasUnpublishedDraft ? (
        <p className="notice warning">{t("unpublishedDraft")}</p>
      ) : null}
      <RecordSummary record={record} />
      {groups.choose.length ? (
        <ItemGroup title={t("groups.choose")}>
          {groups.choose.map((item) => (
            <Decision
              key={item.ref}
              item={item}
              plan={plan}
              choices={[
                ["template", t("useTemplate")],
                ["customer", t("keepMine")],
              ]}
              value={decisions[item.ref]}
              onDecide={onDecide}
            />
          ))}
        </ItemGroup>
      ) : null}
      {groups.removal.length ? (
        <ItemGroup title={t("groups.removal")}>
          {removalGroups(record).map(({ lead, members }) => (
            <Decision
              key={lead.ref}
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
          ))}
        </ItemGroup>
      ) : null}
      {groups.template.length + groups.customer.length ? (
        <details className="store-update-details">
          <summary>
            {t("changes.details", {
              count: groups.template.length + groups.customer.length,
            })}
          </summary>
          {groups.template.length ? (
            <ItemGroup title={t("groups.template")}>
              <Lines
                lines={groups.template.map(
                  (item) =>
                    `${describe(itemSubject(item.ref, itemValue(item)))} · ${t(`change.${item.change}`)}`,
                )}
              />
            </ItemGroup>
          ) : null}
          {groups.customer.length ? (
            <ItemGroup title={t("groups.customer")}>
              <Lines
                lines={groups.customer.map((item) =>
                  describe(itemSubject(item.ref, itemValue(item))),
                )}
              />
            </ItemGroup>
          ) : null}
        </details>
      ) : null}
    </section>
  );
}

/**
 * What the template changes in a record, counted in the customer's words,
 * and how many of the customer's own changes stay (#625).
 */
function RecordSummary({ record }: { record: PlanRecord }) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const { template, kept } = recordChanges(record);
  if (!template.length && !kept) return null;
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  return (
    <>
      {template.length ? (
        <p className="store-update-record-summary">
          {t("changes.fromTemplate", {
            changes: list.format(
              template.map(({ topic, change, count }) =>
                t(`changes.${topic}.${change}`, { count }),
              ),
            ),
          })}
        </p>
      ) : null}
      {kept ? (
        <p className="muted">{t("changes.kept", { count: kept })}</p>
      ) : null}
    </>
  );
}

/** Item lines, each distinct one once, with how often it occurs. */
function Lines({ lines }: { lines: string[] }) {
  const t = useT("storeUpdate");
  return (
    <>
      {distinctLines(lines).map(({ text, count }) => (
        <li key={text}>
          {text}
          {count > 1 ? (
            <span className="muted"> {t("changes.times", { count })}</span>
          ) : null}
        </li>
      ))}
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
 * customer's changes), so it is one acknowledgement for all its items.
 */
function RecordRemoval({
  record,
  decisions,
  onDecide,
}: {
  record: PlanRecord;
  decisions: Decisions;
  onDecide: (ref: string, choice: Choice | null) => void;
}) {
  const t = useT("storeUpdate");
  const detached = record.items.every(
    (item) => decisions[item.ref] === "remove",
  );
  return (
    <section className="card store-update-record">
      <fieldset className="store-update-decision">
        <legend>
          <span className="store-update-kind">{t(`kinds.${record.kind}`)}</span>{" "}
          {record.name}
        </legend>
        <p className="muted">{t("why.scopeRemoval")}</p>
        <div className="store-update-choices">
          <label>
            <input
              type="checkbox"
              name={record.key}
              checked={detached}
              onChange={(event) => {
                for (const item of record.items)
                  onDecide(item.ref, event.target.checked ? "remove" : null);
              }}
            />{" "}
            {t("detach")}
          </label>
        </div>
      </fieldset>
    </section>
  );
}

function ItemGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="store-update-group">
      <h4>{title}</h4>
      <ul>{children}</ul>
    </div>
  );
}
