"use client";

import type { ReactElement } from "react";

import { useNoticeHost } from "@/lib/notify/notify-provider";

import { BottomNotice } from "./bottom-notice";
import { NoticeAnnouncer } from "./notice-parts";

/**
 * The notices of every page without the workspace shell (spec "Notices
 * outside the shell"): the entry pages, the site pages and TV mode opened
 * in a browser. Rendered once by the root layout, after the page. It is
 * the shell's bottom bar at every width and its announcer, and only while
 * a notice exists: without one it renders nothing, no wrapper either, so
 * TV mode and the kiosk get no element. While a shell is mounted
 * (useShellNotices) the shell's own views draw and this draws nothing.
 */
export function OutsideShellNotices(): ReactElement | null {
  const { shell, active } = useNoticeHost();
  if (shell || !active) return null;
  return (
    <>
      <BottomNotice everyWidth />
      <NoticeAnnouncer />
    </>
  );
}
