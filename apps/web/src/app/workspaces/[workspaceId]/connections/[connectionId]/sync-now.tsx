"use client";

import { Button } from "@netrics/ui/components/button";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { apiErrorMessage, triggerConnectionSync } from "@/lib/api";
import { useRegisterCommands } from "@/lib/commands/registry";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * "Sync now", the connection page's primary action (plan Task 13). The
 * PageHeader renders its primary action twice (in the header and in the
 * pinned bar), so the state lives here, once, in a provider around the
 * page: both copies are busy together, the command palette offers it
 * once while it could be pressed (spec "Command palette": a page adds its
 * own commands), and the result is told once (useNotify).
 */

type SyncNow = {
  run: () => void;
  pending: boolean;
  disabledReason: string | null;
};

const SyncNowContext = createContext<SyncNow | null>(null);

export function SyncNowProvider({
  workspaceId,
  connectionId,
  connectionName,
  disabledReason,
  children,
}: {
  workspaceId: string;
  connectionId: string;
  connectionName: string;
  /** Why this member cannot sync it now; null when they can. */
  disabledReason: string | null;
  children: ReactNode;
}) {
  const t = useT("connections.actions");
  const locale = useLocale();
  const notify = useNotify();
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run() {
    if (disabledReason !== null || pending) return;
    setPending(true);
    try {
      await triggerConnectionSync(workspaceId, connectionId);
      notify({ kind: "success", title: t("syncQueued") });
      router.refresh();
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      setPending(false);
    }
  }
  const runRef = useRef(run);
  runRef.current = run;

  const available = disabledReason === null && !pending;
  const label = t("paletteSyncNow", { name: connectionName });
  useRegisterCommands(
    useMemo(
      () =>
        available
          ? [
              {
                id: "sync-connection",
                group: "actions" as const,
                label,
                icon: "refresh" as const,
                run: () => runRef.current(),
              },
            ]
          : [],
      [available, label],
    ),
  );

  const value = useMemo(
    () => ({ run: () => void runRef.current(), pending, disabledReason }),
    [pending, disabledReason],
  );
  return (
    <SyncNowContext.Provider value={value}>{children}</SyncNowContext.Provider>
  );
}

/** One copy of the button; stateless, so the header may render it twice. */
export function SyncNowButton() {
  const t = useT("connections.actions");
  const sync = useContext(SyncNowContext);
  if (!sync) return null;
  return (
    <Button
      icon="refresh"
      loading={sync.pending}
      disabled={sync.disabledReason !== null}
      disabledReason={sync.disabledReason ?? undefined}
      onClick={sync.run}
    >
      {t("syncNow")}
    </Button>
  );
}
