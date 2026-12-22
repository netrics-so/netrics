"use client";

import { useEffect, useRef } from "react";

import {
  CHECK_INTERVAL_MS,
  NOTICE_DELAY_MS,
  createDeployWatcher,
  healthCommit,
  isBuildAssetUrl,
  isChunkLoadError,
  isRealCommit,
} from "@/lib/deploy-skew";
import { deployNotices } from "@/lib/deploy-notices";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useT } from "@/lib/i18n/client";
import { confirmLeave } from "@/lib/leave-check";
import { isWallScreen } from "@/lib/screen-surface";
import type { Notice } from "@/lib/notify/notice-queue";
import { useNotify, type NoticeHandle } from "@/lib/notify/notify-provider";

// Inlined at build time: the commit this bundle was built from.
const BUNDLE_COMMIT = process.env.NEXT_PUBLIC_GIT_SHA ?? "";

/**
 * "Reload now" of the waiting notice: unsaved work is asked about first
 * (the leave guard's question, lib/leave-check), and the page reloads
 * only on "Leave" (or when nothing is unsaved). False on "Stay".
 */
export async function reloadNow(): Promise<boolean> {
  if (!(await confirmLeave())) return false;
  window.location.reload();
  return true;
}

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

async function fetchServerCommit(): Promise<string | null> {
  try {
    const response = await fetch("/healthz", {
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) {
      return null;
    }
    return healthCommit(await response.json());
  } catch {
    return null;
  }
}

function isEditable(element: Element | null): boolean {
  if (!element) {
    return false;
  }
  if (element instanceof HTMLTextAreaElement) {
    return !element.readOnly && !element.disabled;
  }
  if (element instanceof HTMLInputElement) {
    return (
      !element.readOnly &&
      !element.disabled &&
      !["button", "submit", "reset", "hidden", "image"].includes(element.type)
    );
  }
  if (element instanceof HTMLSelectElement) {
    return !element.disabled;
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

export type DeployNoticeState = "reloading" | "waiting";

/**
 * Says the deployment's state as one notice (lib/deploy-notices): a new
 * state takes the place of the one said before (which may have been
 * dismissed already, so it is not updated in place). Running an action
 * closes its notice, so after "Stay" at "Reload now" the waiting notice
 * comes back: the new version is still waiting. `current` gives the
 * translator and notify of the moment. The watcher and the gallery's
 * /gallery/outside-shell share it.
 */
export function sayDeployNotice(
  current: () => {
    t: WebTranslator<"shell">;
    notify: (notice: Notice) => NoticeHandle;
  },
): (state: DeployNoticeState) => void {
  let shown: NoticeHandle | null = null;
  const say = (state: DeployNoticeState) => {
    const { t, notify } = current();
    const notice = deployNotices(t, () => {
      void reloadNow().then((reloaded) => {
        if (!reloaded) say("waiting");
      });
    })[state];
    shown?.dismiss();
    shown = notify(notice);
  };
  return say;
}

/**
 * Reloads the page once when a new deployment has replaced its build (#200);
 * lib/deploy-skew has the rules. Mounted once in the root layout; it draws
 * nothing and says its two states as notices (lib/deploy-notices): in the
 * shell's views inside the shell, in OutsideShellNotices everywhere else.
 * On a wall screen (TV mode, the kiosk: lib/screen-surface.ts) it reloads
 * without a word.
 */
export function DeployWatcher(): null {
  const t = useT("shell");
  const notify = useNotify();
  // The latest of both, for the effect that runs once.
  const say = useRef({ t, notify });
  say.current = { t, notify };

  useEffect(() => {
    if (!isRealCommit(BUNDLE_COMMIT)) {
      return; // `next dev` and unconfigured builds: nothing to compare.
    }

    // Input typed since the page loaded or the last submit: a reload would
    // lose it, so the app waits for the next navigation instead.
    let typed = false;
    const onInput = (event: Event) => {
      if (isEditable(event.target as Element | null)) {
        typed = true;
      }
    };
    const onSubmit = () => {
      typed = false;
    };
    const isEditing = () => typed || isEditable(document.activeElement);

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    let navigationArmed = false;

    // Never on a wall screen: nobody reads it there, and nothing but the
    // dashboard may draw on it.
    const sayState = sayDeployNotice(() => say.current);
    const show = (state: DeployNoticeState) => {
      if (!isWallScreen(window.location.pathname)) sayState(state);
    };

    // The next same-origin link becomes a full page load (onto the new
    // build); so does history navigation.
    const onLinkClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target) {
        return;
      }
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || anchor.download) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      window.location.assign(url.href);
    };
    const onPopState = () => window.location.reload();

    const deferToNavigation = () => {
      show("waiting");
      if (navigationArmed) {
        return;
      }
      navigationArmed = true;
      document.addEventListener("click", onLinkClick, true);
      window.addEventListener("popstate", onPopState);
    };

    const watcher = createDeployWatcher({
      bundleCommit: BUNDLE_COMMIT,
      fetchServerCommit,
      storage: sessionStore(),
      now: () => Date.now(),
      isWallScreen: () => isWallScreen(window.location.pathname),
      isEditing,
      reload: () => window.location.reload(),
      reloadWithNotice: () => {
        if (isWallScreen(window.location.pathname)) {
          window.location.reload();
          return;
        }
        show("reloading");
        reloadTimer = setTimeout(() => {
          // Someone started typing during the notice: wait for them.
          if (isEditing()) {
            deferToNavigation();
          } else {
            window.location.reload();
          }
        }, NOTICE_DELAY_MS);
      },
      deferToNavigation,
    });

    const onError = (event: Event) => {
      const target = event.target;
      const url =
        target instanceof HTMLScriptElement
          ? target.src
          : target instanceof HTMLLinkElement
            ? target.href
            : null;
      if (url && isBuildAssetUrl(url, window.location.origin)) {
        void watcher.check();
      } else if (
        event instanceof ErrorEvent &&
        isChunkLoadError(event.error ?? event.message)
      ) {
        void watcher.check();
      }
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        void watcher.check();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void watcher.maybeCheck();
      }
    };

    // Capture: resource load errors do not bubble.
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("input", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    const interval = setInterval(() => {
      void watcher.maybeCheck();
    }, CHECK_INTERVAL_MS);

    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onLinkClick, true);
      window.removeEventListener("popstate", onPopState);
      clearInterval(interval);
      clearTimeout(reloadTimer);
    };
  }, []);

  return null;
}
