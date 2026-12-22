"use client";

import type { Member, WorkspaceRole } from "@netrics/contracts";
import { Avatar } from "@netrics/ui/components/avatar";
import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { useId, useState, type FormEvent } from "react";

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
  useUnchangedReason,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { RelativeTime } from "@/components/page/relative-time";
import { useLocale, useT } from "@/lib/i18n/client";
import { memberMenu, roleOptionsForTarget } from "@/lib/team";

import type { RoleChangeOutcome } from "./use-member-actions";

/*
 * The member flyout of the Team page (spec "Team", `?member=<userId>`):
 * the person's role, and for one who may change it the roles they may
 * give, each with what it may do. URL state of the list (the table's
 * useFlyoutParam); each opening is a new form (components/form-flyout),
 * the last member stays in sight while it closes. "Change role" asks
 * through the page (useMemberActions) and closes after it; 409
 * last_owner is the flyout's Banner with the choice kept.
 */

export type MemberFlyoutProps = {
  /** The member shown; null while closed. */
  member: Member | null;
  actor: { userId: string; role: WorkspaceRole };
  /** The shown member is the workspace's one owner. */
  onlyOwner: boolean;
  /** A request for the shown member runs. */
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onChangeRole: (
    member: Member,
    role: WorkspaceRole,
  ) => Promise<RoleChangeOutcome>;
  /**
   * The page's Remove (its question and request): true when the flyout is
   * done (removed, or found changed by a 403 or 404).
   */
  onRemove: (member: Member) => Promise<boolean>;
};

export function MemberFlyout(props: MemberFlyoutProps) {
  const open = props.member !== null;
  const [shown, setShown] = useState<Member | null>(props.member);
  if (props.member !== null && props.member !== shown) setShown(props.member);
  const opening = useOpenings(open);
  const current = props.member ?? shown;
  if (opening === 0 || current === null) return null;
  return <MemberPanel key={opening} {...props} open={open} current={current} />;
}

function MemberPanel({
  actor,
  onlyOwner,
  busy,
  onOpenChange,
  onChangeRole,
  onRemove,
  open,
  current: member,
}: MemberFlyoutProps & { open: boolean; current: Member }) {
  const t = useT("workspace.team");
  const common = useT("common");
  const sentences = useT("common.roleSentences");
  const locale = useLocale();
  const formId = `${useId()}member`;
  const menu = memberMenu({ actor, target: member, onlyOwner });
  const mayChange = menu.changeRole;
  const options = roleOptionsForTarget(actor.role, member.role);
  const [role, setRole] = useState<WorkspaceRole>(member.role);
  const [failure, setFailure] = useState<{
    message: string;
    attempt: number;
  } | null>(null);
  // Changed, removed, or found changed elsewhere: nothing is unsaved.
  const [settled, setSettled] = useState(false);
  const changed = role !== member.role;
  const flyout = useFormFlyout({
    open,
    dirty: mayChange && !settled && changed,
    busy,
    onClose: () => onOpenChange(false),
    discard: { title: t("flyout.discardTitle"), text: t("flyout.discardText") },
  });
  const unchanged = useUnchangedReason(changed);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mayChange || unchanged !== null || busy) return;
    const outcome = await onChangeRole(member, role);
    if (outcome.kind === "failed") {
      setFailure((last) => ({
        message: outcome.message,
        attempt: (last?.attempt ?? 0) + 1,
      }));
      return;
    }
    if (outcome.kind === "cancelled") return;
    setSettled(true);
    flyout.closeWhenClean();
  }

  async function remove() {
    if (!(await onRemove(member))) return;
    setSettled(true);
    flyout.closeWhenClean();
  }

  const removable = mayChange && menu.remove !== false;
  // Who could change it: for an owner's own row only another owner, and
  // for the only owner nobody until there is another.
  const readOnlyLine =
    member.userId === actor.userId
      ? actor.role !== "owner"
        ? t("flyout.readOnlySelf")
        : onlyOwner
          ? t("onlyOwner")
          : t("flyout.readOnlySelfOwner")
      : member.role === "owner" && actor.role === "admin"
        ? t("flyout.readOnlyOwner")
        : t("flyout.readOnly");

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={member.displayName}
        description={member.email}
        icon={<Avatar name={member.displayName} aria-hidden="true" />}
        closeLabel={common("close")}
        data-testid="member-flyout"
        footerStart={
          removable ? (
            <Button
              variant="ghost"
              icon="trash"
              disabled={busy || menu.remove === "only-owner"}
              {...(menu.remove === "only-owner"
                ? { disabledReason: t("onlyOwner") }
                : {})}
              onClick={() => void remove()}
            >
              {t("remove")}
            </Button>
          ) : undefined
        }
        footer={
          mayChange ? (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={flyout.requestClose}
              >
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={busy}
                disabled={unchanged !== null}
                {...(unchanged !== null ? { disabledReason: unchanged } : {})}
              >
                {t("flyout.save")}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {common("close")}
            </Button>
          )
        }
      >
        {mayChange ? (
          <form
            id={formId}
            className="flex min-w-0 flex-col gap-5"
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            <FormFailure
              title={failure?.message ?? null}
              {...(failure ? { attempt: failure.attempt } : {})}
            />
            <CardOptionGroup
              label={t("flyout.roleLabel")}
              columns={1}
              value={role}
              onValueChange={(next) => setRole(next as WorkspaceRole)}
              disabled={busy}
            >
              {options.map((option) => (
                <CardOption
                  key={option}
                  value={option}
                  title={t(`roleNames.${option}`)}
                  description={sentences(option)}
                />
              ))}
            </CardOptionGroup>
          </form>
        ) : (
          <div className="flex min-w-0 flex-col gap-5">
            <KeyValueList
              items={[
                {
                  id: "joined",
                  term: t("flyout.joined"),
                  value: (
                    <RelativeTime value={member.createdAt} locale={locale} />
                  ),
                },
                {
                  id: "role",
                  term: t("flyout.role"),
                  value: t(`roleNames.${member.role}`),
                  description: sentences(member.role),
                },
              ]}
            />
            <p className="m-0 text-[13px] text-ink-muted">{readOnlyLine}</p>
          </div>
        )}
      </GuardedFlyout>
      {flyout.dialog}
    </>
  );
}
