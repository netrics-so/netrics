"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import type { ScreenFormat, ThemeTokens } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Kbd } from "@netrics/ui/components/kbd";
import { cn } from "@netrics/ui/lib/cn";
import { useFinalFocus } from "@netrics/ui/lib/final-focus";
import { inertOutside } from "@netrics/ui/lib/inert-outside";
import { PortalContainer } from "@netrics/ui/lib/portal-container";
import { useLayer } from "@netrics/ui/lib/layer-stack";

import { LiveWidget } from "@/components/studio/slide-canvas";
import {
  SlidePlayer,
  type SlidePlayerControls,
} from "@/components/studio/slide-player";
import { useWidgetRefreshCycle } from "@/components/studio/use-widget-data";
import { useT } from "@/lib/i18n/client";
import type { SlideLayouts } from "@/lib/screen-view";
import { documentRotation } from "@/lib/slide-rotation";
import type { StudioDocument } from "@/lib/studio-document";
import { scopedSlide, type StudioEnv } from "@/lib/studio-widgets";
import { useWakeLock } from "@/lib/use-screen";

/** The Escape key as a key cap writes it (as the shortcut list does). */
const ESCAPE_KEY = "Esc";

/** How long the controls stay after the opening, a pointer move, a tap or a key. */
export const CONTROLS_SHOWN_MS = 3_000;

/**
 * How long after a press ends its click may still come: a touch tap's
 * click can follow its pointerup in a later task. A press whose click
 * has not come by then was a swipe or a long press.
 */
export const TAP_CLICK_MS = 500;

/** The longest transition of `element`, in ms (its fade). */
function transitionMs(element: HTMLElement | null): number {
  if (!element) return 0;
  const style = window.getComputedStyle(element);
  const times = (value: string) =>
    value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) =>
        part.endsWith("ms") ? parseFloat(part) : parseFloat(part) * 1000,
      )
      .map((ms) => (Number.isFinite(ms) ? ms : 0));
  const durations = times(style.transitionDuration);
  const delays = times(style.transitionDelay);
  return Math.max(
    0,
    ...durations.map((duration, at) => duration + (delays[at] ?? 0)),
  );
}

/** Whether the person asked for reduced motion (read once, at opening). */
function prefersReducedMotion(): boolean {
  try {
    return (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
    );
  } catch {
    return false;
  }
}

/**
 * Whether the controls show (spec "Play"): for 3 s after the opening and
 * after each pointer move, tap or key, and while the pointer rests on
 * them or they hold the focus; with reduced motion always (nothing
 * fades). `faded`: hidden and done fading (the fade's own length, read
 * from the bar `group`'s transition when it starts), so a tap on a
 * control still in sight while it fades is the control's.
 */
function useControlsShown(group: RefObject<HTMLElement | null>): {
  shown: boolean;
  faded: boolean;
  reveal: () => void;
  focusIn: () => void;
  focusOut: () => void;
  hoverIn: () => void;
  hoverOut: () => void;
} {
  const [reduced] = useState(prefersReducedMotion);
  const [recent, setRecent] = useState(true);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reveal = useCallback(() => {
    setRecent(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setRecent(false), CONTROLS_SHOWN_MS);
  }, []);
  useEffect(() => {
    reveal();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [reveal]);
  const shown = reduced || recent || focused || hovered;
  const [faded, setFaded] = useState(false);
  useEffect(() => {
    if (shown) {
      setFaded(false);
      return;
    }
    const done = setTimeout(() => setFaded(true), transitionMs(group.current));
    return () => clearTimeout(done);
  }, [shown, group]);
  return {
    shown,
    faded: !shown && faded,
    reveal,
    focusIn: useCallback(() => setFocused(true), []),
    focusOut: useCallback(() => {
      setFocused(false);
      reveal();
    }, [reveal]),
    hoverIn: useCallback(() => setHovered(true), []),
    hoverOut: useCallback(() => {
      setHovered(false);
      reveal();
    }, [reveal]),
  };
}

/**
 * The layer's place in the page while it is open: registered with the
 * package's layer stack (the Studio's shortcuts rest, #848), everything
 * behind it inert, and the focus back where it was when it closes: the
 * control that opened it, or the trigger of the menu whose item did
 * (the package's `useFinalFocus`), else `returnFocusTo`.
 */
function useModalLayer(
  layer: RefObject<HTMLElement | null>,
  returnFocusTo?: RefObject<HTMLElement | null>,
) {
  useLayer(true);
  const finalFocus = useFinalFocus(layer, true);
  const pickFinal = useRef(finalFocus);
  useLayoutEffect(() => {
    pickFinal.current = finalFocus;
  });
  useLayoutEffect(() => {
    const element = layer.current;
    if (!element) return;
    const active = element.ownerDocument.activeElement;
    const opener = active instanceof HTMLElement ? active : null;
    const release = inertOutside(element);
    return () => {
      release();
      const pick = pickFinal.current();
      // The app put the focus elsewhere on purpose: it stays there.
      if (pick === false) return;
      const target =
        pick instanceof HTMLElement
          ? pick
          : opener?.isConnected && opener !== element.ownerDocument.body
            ? opener
            : returnFocusTo?.current;
      target?.focus();
      // Chromium can refuse that focus while the layer, which holds it,
      // is still in the page (closed by a key the body heard): once the
      // layer is gone and the focus fell to the body, again.
      queueMicrotask(() => {
        const now = element.ownerDocument.activeElement;
        if (
          target?.isConnected &&
          (now === null || now === element.ownerDocument.body)
        )
          target.focus();
      });
    };
  }, [layer, returnFocusTo]);
}

/**
 * "Play" (ADR 0015, section 9; spec "Play"): the draft's rotation full
 * screen, as a screen would run it: the same SlidePlayer as the kiosk and
 * TV mode, so visible slides only, each for its duration, with the
 * dashboard's transition (none with reduced motion). Screen view on the
 * whole window in its format (ADR 0017): the draft's slides, laid out
 * from the primary format, with the saved custom layouts completed
 * against the draft as a save would.
 *
 * The layer is a chrome dialog ("Playing Sales") with two children: the
 * `.play-mode` surface root around `.play-stage` and the untouched
 * SlidePlayer (so the player renders in the context it always had: the
 * root's dark colour scheme and font, `tv.css`'s rules), and the controls
 * bar beside it, outside `.play-mode`, so no `tv.css` rule reaches it.
 * The dialog goes full screen when the browser allows it, and leaving
 * full screen ends Play. Keys: arrows step, Space pauses, Escape ends.
 * It is portalled to the body: the frame's containers would hold a fixed
 * layer inside them.
 */
export function PlayMode({
  document,
  tokens,
  env,
  startSlideId,
  onClose,
  primaryFormat = "16x9",
  layouts,
  returnFocusTo,
}: {
  document: StudioDocument;
  tokens: ThemeTokens;
  env: StudioEnv;
  startSlideId: string;
  onClose: () => void;
  /** The dashboard's primary format. */
  primaryFormat?: ScreenFormat;
  /** The saved custom layouts by slide id. */
  layouts?: ReadonlyMap<string, SlideLayouts>;
  /** Where the focus goes on close when the opener is gone. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const t = useT("studio.play");
  const root = useRef<HTMLDivElement>(null);
  const controlsGroup = useRef<HTMLDivElement>(null);
  const controls = useRef<SlidePlayerControls | null>(null);
  const { settings } = document;
  const slides = useMemo(
    () =>
      // Widgets follow their slide's scope, as on screens (#707).
      documentRotation(
        document.slides.map((slide) => scopedSlide(slide, env.productApps)),
        settings,
      ).map((slide) => ({
        ...slide,
        layouts: layouts?.get(slide.id) ?? null,
      })),
    [document.slides, settings, layouts, env.productApps],
  );
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const refresh = useWidgetRefreshCycle();
  const bar = useControlsShown(controlsGroup);
  // Without auto-advance a screen shows only the first slide.
  const count = settings.autoAdvance
    ? slides.length
    : Math.min(slides.length, 1);
  const index = Math.max(
    0,
    slides.findIndex((slide) => slide.id === currentId),
  );
  const step = (by: number) => controls.current?.step(by);
  useWakeLock(true);
  useModalLayer(root, returnFocusTo);

  // Full screen when the browser allows it; leaving it ends Play.
  useEffect(() => {
    const element = root.current;
    element?.focus();
    let entered = false;
    element
      ?.requestFullscreen?.()
      .then(() => {
        entered = true;
      })
      .catch(() => {
        // Not allowed (or not supported): the layer covers the window.
      });
    const onChange = () => {
      if (entered && !window.document.fullscreenElement) {
        onClose();
      }
    };
    window.document.addEventListener("fullscreenchange", onChange);
    return () => {
      window.document.removeEventListener("fullscreenchange", onChange);
      if (window.document.fullscreenElement) {
        void window.document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [onClose]);

  // Arrows step, Space pauses, Escape ends. A focused control's own Space
  // presses it (and Enter, which is not handled here).
  const onKey = (event: KeyboardEvent) => {
    bar.reveal();
    disarm();
    pressedWith.current = null;
    const onButton =
      event.target instanceof HTMLElement &&
      event.target.closest("button") !== null;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "ArrowRight") {
      controls.current?.step(1);
    } else if (event.key === "ArrowLeft") {
      controls.current?.step(-1);
    } else if (event.key === " " && !onButton) {
      event.preventDefault();
      setPaused((value) => !value);
    }
  };
  const latestKey = useRef(onKey);
  useLayoutEffect(() => {
    latestKey.current = onKey;
  });
  // A slide's widget that had the focus leaves with its slide, and the
  // focus falls to the body (everything else is inert): the focus comes
  // back to the layer, and the key still plays.
  useEffect(() => {
    const onDocumentKey = (event: KeyboardEvent) => {
      const doc = window.document;
      if (event.target !== doc.body && event.target !== doc.documentElement)
        return;
      // The focus back first: Escape may close the layer, which then
      // returns it to its opener.
      root.current?.focus();
      latestKey.current(event);
    };
    window.document.addEventListener("keydown", onDocumentKey);
    return () => window.document.removeEventListener("keydown", onDocumentKey);
  }, []);

  // One slide (or none): nothing to step or pause, and why.
  const stillReason =
    count === 0 ? t("noneShown") : count === 1 ? t("onlyOne") : null;

  // A tap on the faded bar only shows it: the control under the finger
  // (it takes no pointer while faded) does not also run. Armed by the
  // press, it waits for that press's click only: cleared by the click, a
  // key, a cancelled press, or `TAP_CLICK_MS` after a press that ended
  // without one (a swipe), so no later click is dropped.
  const swallowClick = useRef(false);
  const swallowEnds = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disarm = useCallback(() => {
    swallowClick.current = false;
    if (swallowEnds.current) clearTimeout(swallowEnds.current);
    swallowEnds.current = null;
  }, []);
  useEffect(() => disarm, [disarm]);
  // The kind of pointer of the last press (a tap's click carries none).
  const pressedWith = useRef<string | null>(null);
  // Where the controls' tooltips draw: inside the layer, since full
  // screen shows only its subtree (PortalContainer).
  const [tooltipHost, setTooltipHost] = useState<HTMLElement | null>(null);

  const layer = (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t("label", { name: document.name })}
      tabIndex={-1}
      className="fixed inset-0 z-(--z-layer) outline-none"
      onPointerMove={bar.reveal}
      onPointerDownCapture={(event) => {
        // A press while the bar is faded only shows it: its click, which
        // lands on the control now shown under the finger, is dropped.
        // While it still fades it is in sight: the press is the control's.
        disarm();
        swallowClick.current = bar.faded;
        pressedWith.current = event.pointerType;
        bar.reveal();
      }}
      onPointerUpCapture={() => {
        if (!swallowClick.current) return;
        if (swallowEnds.current) clearTimeout(swallowEnds.current);
        swallowEnds.current = setTimeout(disarm, TAP_CLICK_MS);
      }}
      onPointerCancelCapture={disarm}
      onClickCapture={(event) => {
        if (!swallowClick.current) return;
        disarm();
        const inBar =
          event.target instanceof Node &&
          controlsGroup.current?.contains(event.target) === true;
        if (!inBar) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onKeyDown={(event) => onKey(event.nativeEvent)}
    >
      <div className="play-mode">
        <div className="play-stage">
          <SlidePlayer
            slides={slides}
            autoAdvance={settings.autoAdvance}
            transition={settings.transition}
            tokens={tokens}
            showHeader={settings.showHeader}
            header={{
              name: document.name.trim() || t("untitled"),
              logoImageId: settings.logoImageId,
              refresh,
            }}
            images={env.images}
            renderWidget={(widget) => <LiveWidget widget={widget} env={env} />}
            primaryFormat={primaryFormat}
            startSlideId={startSlideId}
            paused={paused}
            controlsRef={controls}
            onSlideChange={setCurrentId}
            empty={<p className="play-empty">{t("allHidden")}</p>}
          />
        </div>
      </div>
      <PortalContainer value={tooltipHost}>
        <div
          ref={controlsGroup}
          role="group"
          aria-label={t("controls")}
          onPointerEnter={bar.hoverIn}
          onPointerLeave={bar.hoverOut}
          onFocus={bar.focusIn}
          onBlur={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              bar.focusOut();
          }}
          onClick={(event) => {
            // A tap leaves the focus on the control it pressed (Android),
            // which would hold the bar: the focus goes back to the layer,
            // and the bar fades as after any tap. Keys and the mouse keep
            // it where it is; a disabled control keeps it for its reason.
            const touched =
              pressedWith.current === "touch" || pressedWith.current === "pen";
            const pressed =
              event.target instanceof Element
                ? event.target.closest("button")
                : null;
            if (
              !touched ||
              event.detail === 0 ||
              !pressed ||
              pressed.getAttribute("aria-disabled") === "true"
            )
              return;
            root.current?.focus();
          }}
          // Faded out, it stays in the page: read out, reached by Tab (which
          // shows it again). It takes no pointer once the fade is done.
          data-hidden={bar.shown ? undefined : ""}
          data-faded={bar.faded ? "" : undefined}
          className={cn(
            // Above the player's root (tv.css gives `.play-mode` z-index 100).
            "fixed bottom-6 left-1/2 z-[101] flex h-12 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 rounded-full bg-surface/90 py-1 pr-1 pl-4 text-sm text-ink shadow-layer",
            "transition-opacity duration-base ease-standard data-faded:pointer-events-none data-hidden:opacity-0",
          )}
        >
          <span
            aria-live="polite"
            className="mr-1 min-w-0 truncate whitespace-nowrap tabular-nums"
          >
            {count > 0
              ? t("position", {
                  number: Math.min(index, count - 1) + 1,
                  count,
                  paused: paused && count > 1 ? "yes" : "no",
                })
              : ""}
          </span>
          <IconButton
            variant="ghost"
            icon="chevron-left"
            label={t("previous")}
            onClick={() => step(-1)}
            disabled={stillReason !== null}
            disabledReason={stillReason ?? undefined}
          />
          <IconButton
            variant="ghost"
            icon={paused ? "play" : "pause"}
            label={paused ? t("resume") : t("pause")}
            onClick={() => setPaused((value) => !value)}
            disabled={stillReason !== null}
            disabledReason={stillReason ?? undefined}
          />
          <IconButton
            variant="ghost"
            icon="chevron-right"
            label={t("next")}
            onClick={() => step(1)}
            disabled={stillReason !== null}
            disabledReason={stillReason ?? undefined}
          />
          <Button
            variant="secondary"
            size="small"
            onClick={onClose}
            aria-keyshortcuts="Escape"
            className="ml-1 shrink-0"
          >
            {t("exit")}
            <Kbd aria-hidden="true">{ESCAPE_KEY}</Kbd>
          </Button>
        </div>
      </PortalContainer>
      {/* The controls' tooltips and disabled reasons, above the player. */}
      <div
        ref={setTooltipHost}
        className="pointer-events-none fixed inset-0 z-[102]"
      />
    </div>
  );
  return createPortal(layer, window.document.body);
}
