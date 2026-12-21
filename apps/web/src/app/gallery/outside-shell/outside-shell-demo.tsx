"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Textarea } from "@netrics/ui/components/textarea";
import { useRef, useState } from "react";

import { sayDeployNotice } from "@/components/deploy-watcher";
import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

/**
 * The two notices of a new deployment, said the way DeployWatcher says
 * them (sayDeployNotice: the waiting one replaces the reloading one, and
 * comes back after "Stay"), through the root provider: no shell is
 * mounted, so OutsideShellNotices shows them. The notes are unsaved work
 * with a leave guard, so "Reload now" asks first.
 */
export function OutsideShellDemo() {
  const t = useT("gallery.outsideShell");
  const shell = useT("shell");
  const common = useT("common");
  const notify = useNotify();
  const now = useRef({ t: shell, notify });
  now.current = { t: shell, notify };
  const [say] = useState(() => sayDeployNotice(() => now.current));
  const [notes, setNotes] = useState("");
  const leaveDialog = useLeaveGuard(notes !== "", common("leaveUnsaved"), {
    history: true,
  });
  return (
    <div className="flex flex-col gap-5">
      <Field label={t("notes")} description={t("notesDescription")}>
        <Textarea
          data-testid="outside-shell-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={3}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          data-testid="deploy-notice-reloading"
          onClick={() => say("reloading")}
        >
          {t("reloading")}
        </Button>
        <Button
          variant="secondary"
          data-testid="deploy-notice-waiting"
          onClick={() => say("waiting")}
        >
          {t("waiting")}
        </Button>
      </div>
      {leaveDialog}
    </div>
  );
}
