"use client";

import type { Invitation, WorkspaceRole } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { CodeBlock } from "@netrics/ui/components/code-block";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { Verbatim } from "@netrics/ui/components/verbatim";
import { afterFocusReturn } from "@netrics/ui/lib/final-focus";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { useT } from "@/lib/i18n/client";
import { rolesGrantableBy } from "@/lib/team";

import { useInvite } from "./use-invite";

/*
 * The invite flyout of the Team page (spec "Team", `?invite=1`): "Email"
 * (the focus) and "Role", the roles the reader may give (rolesGrantableBy),
 * Viewer chosen, each with what it may do. URL state of the page (its
 * useFlyoutParam); each opening is a new form (components/form-flyout).
 *
 * With mail the flyout closes after the answer (the notice is useInvite's).
 * The list behind it is read again once it has closed.
 * Without mail it turns into its done state ("Shown once", packages/ui
 * README): the sentence, the link in a CodeBlock with Copy, and "Done".
 * Closing before Copy put the link on the clipboard asks first. The link
 * lives in the panel's state only: the panel leaves once the flyout has
 * closed (after its slide out), and every opening is a new panel, so the
 * link is gone when the flyout closes and never comes back. The done
 * state is no URL state: a reload shows the list.
 */

export type InviteFlyoutProps = {
  workspaceId: string;
  workspaceName: string;
  /** The reader's role: the roles offered are the ones it may give. */
  actorRole: WorkspaceRole;
  /**
   * The open invitations as the page last read them: inviting one of
   * their addresses again replaces it (asked, or refused where the reader
   * may not revoke it).
   */
  openInvitations: readonly Invitation[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function InviteFlyout(props: InviteFlyoutProps) {
  const router = useRouter();
  const opening = useOpenings(props.open);
  // The opening whose flyout has closed and given the focus back: its
  // panel, and the link in it, leave then.
  const [ended, setEnded] = useState(0);
  // The list may have changed while it was open (useInvite's onChanged):
  // read again once it has closed (see use-invite.ts on why not before).
  const owed = useRef(false);
  useEffect(() => {
    if (props.open || opening === 0) return;
    return afterFocusReturn(() => {
      setEnded(opening);
      if (!owed.current) return;
      owed.current = false;
      router.refresh();
    });
  }, [props.open, opening, router]);
  if (opening === 0 || ended === opening) return null;
  return (
    <InvitePanel
      key={opening}
      {...props}
      onChanged={() => {
        owed.current = true;
      }}
    />
  );
}

function InvitePanel({
  workspaceId,
  workspaceName,
  actorRole,
  open,
  onOpenChange,
  openInvitations,
  onChanged,
}: InviteFlyoutProps & { onChanged: () => void }) {
  const t = useT("workspace.team");
  const f = useT("workspace.team.inviteFlyout");
  const common = useT("common");
  const sentences = useT("common.roleSentences");
  const formId = `${useId()}invite`;
  const invite = useInvite(workspaceId, {
    actorRole,
    open: openInvitations,
    onChanged,
  });
  const roles = rolesGrantableBy(actorRole);
  // Sent: nothing is unsaved, the flyout closes.
  const [settled, setSettled] = useState(false);
  const done = invite.link !== null;
  const flyout = useFormFlyout({
    open,
    dirty: done ? !invite.copied : !settled && invite.dirty,
    busy: invite.pending,
    onClose: () => onOpenChange(false),
    discard: done
      ? {
          title: f("uncopiedTitle"),
          text: f("uncopiedText"),
          confirm: f("uncopiedConfirm"),
          cancel: f("uncopiedCancel"),
        }
      : { title: f("discardTitle"), text: f("discardText") },
  });
  // The done state replaces the form and its button: the sentence takes
  // the focus, so it is read at once and Tab reaches Copy next.
  const sentence = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done) sentence.current?.focus();
  }, [done]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((await invite.submit()) !== "sent") return;
    setSettled(true);
    flyout.closeWhenClean();
  }

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={t("invite")}
        description={workspaceName}
        icon={<Icon name="team" size={18} />}
        closeLabel={common("close")}
        data-testid="invite-flyout"
        footer={
          done ? (
            <Button onClick={flyout.requestClose}>{f("done")}</Button>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={invite.pending}
                onClick={flyout.requestClose}
              >
                {common("cancel")}
              </Button>
              <Button type="submit" form={formId} loading={invite.pending}>
                {t("invite")}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <div className="flex min-w-0 flex-col gap-4">
            <p ref={sentence} tabIndex={-1} className="m-0 outline-none">
              {f.rich("linkSentence", {
                email: <Verbatim key="email">{invite.email}</Verbatim>,
              })}
            </p>
            <CodeBlock
              code={invite.link ?? ""}
              label={f("linkLabel")}
              copyLabel={f("copy")}
              copiedLabel={f("copied")}
              copyFailedLabel={f("copyFailed")}
              maxHeight="small"
              onCopy={invite.markCopied}
            />
          </div>
        ) : (
          <form
            id={formId}
            className="flex min-w-0 flex-col gap-5"
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            <FormFailure title={invite.error} attempt={invite.attempt} />
            <Field
              label={f("email")}
              {...(invite.emailError ? { error: invite.emailError } : {})}
            >
              <Input
                type="email"
                name="email"
                autoComplete="off"
                spellCheck={false}
                value={invite.email}
                disabled={invite.pending}
                onChange={(event) => invite.setEmail(event.target.value)}
              />
            </Field>
            <CardOptionGroup
              label={f("role")}
              columns={1}
              value={invite.role}
              onValueChange={(next) => invite.setRole(next as WorkspaceRole)}
              disabled={invite.pending}
            >
              {roles.map((role) => (
                <CardOption
                  key={role}
                  value={role}
                  title={t(`roleNames.${role}`)}
                  description={sentences(role)}
                />
              ))}
            </CardOptionGroup>
          </form>
        )}
      </GuardedFlyout>
      {flyout.dialog}
      {invite.dialog}
    </>
  );
}
