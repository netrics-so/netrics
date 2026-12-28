"use client";

import { useRef, useState } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { useConfirmation } from "@/components/confirm-dialog";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { useNewWorkspaceFlyout } from "@/components/shell/new-workspace-flyout";
import { ApiError, apiErrorMessage, deleteWorkspace } from "@/lib/api";
import { keepDeletedWorkspace } from "@/lib/deleted-workspace";
import { homeHref } from "@/lib/entry-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { announceLeave } from "@/lib/leave-check";
import { useNotify } from "@/lib/notify/notify-provider";
import { refusedAction } from "@/lib/refused-action";

import { DELETE_CARD_ID } from "./settings-draft";

/*
 * The danger zone (spec "Settings"), for owners (`workspace:delete`):
 * one sentence on what goes and "Delete workspace". The question names
 * the workspace and what is deleted, says it cannot be undone, starts in
 * the field where its name is typed, and keeps its own "Delete
 * workspace" disabled until the name matches exactly (the same letters
 * and case; spaces around it do not count, as the server compares it
 * too: confirm-dialog's typedNameMatches). Cancel and Escape are the
 * default answers. One request, however often the buttons are pressed.
 *
 * Success is a full load of `/`: nothing of the deleted workspace stays
 * in the client's caches, and `/` opens another workspace of the person's
 * (the server never deletes their only one, #855), where a notice says
 * which workspace was deleted (lib/deleted-workspace). Unsaved changes
 * in the form are dropped without a question: the page's leave guards
 * are told the page is left before the load. The server's
 * refusals are said as the card's error line and as a notice:
 *
 * - 409 `workspace_busy`: nothing was deleted, try again;
 * - 409 `workspace_last` (the person left their other workspace
 *   meanwhile), 403 (no longer an owner), 400 `workspace_name_mismatch`
 *   (renamed meanwhile), 404 (deleted by another owner): the page is
 *   read again, which shows what is true now (the form takes the
 *   server's name, so the next question asks for it);
 * - 429: the message, nothing changed; no answer at all: reload to see
 *   whether it was deleted (the request may have arrived).
 *
 * The person's only workspace: the button is disabled with the reason,
 * and "New workspace" opens the shell's flyout.
 */
export function DeleteWorkspaceCard({
  workspaceId,
  name,
  onlyWorkspace,
  userId,
}: {
  workspaceId: string;
  /** The workspace's name as the server holds it now. */
  name: string;
  onlyWorkspace: boolean;
  /** The person deleting: whose next page says it was deleted. */
  userId: string;
}) {
  const t = useT("workspaceSettings.deletion");
  const settings = useT("workspaceSettings");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const newWorkspace = useNewWorkspaceFlyout();
  const confirmation = useConfirmation();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // One question and one request at a time: a second press does nothing.
  const busy = useRef(false);

  async function onDelete() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    let done = false;
    try {
      const confirmed = await confirmation.ask({
        title: t.rich("confirmTitle", {
          workspace: <Verbatim key="workspace">{name}</Verbatim>,
        }),
        text: t("confirmText"),
        confirm: t("confirm"),
        cancel: common("cancel"),
        destructive: true,
        typeToConfirm: {
          expected: name,
          label: t.rich("typeLabel", {
            workspace: <Verbatim key="workspace">{name}</Verbatim>,
          }),
        },
      });
      if (!confirmed) return;
      setPending(true);
      await deleteWorkspace(workspaceId, name);
      done = true;
      // The landing page says it once (lib/deleted-workspace).
      keepDeletedWorkspace(name, userId);
      // Unsaved changes in the form above are moot now: the page's leave
      // guards hear that the page is left (off their history entry), so
      // neither they nor the browser ask on the way out.
      await announceLeave();
      // A full load: nothing of the deleted workspace stays in the client.
      window.location.assign(homeHref());
    } catch (cause) {
      const refused = refusedAction(cause, (kind) =>
        kind === "gone"
          ? common("refused.workspaceGone")
          : common("refused.roleChanged"),
      );
      const message =
        refused ??
        (cause instanceof ApiError
          ? cause.status === 429
            ? settings("tooMany")
            : apiErrorMessage(cause, locale)
          : t("offline"));
      setError(message);
      notify({ kind: "error", title: message });
      if (
        refused ||
        (cause instanceof ApiError &&
          (cause.code === "workspace_last" ||
            cause.code === "workspace_name_mismatch"))
      )
        refreshRoute();
    } finally {
      // After success the page is leaving: the button stays "Deleting…".
      if (!done) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  return (
    <Card
      id={DELETE_CARD_ID}
      tone="danger"
      title={t("title")}
      description={t("description")}
      headingLevel={2}
    >
      <div className="flex min-w-0 flex-col gap-3">
        {error ? (
          <p role="alert" className="m-0 text-sm leading-5 text-bad">
            {error}
          </p>
        ) : null}
        {onlyWorkspace ? (
          // Why the button is disabled, visible at rest (not only as its
          // tooltip and its description for assistive technology).
          <p className="m-0 text-sm leading-5 text-ink-muted">
            {t("onlyWorkspace")}
          </p>
        ) : null}
        <Actions>
          {onlyWorkspace ? (
            <>
              <Button
                variant="danger"
                disabled
                disabledReason={t("onlyWorkspace")}
              >
                {t("button")}
              </Button>
              <Button
                variant="secondary"
                icon="plus"
                onClick={() => newWorkspace.open()}
              >
                {t("newWorkspace")}
              </Button>
            </>
          ) : (
            <Button
              variant="danger"
              loading={pending}
              disabled={pending}
              onClick={() => void onDelete()}
            >
              {pending ? t("deleting") : t("button")}
            </Button>
          )}
        </Actions>
      </div>
      {confirmation.dialog}
    </Card>
  );
}
