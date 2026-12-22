"use client";

import { useEffect, useRef } from "react";

import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";
import { useNoticeView } from "@/lib/notify/notify-provider";

import { usePalette } from "./palette";
import {
  focusSearch,
  NoticeAction,
  NoticeMark,
  useNoticeAction,
  useNoticeDisplay,
  useNoticeHolds,
} from "./notice-parts";

/*
 * Below the compact breakpoint (900 px) the top bar has no room for the
 * notice (spec "Notification state"): the same notice shows as a bar
 * across the bottom of the screen, clear of the home indicator, while
 * the search pill stays a round search button. The ink bar of the
 * mockup's small-screen notice: status mark, title, a quieter detail
 * under it, the action at the end. It rises in and sinks out on the
 * motion tokens; with reduced motion it just appears and goes.
 *
 * A press outside the action dismisses it; hover and focus on its
 * controls hold the time, as on the pill.
 *
 * Outside the shell (OutsideShellNotices: no search pill) it is the
 * notice at every width (`everyWidth`), as wide as on a tablet from the
 * compact breakpoint up and centred there.
 */

const isNarrow = () =>
  !window.matchMedia(`(min-width: ${BREAKPOINTS.compact}px)`).matches;
const always = () => true;

export function BottomNotice({
  everyWidth = false,
}: {
  /** Shown at every width (outside the shell), not only below 900 px. */
  everyWidth?: boolean;
} = {}) {
  const t = useT("shell.notice");
  const { dismiss } = useNoticeView();
  const { opener } = usePalette();
  const { entry, showing, swapped } = useNoticeDisplay();
  const holds = useNoticeHolds(
    "bar",
    everyWidth ? always : isNarrow,
    showing && entry ? entry.id : null,
  );
  const notice = entry?.notice;
  const runAction = useNoticeAction();

  const root = useRef<HTMLDivElement>(null);
  // Where the focus was before it came to the bar: outside the shell
  // there is no search pill to give it back to.
  const before = useRef<HTMLElement | null>(null);
  const giveFocusBack = () => {
    if (opener.current) {
      focusSearch(opener);
      return;
    }
    const back = before.current;
    if (back?.isConnected && !root.current?.contains(back)) {
      back.focus({ preventScroll: true });
      return;
    }
    // Failing that, the page's content, for once (as the skip link does).
    const main = document.getElementById("main");
    if (!main) return;
    main.tabIndex = -1;
    main.addEventListener("blur", () => main.removeAttribute("tabindex"), {
      once: true,
    });
    main.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (showing) return;
    const active = document.activeElement;
    if (
      active?.closest('[data-slot="notice-control"]') &&
      root.current?.contains(active)
    ) {
      giveFocusBack();
    }
  }, [showing]);

  const close = () => {
    if (!entry) return;
    giveFocusBack();
    dismiss(entry.id);
  };

  return (
    <div
      ref={root}
      onFocusCapture={(event) => {
        const from = event.relatedTarget;
        if (from instanceof HTMLElement && !root.current?.contains(from))
          before.current = from;
      }}
      data-testid="bottom-notice"
      className={cn(
        "pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-(--z-notice) font-sans text-sm",
        everyWidth ? "compact:mx-auto compact:max-w-[560px]" : "compact:hidden",
      )}
    >
      <div
        data-testid="notice"
        data-state={showing ? "notice" : "rest"}
        data-kind={showing ? notice?.kind : undefined}
        {...holds}
        className={cn(
          "pointer-events-auto relative flex min-h-13 items-center gap-3 rounded-card bg-ink py-2 pr-2 pl-4 text-on-ink antialiased shadow-pill",
          "transition-[opacity,translate,visibility] duration-base ease-standard",
          "data-[state=rest]:invisible data-[state=rest]:translate-y-3 data-[state=rest]:opacity-0",
        )}
      >
        <button
          type="button"
          data-slot="notice-control"
          aria-label={
            notice ? t("dismiss", { title: notice.title }) : undefined
          }
          onClick={close}
          className="absolute inset-0 cursor-pointer rounded-card outline-none focus-visible:focus-ring"
        />
        {entry && notice ? (
          <div
            key={`${entry.id}:${notice.kind}:${notice.title}`}
            className={cn(
              "pointer-events-none flex min-w-0 flex-1 items-center gap-3",
              swapped && "animate-rise-in",
            )}
          >
            <NoticeMark kind={notice.kind} />
            <div className="min-w-0 flex-1">
              <p
                data-testid="notice-title"
                className="m-0 truncate font-semibold"
              >
                {notice.title}
              </p>
              {notice.detail ? (
                <p className="m-0 truncate text-[13px] text-on-ink/60">
                  {notice.detail}
                </p>
              ) : null}
            </div>
            {notice.action ? (
              <NoticeAction
                className="pointer-events-auto h-8"
                onClick={() => runAction(entry, showing, close)}
              >
                {notice.action.label}
              </NoticeAction>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
