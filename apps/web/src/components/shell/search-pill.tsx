"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

import { Icon } from "@netrics/ui/components/icon";
import { Kbd } from "@netrics/ui/components/kbd";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";
import { useNoticeView } from "@/lib/notify/notify-provider";

import {
  focusSearch,
  NOTICE_ACTION,
  NoticeAction,
  NoticeMark,
  useNoticeDisplay,
  useNoticeHolds,
} from "./notice-parts";
import { usePalette } from "./palette";
import { useShortcutLabel } from "./use-shortcut-label";

/*
 * The one control in the centre of the top bar (spec "Search and
 * notifications", mockup ".search"). At rest it is the search field: the
 * magnifier, "Search or jump to…" and the shortcut; a press or Cmd/Ctrl+K
 * opens the palette.
 *
 * When the app reports the result of an action it transforms in place,
 * in one move: the pill turns ink, its width fits the message (status
 * mark, title, quieter detail, optional action), the magnifier slides to
 * the right end behind a thin divider and still opens search; then it
 * transforms back. The width and the magnifier's position are the
 * animated properties the spec allows besides transform and opacity; all
 * durations are the motion tokens, so reduced motion switches at once.
 * Not built, on purpose (spec): corner toasts, a notice beside a shrunken
 * search button, a two-step or edge-anchored morph.
 *
 * Below the compact breakpoint (900 px) there is no room: the pill is a
 * round search button and BottomNotice shows the notice instead.
 *
 * Pressing the pill outside its action dismisses the notice; hovering it,
 * or the focus on its controls, holds the time.
 */

/** The narrowest notice (mockup: 240 px), and the room the measure misses. */
const MIN_NOTICE_WIDTH = 240;
const MEASURE_SLACK = 6;

const isWide = () =>
  window.matchMedia(`(min-width: ${BREAKPOINTS.compact}px)`).matches;

export function SearchPill() {
  const t = useT("shell");
  const { dismiss } = useNoticeView();
  const { entry, showing, swapped } = useNoticeDisplay();
  const { openPalette, opener } = usePalette();
  const shortcut = useShortcutLabel("K");
  const holds = useNoticeHolds(
    "pill",
    isWide,
    showing && entry ? entry.id : null,
  );
  const notice = entry?.notice;

  // The width that fits the message: measured on an invisible copy of
  // the content at its natural width (fonts and text change it).
  const measure = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(MIN_NOTICE_WIDTH);
  useLayoutEffect(() => {
    const element = measure.current;
    if (!element) return;
    const read = () =>
      setWidth(
        Math.max(
          // The layout width: getBoundingClientRect would include the
          // pill's bump (a scale) when it measures during the arrival.
          element.offsetWidth + 1 + MEASURE_SLACK,
          MIN_NOTICE_WIDTH,
        ),
      );
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [entry]);

  // The notice left while the focus was on its controls: to search.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showing) return;
    const active = document.activeElement;
    if (
      active?.closest('[data-slot="notice-control"]') &&
      root.current?.contains(active)
    ) {
      focusSearch(opener);
    }
  }, [showing]);

  const close = () => {
    if (!entry) return;
    focusSearch(opener);
    dismiss(entry.id);
  };

  return (
    <div
      ref={root}
      data-testid="search-pill"
      data-state={showing ? "notice" : "rest"}
      data-kind={showing ? notice?.kind : undefined}
      style={{ "--pill-width": `${width}px` } as CSSProperties}
      {...holds}
      className={cn(
        "group/pill relative h-10 max-w-full shrink-0 rounded-full font-sans",
        "bg-surface text-ink-muted ring-1 ring-line-soft hover:ring-line-strong",
        "w-[min(440px,100%)] max-compact:w-10 max-phone:size-11",
        "transition-[width,background-color,color,box-shadow] duration-slow ease-standard",
        // The keyboard focus on the magnifier rings the whole pill at rest.
        "has-focus-visible:focus-ring",
        // The notice, from the compact breakpoint up.
        "compact:data-[state=notice]:w-(--pill-width) compact:data-[state=notice]:bg-ink compact:data-[state=notice]:text-on-ink",
        "compact:data-[state=notice]:shadow-pill compact:data-[state=notice]:ring-0",
        "compact:data-[state=notice]:animate-bump compact:data-[state=notice]:has-focus-visible:outline-none",
      )}
    >
      {/* At rest: a press anywhere on the pill opens search (the
          magnifier below is the control for keyboards and screen readers). */}
      <div
        aria-hidden="true"
        onClick={openPalette}
        className="absolute inset-0 cursor-pointer rounded-full"
      />
      {/* With a notice: a press outside the action dismisses it. */}
      <button
        type="button"
        data-slot="notice-control"
        aria-label={
          notice ? t("notice.dismiss", { title: notice.title }) : undefined
        }
        onClick={close}
        className={cn(
          "absolute inset-0 cursor-pointer rounded-full outline-none focus-visible:focus-ring max-compact:hidden",
          "invisible group-data-[state=notice]/pill:visible",
        )}
      />

      {/* The search field at rest. */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center gap-2.5 pr-2 pl-10.5 max-compact:hidden",
          "transition-[opacity,translate] duration-base ease-standard",
          "group-data-[state=notice]/pill:-translate-y-2.5 group-data-[state=notice]/pill:opacity-0",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">
          {t("search.label")}
        </span>
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </div>

      {/* The notice: one line, the action at the end. */}
      <div
        data-testid="notice"
        className={cn(
          "pointer-events-none absolute inset-0 flex items-center gap-2.5 pr-11.5 pl-2.5 whitespace-nowrap max-compact:hidden",
          "invisible translate-y-2.5 opacity-0 transition-[opacity,translate,visibility] duration-base ease-standard",
          "group-data-[state=notice]/pill:visible group-data-[state=notice]/pill:translate-y-0 group-data-[state=notice]/pill:opacity-100",
        )}
      >
        {entry && notice ? (
          <div
            key={`${entry.id}:${notice.kind}:${notice.title}`}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2.5",
              swapped && "animate-rise-in",
            )}
          >
            <NoticeMark kind={notice.kind} />
            <p
              data-testid="notice-title"
              className="m-0 min-w-0 flex-1 truncate font-semibold"
            >
              {notice.title}
              {notice.detail ? (
                <span className="ml-2 font-normal text-on-ink/60">
                  {notice.detail}
                </span>
              ) : null}
            </p>
            {notice.action ? (
              <NoticeAction
                className="pointer-events-auto"
                onClick={() => {
                  notice.action!.onAction();
                  close();
                }}
              >
                {notice.action.label}
              </NoticeAction>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* The natural width of the notice, measured (never seen; clipped
          by a box of no size, so a long one never widens the page). */}
      {notice ? (
        <div
          aria-hidden="true"
          className="invisible absolute top-0 left-0 size-0 overflow-hidden"
        >
          <div
            ref={measure}
            className="flex w-max items-center gap-2.5 pr-11.5 pl-2.5 whitespace-nowrap"
          >
            <span className="size-5.5 shrink-0" />
            <span className="font-semibold">
              {notice.title}
              {notice.detail ? (
                <span className="ml-2 font-normal">{notice.detail}</span>
              ) : null}
            </span>
            {notice.action ? (
              <span className={NOTICE_ACTION}>{notice.action.label}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* The magnifier: at the left at rest, at the right end behind a
          divider with a notice; it opens search either way. */}
      <button
        type="button"
        ref={opener}
        data-testid="search-open"
        aria-label={showing ? t("search.open") : t("search.label")}
        aria-keyshortcuts="Meta+K Control+K"
        onClick={openPalette}
        className={cn(
          "absolute top-1.25 left-2 grid size-7.5 cursor-pointer place-items-center rounded-full outline-none max-phone:top-1.75",
          "max-compact:left-1.25 max-phone:left-1.75",
          "transition-[left,background-color,color] duration-slow ease-standard",
          // The divider before it, faded in with the notice.
          "before:absolute before:top-1.75 before:bottom-1.75 before:-left-1.25 before:w-px before:bg-on-ink/22 before:opacity-0",
          "before:transition-opacity before:duration-base",
          "compact:group-data-[state=notice]/pill:left-[calc(100%-36px)] compact:group-data-[state=notice]/pill:text-on-ink/75",
          "compact:group-data-[state=notice]/pill:before:opacity-100",
          "compact:group-data-[state=notice]/pill:hover:bg-on-ink/16 compact:group-data-[state=notice]/pill:hover:text-on-ink",
          "compact:group-data-[state=notice]/pill:focus-visible:focus-ring",
        )}
      >
        <Icon name="search" size={18} />
      </button>
    </div>
  );
}
