"use client";

import { useEffect, useRef } from "react";

import { takeDeletedWorkspace } from "@/lib/deleted-workspace";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/**
 * Says "{workspace} was deleted." once on the first workspace page after
 * the person deleted one (lib/deleted-workspace: the deletion's full load
 * drops the page's notices). Renders nothing.
 */
export function DeletedWorkspaceNotice({ userId }: { userId: string }) {
  const t = useT("workspaceSettings.deletion");
  const notify = useNotify();
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    const name = takeDeletedWorkspace(userId);
    if (name !== null)
      notify({ kind: "success", title: t("deleted", { workspace: name }) });
  }, [userId, notify, t]);
  return null;
}
