"use client";

import { Flyout, type FlyoutProps } from "@netrics/ui/components/flyout";

import { useT } from "@/lib/i18n/client";
import { LeaveGuardLayer, useLeaveGuard } from "@/lib/leave-guard";

/**
 * The app's Flyout: @netrics/ui's, plus a leave guard while it is open
 * with unsaved changes (lib/leave-guard.ts). A link, the command palette
 * (Cmd/Ctrl+K opens above a flyout), signing out or browser Back then
 * asks before the changes are lost, as on any dirty editor. Pages use
 * this one; lint keeps them from importing the bare Flyout.
 *
 * The guard is a layer above the page's own (LeaveGuardLayer): with a
 * dirty editor below it, Back asks about the flyout first, and Leave
 * closes the flyout in place (`onOpenChange(false)`, which the Flyout
 * sends only when nothing is unsaved, so a caller closes at once); the
 * page and its editor stay, still guarded. A flyout that is URL state
 * (useFlyoutParam) closes through its own `close()` there. A save that
 * makes it clean may navigate at once (`router.push` to what it made):
 * the guard then leaves its extra entry standing instead of stepping
 * back off it, so the navigation is never undone (lib/leave-guard,
 * retireSentinel).
 */
export function GuardedFlyout(props: FlyoutProps) {
  return (
    <LeaveGuardLayer>
      <FlyoutWithGuard {...props} />
    </LeaveGuardLayer>
  );
}

function FlyoutWithGuard(props: FlyoutProps) {
  const t = useT("common");
  const leaveDialog = useLeaveGuard(
    props.open && props.dirty === true,
    t("leaveUnsaved"),
    { history: true, onLeaveInPlace: () => props.onOpenChange(false) },
  );
  return (
    <>
      <Flyout {...props} />
      {leaveDialog}
    </>
  );
}
