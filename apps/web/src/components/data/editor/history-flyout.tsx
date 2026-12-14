"use client";
import { useEffect, useState } from "react";
import { Button } from "@netrics/ui/components/button";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { useUrlState } from "@/components/page/use-url-state";
import { useT } from "@/lib/i18n/client";
import { DefinitionHistory } from "./definition-history";
import type { DraftRecord } from "./use-draft-record";

/**
 * Whether a draft editor's History flyout is open. Opened by the list's
 * History item (`&history=1`), or from the menu. The parameter is taken
 * once, as the editor opens (before anything is unsaved): out of the URL
 * at once, so closing the flyout and reloading never opens it again.
 */
export function useHistoryParam(saved: boolean) {
  const url = useUrlState();
  const asked = url.get("history") === "1";
  const [open, setOpen] = useState(asked && saved);
  const { shallow } = url;
  useEffect(() => {
    if (asked) shallow({ history: null });
  }, [asked, shallow]);
  return [open, setOpen] as const;
}

/**
 * A saved draft's published versions in a flyout: each can be restored
 * as the draft (the flyout closes then), and a draft restored from an old
 * version can take the latest published inputs.
 */
export function HistoryFlyout({
  open,
  onOpenChange,
  title,
  description,
  workspaceId,
  kind,
  record,
  disabled,
  unsaved,
  restore,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The draft's name. */
  description: string;
  workspaceId: string;
  kind: "preparations" | "models";
  record: DraftRecord & { restoredFromVersion?: number | null | undefined };
  /** Something runs or is open: nothing can be restored now. */
  disabled: boolean;
  unsaved: boolean;
  restore: (version?: number) => Promise<void>;
}) {
  const t = useT("data");
  return (
    <GuardedFlyout
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      closeLabel={t("close")}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {t("close")}
        </Button>
      }
    >
      <DefinitionHistory
        embedded
        workspaceId={workspaceId}
        kind={kind}
        id={record.id}
        publishedVersion={record.publishedVersion}
        restoredFromVersion={record.restoredFromVersion}
        disabled={disabled}
        unsaved={unsaved}
        onRestore={async (version) => {
          await restore(version);
          onOpenChange(false);
        }}
        onAdoptLatest={() => restore()}
      />
    </GuardedFlyout>
  );
}
