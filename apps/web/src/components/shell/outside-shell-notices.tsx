"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactElement } from "react";

import { useNoticeHost } from "@/lib/notify/notify-provider";
import { isWallScreen } from "@/lib/screen-surface";

import { BottomNotice } from "./bottom-notice";
import { NoticeAnnouncer } from "./notice-parts";

/**
 * The notices of every page without the workspace shell (spec "Notices
 * outside the shell"): the entry pages and the site pages. Rendered once
 * by the root layout, after the page. It is the shell's bottom bar at
 * every width and its announcer, and only while a notice exists: without
 * one it renders nothing, no wrapper either. While a shell is mounted
 * (useShellNotices) the shell's own views draw and this draws nothing.
 *
 * A wall screen (TV mode, the kiosk: lib/screen-surface.ts) never shows a
 * notice: on one this draws nothing, whatever is queued, so a notice
 * raised on an admin page just before the person opened TV mode in the
 * same tab does not reach the wall. The queue is left alone; the notice
 * runs out there unseen.
 */
export function OutsideShellNotices(): ReactElement | null {
  const { shell, active } = useNoticeHost();
  const wall = isWallScreen(usePathname());
  if (shell || !active || wall) return null;
  return <Drawn />;
}

/**
 * How long the live regions are in the page, empty, before they get the
 * notice's text: a region inserted already holding its text is not read
 * out by many screen readers (VoiceOver, NVDA in some browsers), and one
 * inserted empty is heard once the accessibility tree has it.
 */
export const ANNOUNCE_AFTER_MS = 100;

function Drawn() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), ANNOUNCE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <>
      <BottomNotice everyWidth />
      <NoticeAnnouncer silent={!ready} />
    </>
  );
}
