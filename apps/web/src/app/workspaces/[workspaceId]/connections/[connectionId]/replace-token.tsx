"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import type { ConnectorAuthStrategy } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";

import { apiErrorMessage, updateConnection } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useKeepFocus } from "@/lib/keep-focus";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

import { TokenField } from "../token-field";

/**
 * The token field's id: its own, apart from the finishing form's
 * `edit-token` (ids stay unique on a page).
 */
const FIELD_ID = "replace-token";

/**
 * Replacing a token connection's token in the Sign-in card of its
 * Settings (plan Task 16). The stored token is write-only: never shown
 * and never filled in; "Replace token" opens an empty field (open from
 * the start when the provider refused the stored one). Its own Save
 * (once something is typed), its own error at the field (the typed token
 * stays), its own leave guard while a token is typed; Cancel closes it
 * and gives the focus back to "Replace token". With `disabledReason` (a
 * role that may not change sources) the button stays, disabled, saying
 * why.
 */
export function ReplaceToken({
  workspaceId,
  connectionId,
  strategy,
  initiallyOpen = false,
  disabledReason = null,
}: {
  workspaceId: string;
  connectionId: string;
  strategy: ConnectorAuthStrategy | undefined;
  /** Open on arrival: the provider refused the stored token. */
  initiallyOpen?: boolean;
  disabledReason?: string | null;
}) {
  const t = useT("sources.connectionPage.settings");
  const common = useT("common");
  const locale = useLocale();
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const blocked = disabledReason !== null;
  const [open, setOpen] = useState(initiallyOpen && !blocked);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  /** Where the focus goes once the form opens or closes by the user. */
  const [moveFocus, setMoveFocus] = useState<"field" | "opener" | null>(null);
  const leaveDialog = useLeaveGuard(token !== "", common("leaveUnsaved"), {
    history: true,
  });
  const focus = useKeepFocus();

  useEffect(() => {
    if (moveFocus === "field") document.getElementById(FIELD_ID)?.focus();
    if (moveFocus === "opener") opener.current?.focus();
    setMoveFocus(null);
  }, [moveFocus]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || token === "") return;
    busy.current = true;
    setError(null);
    setPending(true);
    try {
      await updateConnection(workspaceId, connectionId, {
        credentials: { token },
      });
      setToken("");
      setOpen(false);
      setMoveFocus("opener");
      notify({ kind: "success", title: t("tokenSaved") });
      sourcesChanged();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
      // Back in the field, to correct the token.
      focus.restore(FIELD_ID);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  if (!open)
    return (
      <Actions>
        <Button
          ref={opener}
          variant="secondary"
          disabled={blocked}
          {...(blocked ? { disabledReason } : {})}
          onClick={() => {
            setOpen(true);
            setMoveFocus("field");
          }}
        >
          {t("replaceToken")}
        </Button>
      </Actions>
    );

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      aria-label={t("replaceToken")}
      onSubmit={onSubmit}
      noValidate
    >
      <TokenField
        id={FIELD_ID}
        strategy={strategy}
        value={token}
        disabled={pending}
        guideOpen={initiallyOpen}
        error={error ?? undefined}
        onChange={(value) => {
          setError(null);
          setToken(value);
        }}
      />
      <Actions>
        <Button
          type="submit"
          loading={pending}
          disabled={token === ""}
          {...(token === "" ? { disabledReason: t("enterToken") } : {})}
        >
          {t("saveToken")}
        </Button>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setToken("");
            setError(null);
            setOpen(false);
            setMoveFocus("opener");
          }}
        >
          {common("cancel")}
        </Button>
      </Actions>
      {leaveDialog}
    </form>
  );
}
