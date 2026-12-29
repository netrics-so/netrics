"use client";

import { Banner } from "@netrics/ui/components/banner";
import { IconButton } from "@netrics/ui/components/icon-button";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { DataUsers } from "@netrics/contracts";

import { useConfirmation } from "@/components/confirm-dialog";
import { dashboardHref } from "@/lib/build-links";
import { ApiError } from "@/lib/api";
import { deleteDataItem } from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

import type { DeleteKind } from "./data-lists";

/*
 * Deleting a preparation or model (#671), from a list's row menu or an
 * open editor: the app's confirmation (a Modal, destructive), then a
 * notice for the result. When the server refuses because something still
 * uses the item, a lasting alert names each user (dashboards as links)
 * until the user dismisses it or deletes again.
 */

/** What a refused delete means for the page (#671). */
export function deleteFailure(
  failure: unknown,
):
  | { kind: "gone" }
  | { kind: "inUse"; usedBy: DataUsers }
  | { kind: "forbidden" }
  | { kind: "busy" }
  | { kind: "other" } {
  if (!(failure instanceof ApiError)) return { kind: "other" };
  if (failure.status === 404) return { kind: "gone" };
  if (failure.status === 403) return { kind: "forbidden" };
  // Other data writes held the delete off (#671): nothing to reload.
  if (failure.code === "version_conflict") return { kind: "busy" };
  if (failure.code === "data_in_use" && failure.details.usedBy)
    return { kind: "inUse", usedBy: failure.details.usedBy };
  return { kind: "other" };
}

/**
 * The delete flow of the page: `ask(kind, id, name)` confirms and
 * deletes; `onGone(id)` runs once the item is gone (deleted now or
 * already). Render `dialog` and `notice` where the page shows them.
 */
export function useDataDelete({
  workspaceId,
  onGone,
}: {
  workspaceId: string;
  onGone: (id: string) => void;
}): {
  ask: (kind: DeleteKind, id: string, name: string) => Promise<void>;
  deleting: string | null;
  dialog: ReactNode;
  notice: ReactNode;
} {
  const t = useT("data");
  const notify = useNotify();
  const confirmation = useConfirmation();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [inUse, setInUse] = useState<{
    name: string;
    usedBy: DataUsers;
  } | null>(null);

  async function ask(kind: DeleteKind, id: string, name: string) {
    const confirmed = await confirmation.ask({
      title: t(
        kind === "preparation"
          ? "delete.preparationTitle"
          : "delete.modelTitle",
        { name },
      ),
      text: t("delete.text"),
      confirm: t("delete.confirm"),
      cancel: t("delete.cancel"),
      destructive: true,
    });
    if (!confirmed) return;
    setDeleting(id);
    setInUse(null);
    try {
      await deleteDataItem(
        workspaceId,
        kind === "preparation" ? "preparations" : "models",
        id,
      );
      notify({ kind: "success", title: t("delete.deleted", { name }) });
      onGone(id);
    } catch (failure) {
      const outcome = deleteFailure(failure);
      if (outcome.kind === "gone") {
        // Deleted already (another tab, another member): gone all the same.
        notify({
          kind: "success",
          title: t("delete.alreadyDeleted", { name }),
        });
        onGone(id);
      } else if (outcome.kind === "inUse")
        setInUse({ name, usedBy: outcome.usedBy });
      else
        notify({
          kind: "error",
          title:
            outcome.kind === "forbidden" || outcome.kind === "busy"
              ? t(`delete.${outcome.kind}`)
              : t(`errors.${dataErrorKey(failure)}`),
        });
    } finally {
      setDeleting(null);
    }
  }

  return {
    ask,
    deleting,
    dialog: confirmation.dialog,
    notice: inUse ? (
      <DataInUseNotice
        workspaceId={workspaceId}
        name={inUse.name}
        usedBy={inUse.usedBy}
        onDismiss={() => setInUse(null)}
      />
    ) : null,
  };
}

/** Why a delete was refused: what still uses the item (#671). */
export function DataInUseNotice({
  workspaceId,
  name,
  usedBy,
  onDismiss,
}: {
  workspaceId: string;
  name: string;
  usedBy: DataUsers;
  onDismiss?: () => void;
}) {
  const t = useT("data");
  const list = useT("data.list");
  const hidden =
    usedBy.hidden.preparations +
    usedBy.hidden.models +
    usedBy.hidden.dashboards;
  return (
    <Banner
      tone="error"
      role="alert"
      title={t("delete.inUse", { name })}
      action={
        onDismiss ? (
          <IconButton
            icon="close"
            label={list("dismiss")}
            onClick={onDismiss}
          />
        ) : undefined
      }
    >
      <ul className="m-0 mt-1 list-disc pl-5">
        {usedBy.preparations.map((item) => (
          <li key={item.id}>{t("delete.preparation", { name: item.name })}</li>
        ))}
        {usedBy.models.map((item) => (
          <li key={item.id}>{t("delete.model", { name: item.name })}</li>
        ))}
        {usedBy.dashboards.map((item) => (
          <li key={item.id}>
            <Link
              className="text-inherit underline"
              href={dashboardHref(workspaceId, item.id)}
            >
              {t("delete.dashboard", { name: item.name })}
            </Link>
          </li>
        ))}
        {usedBy.storeTemplates.map((item) => (
          <li key={item.requestId}>
            {item.name
              ? t("delete.storeTemplate", { name: item.name })
              : t("delete.storeTemplateUnnamed")}
          </li>
        ))}
        {hidden ? <li>{t("delete.hidden", { count: hidden })}</li> : null}
      </ul>
    </Banner>
  );
}
