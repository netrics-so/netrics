"use client";

import {
  createInvitationRequestSchema,
  type Invitation,
  type WorkspaceRole,
} from "@netrics/contracts";
import { canManageMember } from "@netrics/domain";
import { Verbatim } from "@netrics/ui/components/verbatim";
import { createElement, useRef, useState, type ReactNode } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { ApiError, apiErrorMessage, createInvitation } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * The invite flyout's form (spec "Team", "Invite flyout"): an address and
 * a role, one request, and what the answer says.
 *
 * - With mail the server sends the invitation: a notice names the
 *   address ("Invitation sent to …").
 * - Without mail the answer carries the invitation's link (`inviteUrl`).
 *   It is a secret that grants access to the workspace, and the server
 *   gives it once: it is held in this hook's state and nowhere else (not
 *   in the URL or the history's state, not in a notice, a storage, a log
 *   or an attribute) and dropped by reset() and with the component that
 *   holds the hook (the flyout's panel, which leaves with the flyout).
 *
 * An address with an open invitation: inviting it again replaces that
 * invitation (the server revokes it, and its link stops working). Where
 * the reader may not revoke it (an owner invitation, for an admin) the
 * field says so and nothing is sent; where it may, the flyout asks first
 * and Cancel keeps the earlier one. The server checks again: 403
 * invitation_not_replaceable is the same field error (the page's list
 * was older), and the list is read again.
 *
 * Refusals: 409 membership_exists is the email field's error; 502
 * email_delivery_failed (the invitation was made, its mail not sent) and
 * 403 the form's Banner; anything else the Banner with the API's words.
 *
 * Whatever may have changed the list (a success, 502, 403, no answer) is
 * told to `onChanged`, and the caller reads the list again once the
 * flyout has closed, not while it stays open: a router.refresh() while
 * the flyout's entry stays and a later Back to the list left the page's
 * search parameters behind the URL in Next 16.4 (the member flyout's
 * `?member=` then opened nothing until a reload). The server decides who may invite whom:
 * the flyout only offers the roles the reader may give.
 */

/** What a submit came to: mailed, the link shown, or nothing (refused). */
export type InviteOutcome = "sent" | "link" | null;

export type Invite = {
  email: string;
  setEmail(value: string): void;
  role: WorkspaceRole;
  setRole(role: WorkspaceRole): void;
  /** Something typed or chosen and not yet sent (false once a link shows). */
  dirty: boolean;
  /** The request runs. */
  pending: boolean;
  emailError: string | null;
  /** A failure that belongs to no field (the form's Banner). */
  error: string | null;
  /** Counts the failures told, so the same words again are told again. */
  attempt: number;
  /** The invitation link when the answer carried one; this state only. */
  link: string | null;
  /** The link reached the clipboard. */
  copied: boolean;
  markCopied(): void;
  submit(): Promise<InviteOutcome>;
  /** Drops everything, the link too: the form as it opened. */
  reset(): void;
};

const ROLE_FIRST: WorkspaceRole = "viewer";
const emailSchema = createInvitationRequestSchema.shape.email;

export type InviteOptions = {
  /** The reader's role: which open invitations it may replace. */
  actorRole?: WorkspaceRole;
  /** The workspace's open invitations as the page last read them. */
  open?: readonly Invitation[];
  /**
   * The workspace's invitations (or the reader's role) may have changed:
   * the caller reads the list again once the flyout has closed.
   */
  onChanged?: () => void;
};

export function useInvite(
  workspaceId: string,
  { actorRole = "viewer", open = [], onChanged = () => {} }: InviteOptions = {},
): Invite & { dialog: ReactNode } {
  const t = useT("workspace.team.inviteFlyout");
  const team = useT("workspace.team");
  const common = useT("common");
  const confirm = useConfirmation();
  const locale = useLocale();
  const notify = useNotify();
  const [email, setEmailValue] = useState("");
  const [role, setRole] = useState<WorkspaceRole>(ROLE_FIRST);
  const [pending, setPending] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    message: string;
    attempt: number;
  } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // One request at a time: a second press while one runs sends nothing.
  const sending = useRef(false);

  function fail(message: string) {
    setFailure((last) => ({ message, attempt: (last?.attempt ?? 0) + 1 }));
  }

  async function submit(): Promise<InviteOutcome> {
    if (sending.current || link !== null) return null;
    const address = email.trim();
    if (address === "") {
      setEmailError(t("emailEmpty"));
      return null;
    }
    if (!emailSchema.safeParse(address).success) {
      setEmailError(t("emailInvalid"));
      return null;
    }
    sending.current = true;
    setEmailError(null);
    // An open invitation for the address is replaced by this one (the
    // server revokes it): refused where the reader may not revoke it,
    // asked where it may. The server decides again (403
    // invitation_not_replaceable, below).
    const lower = address.toLowerCase();
    const earlier = open.find((each) => each.email.toLowerCase() === lower);
    if (earlier) {
      if (!canManageMember(actorRole, earlier.role, "add")) {
        setEmailError(t("notReplaceable", { email: address }));
        sending.current = false;
        return null;
      }
      const sure = await confirm.ask({
        title: t("replaceTitle", { email: address }),
        text: t.rich("replaceText", {
          email: createElement(Verbatim, { key: "email", children: address }),
          role: team(`roleNames.${earlier.role}`),
        }),
        confirm: t("replaceConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) {
        sending.current = false;
        return null;
      }
    }
    setPending(true);
    setFailure(null);
    try {
      const { invitation, inviteUrl } = await createInvitation(
        workspaceId,
        address,
        role,
      );
      onChanged();
      if (inviteUrl === null) {
        notify({
          kind: "success",
          title: t("sent", { email: invitation.email }),
        });
        return "sent";
      }
      // The address as the server keeps it (lower case), for the sentence.
      setEmailValue(invitation.email);
      setLink(inviteUrl);
      return "link";
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.status === 409 && cause.code === "membership_exists") {
          setEmailError(t("memberExists", { email: address }));
          return null;
        }
        if (cause.status === 502 && cause.code === "email_delivery_failed") {
          // Made, not mailed: its row is in the list read again.
          fail(t("deliveryFailed"));
          onChanged();
          return null;
        }
        if (
          cause.status === 403 &&
          cause.code === "invitation_not_replaceable"
        ) {
          // The list was older than the server's: its open invitation is
          // one the reader may not revoke.
          setEmailError(t("notReplaceable", { email: address }));
          onChanged();
          return null;
        }
        if (cause.status === 403) {
          fail(t("forbidden"));
          onChanged();
          return null;
        }
        fail(apiErrorMessage(cause, locale));
        return null;
      }
      fail(apiErrorMessage(cause, locale));
      // No answer (the connection dropped): the invitation may have been
      // made, so the list is read again.
      onChanged();
      return null;
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  function reset() {
    setEmailValue("");
    setRole(ROLE_FIRST);
    setEmailError(null);
    setFailure(null);
    setLink(null);
    setCopied(false);
  }

  return {
    email,
    setEmail: (value) => {
      setEmailValue(value);
      setEmailError(null);
    },
    role,
    setRole,
    dirty: link === null && (email.trim() !== "" || role !== ROLE_FIRST),
    pending,
    emailError,
    error: failure?.message ?? null,
    attempt: failure?.attempt ?? 0,
    link,
    copied,
    markCopied: () => setCopied(true),
    submit,
    reset,
    /** The replace question: render it beside the flyout. */
    dialog: confirm.dialog,
  };
}
