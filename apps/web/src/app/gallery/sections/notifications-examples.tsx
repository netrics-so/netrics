"use client";

import { useRef, useState } from "react";

import { Button } from "@netrics/ui/components/button";

import { BottomNotice } from "@/components/shell/bottom-notice";
import { NoticeAnnouncer } from "@/components/shell/notice-parts";
import {
  PalettePlaceholder,
  PaletteProvider,
} from "@/components/shell/palette";
import { SearchPill } from "@/components/shell/search-pill";
import { useT } from "@/lib/i18n/client";
import {
  NotifyProvider,
  useNotify,
  type NoticeHandle,
} from "@/lib/notify/notify-provider";

import { GalleryRow } from "../section";

/*
 * The notifications of the shell on the gallery (which has no shell): its
 * own NotifyProvider and palette state, the search pill in a strip like
 * the top bar's centre, and buttons that notify the way pages will. "Sync
 * all" shows progress and finishes by itself after SYNC_MS, longer than a
 * notice shows, as a request that outlives its page would; "Update the
 * last one" updates the latest notice through its handle, whether it
 * still shows or not.
 */

const SYNC_MS = 8000;

export function NotificationsExamples() {
  return (
    <NotifyProvider>
      <PaletteProvider>
        <Examples />
        <BottomNotice />
        <NoticeAnnouncer />
        <PalettePlaceholder />
      </PaletteProvider>
    </NotifyProvider>
  );
}

function Examples() {
  const t = useT("gallery.notifications");
  const notify = useNotify();
  const last = useRef<NoticeHandle | null>(null);
  const counter = useRef(0);
  const [undone, setUndone] = useState(0);

  const show = (handle: NoticeHandle) => {
    last.current = handle;
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        data-testid="gallery-notifications-bar"
        aria-label={t("bar")}
        role="group"
        className="flex h-18 min-w-0 items-center justify-center rounded-card bg-background px-4 max-compact:justify-end"
      >
        <SearchPill />
      </div>
      <GalleryRow>
        <Button
          variant="secondary"
          data-testid="notify-success"
          onClick={() =>
            show(
              notify({
                kind: "success",
                title: t("savedTitle"),
                detail: t("savedDetail"),
                action: {
                  label: t("undo"),
                  onAction: () => setUndone((count) => count + 1),
                },
              }),
            )
          }
        >
          {t("success")}
        </Button>
        <Button
          variant="secondary"
          data-testid="notify-error"
          onClick={() =>
            show(
              notify({
                kind: "error",
                title: t("failedTitle"),
                detail: t("failedDetail"),
                action: { label: t("retry"), onAction: () => {} },
              }),
            )
          }
        >
          {t("error")}
        </Button>
        <Button
          variant="secondary"
          data-testid="notify-sync"
          onClick={() => {
            const handle = notify({
              kind: "progress",
              title: t("syncingTitle"),
              detail: t("syncingDetail"),
            });
            show(handle);
            window.setTimeout(
              () =>
                handle.update({
                  kind: "success",
                  title: t("syncedTitle"),
                  detail: t("syncedDetail"),
                }),
              SYNC_MS,
            );
          }}
        >
          {t("sync")}
        </Button>
        <Button
          variant="secondary"
          data-testid="notify-count"
          onClick={() => {
            counter.current += 1;
            show(
              notify({
                kind: "success",
                title: t("countTitle", { count: counter.current }),
              }),
            );
          }}
        >
          {t("count")}
        </Button>
        <Button
          variant="secondary"
          data-testid="notify-long"
          onClick={() =>
            show(notify({ kind: "success", title: t("longTitle") }))
          }
        >
          {t("long")}
        </Button>
        <Button
          variant="ghost"
          data-testid="notify-update"
          onClick={() =>
            last.current?.update({ kind: "success", title: t("updatedTitle") })
          }
        >
          {t("update")}
        </Button>
      </GalleryRow>
      {undone > 0 ? (
        <p
          data-testid="notify-log"
          data-count={undone}
          className="m-0 text-ink-muted"
        >
          {t("undone", { count: undone })}
        </p>
      ) : null}
    </div>
  );
}
