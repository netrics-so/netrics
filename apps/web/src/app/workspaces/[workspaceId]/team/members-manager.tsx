"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { canManageMember } from "@netrics/domain";
import type { Invitation, WorkspaceRole } from "@netrics/contracts";

import { apiErrorMessage, createInvitation, revokeInvitation } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { rolesGrantableBy } from "@/lib/team";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

export function InviteMemberForm({
  workspaceId,
  actorRole,
}: {
  workspaceId: string;
  actorRole: WorkspaceRole;
}) {
  const locale = useLocale();
  const t = useT("members");
  const roles = useT("common.roles");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    email: string;
    inviteUrl: string | null;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const grantable = rolesGrantableBy(actorRole);
  // The header's "Invite member" links to ?invite=1, the invite flyout of
  // Task 21; until then it brings the reader to this form.
  const inviteAsked = useSearchParams().get("invite") === "1";
  const email = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!inviteAsked) return;
    email.current?.scrollIntoView({ block: "center" });
    email.current?.focus();
  }, [inviteAsked]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setError(null);
    setResult(null);
    setPending(true);
    const form = new FormData(formEl);
    try {
      const { invitation, inviteUrl } = await createInvitation(
        workspaceId,
        String(form.get("email") ?? ""),
        String(form.get("role")) as WorkspaceRole,
      );
      setResult({ email: invitation.email, inviteUrl });
      formEl.reset();
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <form className="inline" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="invite-email">{t("inviteEmail")}</label>
          <input
            ref={email}
            id="invite-email"
            name="email"
            type="email"
            required
            disabled={pending}
          />
        </div>
        <div className="field">
          <label htmlFor="invite-role">{t("role")}</label>
          <select
            id="invite-role"
            name="role"
            defaultValue="viewer"
            disabled={pending}
          >
            {grantable.map((role) => (
              <option key={role} value={role}>
                {roles(role)}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={pending}>
          {pending ? t("inviting") : t("invite")}
        </button>
      </form>
      {error ? <div className="error">{error}</div> : null}
      {result ? (
        result.inviteUrl ? (
          <div className="stack">
            <p className="muted">{t("noEmail", { email: result.email })}</p>
            <input
              readOnly
              value={result.inviteUrl}
              aria-label={t("inviteLink")}
              className="copy-link"
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        ) : (
          <p className="muted">{t("sent", { email: result.email })}</p>
        )
      ) : null}
    </>
  );
}

function InvitationRow({
  workspaceId,
  invitation,
  actorRole,
}: {
  workspaceId: string;
  invitation: Invitation;
  actorRole: WorkspaceRole;
}) {
  const locale = useLocale();
  const t = useT("members");
  const roles = useT("common.roles");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const mayRevoke = canManageMember(actorRole, invitation.role, "add");
  // A date for the viewer, in the viewer's zone (#745): not the zone of the
  // machine that renders it.
  const timeZone = useViewerTimeZone();
  const expires = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone,
  }).format(new Date(invitation.expiresAt));

  async function revoke() {
    setError(null);
    setPending(true);
    try {
      await revokeInvitation(workspaceId, invitation.id);
      router.refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="row">
      <span>
        {invitation.email}{" "}
        <span className="muted">
          {invitation.invitedByName
            ? t("invitedAsBy", {
                role: roles(invitation.role),
                inviter: invitation.invitedByName,
                date: expires,
              })
            : t("invitedAs", { role: roles(invitation.role), date: expires })}
        </span>
      </span>
      <span className="value">
        {mayRevoke ? (
          <button type="button" onClick={revoke} disabled={pending}>
            {pending ? t("revoking") : t("revoke")}
          </button>
        ) : null}
        {error ? <span className="error">{error}</span> : null}
      </span>
    </div>
  );
}

/**
 * The open invitations and the invite form, under the members table
 * until Task 21 rebuilds them as the Invitations table and the invite
 * flyout (shown only to a role that may invite).
 */
export function MembersManager({
  workspaceId,
  actorRole,
  invitations,
}: {
  workspaceId: string;
  actorRole: WorkspaceRole;
  invitations: Invitation[];
}) {
  const t = useT("members");
  return (
    // TASK 21 DELETES this test id with the card (and the visual states'
    // axe exclusion of it, e2e/visual/admin.visual.spec.ts).
    <div className="card" data-testid="team-invitations-legacy">
      <h2>{t("pendingInvitations")}</h2>
      {invitations.map((invitation) => (
        <InvitationRow
          key={invitation.id}
          workspaceId={workspaceId}
          invitation={invitation}
          actorRole={actorRole}
        />
      ))}
      <InviteMemberForm workspaceId={workspaceId} actorRole={actorRole} />
    </div>
  );
}
