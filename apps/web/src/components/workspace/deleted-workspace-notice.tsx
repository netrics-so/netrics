"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { takeDeletedWorkspace } from "@/lib/deleted-workspace";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { isWallScreen } from "@/lib/screen-surface";

/**
 * Says "{workspace} was deleted." once on the first workspace page after
 * the person deleted one (lib/deleted-workspace: the deletion's full load
 * drops the page's notices). Renders nothing. On a wall screen (TV mode)
 * it takes nothing, so the value stays for the next workspace page.
 */
export function DeletedWorkspaceNotice({ userId }: { userId: string }) {
  const t = useT("workspaceSettings.deletion");
  const notify = useNotify();
  const told = useRef(false);
  const wall = isWallScreen(usePathname());
  useEffect(() => {
    if (told.current || wall) return;
    told.current = true;
    const name = takeDeletedWorkspace(userId);
    if (name !== null)
      notify({ kind: "success", title: t("deleted", { workspace: name }) });
  }, [userId, notify, t, wall]);
  return null;
}
