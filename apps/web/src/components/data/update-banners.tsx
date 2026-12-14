"use client";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import Link from "next/link";
import { useCallback } from "react";

import { StoreUpdateSummary } from "@/components/store-update-summary";
import { useT } from "@/lib/i18n/client";
import {
  dataUpdates,
  installUpdatePath,
  type StoreInstall,
} from "@/lib/store-updates";

import type { RowUpdate } from "./data-lists";

/*
 * Store-template updates (11E) on the Data page: a banner per update
 * offered, or waiting on its drafts, and the mark on each row it changes.
 */

/** The updates of `installs`, and the mark of a row an update changes. */
export function useDataUpdates(
  workspaceId: string,
  installs: readonly StoreInstall[],
) {
  const updateT = useT("storeUpdate");
  const updates = dataUpdates(installs);
  const updateOf = useCallback(
    (id: string): RowUpdate | null => {
      const install = updates.marked.get(id);
      return install
        ? {
            label: updateT("dataBanner", { name: install.name }),
            href: installUpdatePath(workspaceId, install),
          }
        : null;
    },
    [updates.marked, updateT, workspaceId],
  );
  return { updates, updateOf };
}

/** A banner per update offered, or waiting on its drafts. */
export function UpdateBanners({
  workspaceId,
  offered,
}: {
  workspaceId: string;
  offered: ReturnType<typeof dataUpdates>["offered"];
}) {
  const updateT = useT("storeUpdate");
  const banners = offered.map((install) => {
    const waiting = install.openUpdate?.drafts.filter(
      (draft) => !draft.published,
    ).length;
    const title = updateT("dataBanner", { name: install.name });
    return (
      <Banner
        key={install.requestId}
        tone="warning"
        role="region"
        aria-label={title}
        title={title}
        action={
          <Button variant="secondary" size="small" asChild>
            <Link href={installUpdatePath(workspaceId, install)}>
              {updateT(install.openUpdate ? "openUpdate" : "review")}
            </Link>
          </Button>
        }
      >
        {install.openUpdate ? (
          waiting ? (
            updateT("dataProgress", { count: waiting })
          ) : null
        ) : install.summary ? (
          <StoreUpdateSummary summary={install.summary} />
        ) : null}
      </Banner>
    );
  });
  return <>{banners}</>;
}
