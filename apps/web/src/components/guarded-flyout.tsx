"use client";

import { Flyout, type FlyoutProps } from "@netrics/ui/components/flyout";

import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";

/**
 * The app's Flyout: @netrics/ui's, plus a leave guard while it is open
 * with unsaved changes (lib/leave-guard.ts). A link, the command palette
 * (Cmd/Ctrl+K opens above a flyout) or signing out then asks before the
 * changes are lost, as on any dirty editor. Pages use this one; lint keeps
 * them from importing the bare Flyout.
 */
export function GuardedFlyout(props: FlyoutProps) {
  const t = useT("common");
  const leaveDialog = useLeaveGuard(
    props.open && props.dirty === true,
    t("leaveUnsaved"),
  );
  return (
    <>
      <Flyout {...props} />
      {leaveDialog}
    </>
  );
}
