"use client";

import { useEffect, useId, useRef, useState } from "react";

import { WIDGET_TYPES, type WidgetType } from "@netrics/domain";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Icon } from "@netrics/ui/components/icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import { PopoverItem } from "@netrics/ui/components/popover-list";
import { cn } from "@netrics/ui/lib/cn";
import { DisabledReason } from "@netrics/ui/lib/disabled-reason-tooltip";

import { useLocale, useT } from "@/lib/i18n/client";
import { addWidgetBlocker, widgetTypeName } from "@/lib/studio-document";
import { newWidget } from "@/lib/studio-new-widget";

import { useDegradableCatalog } from "../context/studio-context";
import {
  useAddWidgetDrag,
  type AddWidgetMenuProps,
} from "./use-add-widget-drag";

/** A tile of the palette, and the compact rail's Add widget button. */
const TILE = cn(
  "flex h-14 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-small border border-line-soft bg-surface px-1 text-center text-xs leading-[14px] font-medium text-ink outline-none select-none",
  "not-aria-disabled:hover:bg-fill focus-visible:focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
);

/** The words under a tile's icon: two lines at most, never sideways. */
function TileText({ children }: { children: string }) {
  return (
    <span className="line-clamp-2 max-w-full break-words hyphens-auto">
      {children}
    </span>
  );
}

type Choice = {
  type: WidgetType;
  made: ReturnType<typeof newWidget>;
  /** Why it cannot be added; null when it can. */
  reason: string | null;
};

/** One tile: click adds, a pointer drag onto the canvas places it. */
function Tile({
  choice,
  label,
  name,
  onAdd,
  drag,
}: {
  choice: Choice;
  label: string;
  name: string;
  onAdd: () => void;
  drag: ReturnType<typeof useAddWidgetDrag>;
}) {
  const reasonId = useId();
  const { made, reason, type } = choice;
  return (
    <DisabledReason reason={reason ?? undefined} reasonId={reasonId}>
      <button
        type="button"
        aria-label={label}
        aria-disabled={reason !== null || undefined}
        aria-describedby={reason !== null ? reasonId : undefined}
        className={cn(TILE, "touch-none")}
        onPointerDown={(event) => {
          if ("widget" in made)
            drag.onPointerDown(event, type, made.widget, made.filters);
        }}
        onPointerMove={drag.onPointerMove}
        onPointerUp={(event) => drag.onPointerEnd(event, true)}
        onPointerCancel={(event) => drag.onPointerEnd(event, false)}
        onClick={() => {
          // A drag ends with a click on the tile: that click adds nothing.
          if (drag.suppressClick.current) {
            drag.suppressClick.current = false;
            return;
          }
          onAdd();
        }}
      >
        <Icon name={`widget-${type}`} size={18} />
        <TileText>{name}</TileText>
      </button>
    </DisabledReason>
  );
}

/**
 * Adding a widget, at the rail's foot (spec "The slides rail", my call
 * 13): with the wide rail (208 px, from 1,440 px) a `Disclosure` "Add
 * widget", open at first, with a tile per type in two columns: a click
 * adds the widget at the first free spot, a pointer drag onto the canvas
 * places it (the outline and readout of today, `useAddWidgetDrag`). In
 * the compact rail (and on tablets) a button "Add widget" opens the same
 * list as rows in a popover: a choice adds at the first free spot, no
 * drag. A type that cannot be added says its own reason. Which of the two
 * shows is the rail's width (its container), so the first paint is right.
 */
export function AddWidget(
  props: AddWidgetMenuProps & {
    /**
     * The stage's asks to open this list (the model's `addWidgetAsked`):
     * each new count opens the popover in the compact rail, or opens the
     * palette and focuses its first tile that can be added.
     */
    asked?: number;
    /** The compact rail: the list is the popover. */
    compact?: boolean;
  },
) {
  const {
    document,
    slide,
    metrics,
    imageIds,
    goals = [],
    models = [],
    tables = [],
    reviewConnectionIds = [],
    dispatch,
  } = props;
  const locale = useLocale();
  const t = useT("studio.addMenu");
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const { asked = 0, compact = false } = props;
  const [paletteOpen, setPaletteOpen] = useState(true);
  const palette = useRef<HTMLDivElement>(null);
  const answered = useRef(asked);
  const focusPending = useRef(false);
  // The empty slide's "Add widget" on the stage (Task 11): the popover in
  // the compact rail; else the palette (opened first if it was closed)
  // and the focus on its first tile that can be added.
  useEffect(() => {
    const focusFirst = () =>
      palette.current
        ?.querySelector<HTMLElement>("button:not([aria-disabled])")
        ?.focus();
    if (asked !== answered.current) {
      answered.current = asked;
      if (compact) {
        setOpen(true);
      } else if (paletteOpen) {
        focusFirst();
      } else {
        focusPending.current = true;
        setPaletteOpen(true);
      }
    } else if (focusPending.current && paletteOpen) {
      focusPending.current = false;
      focusFirst();
    }
  }, [asked, compact, paletteOpen]);
  // Goals that could not be loaded are not "no goals yet" (spec "States").
  const goalsError = useDegradableCatalog("goals")?.loadError ?? null;
  const drag = useAddWidgetDrag(props);
  const { dialog, prepare, sameSlide, proposedMappings } = drag;

  const choices: Choice[] = WIDGET_TYPES.map((type) => {
    const made = newWidget(type, {
      models,
      tables,
      metrics,
      imageIds,
      locale,
      goals,
      reviewConnectionIds,
      filters: document.settings.dataFilters ?? [],
    });
    const reason =
      "reason" in made
        ? type === "gauge" && goalsError
          ? goalsError
          : made.reason
        : addWidgetBlocker(document, slide, type, locale);
    return { type, made, reason };
  });

  /** At the first free spot, after the rows consent where one is asked. */
  function add({ made }: Choice) {
    if (!("widget" in made)) return;
    const target = slide.id;
    // The table mappings proposed for it (#947, ADR 0032 §4).
    const mappings = proposedMappings(made.filters);
    void (async () => {
      const widget = await prepare(made.widget, () => sameSlide(target));
      if (!widget || !sameSlide(target)) return;
      dispatch({ type: "addWidget", widget, ...mappings });
    })();
  }

  const label = (type: WidgetType) => t("addType", { type });

  return (
    <>
      {dialog}
      <div className="@max-[159px]/stage-rail:hidden">
        <Disclosure
          label={t("add")}
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
        >
          <p id={hintId} hidden>
            {t("hint")}
          </p>
          <div
            ref={palette}
            role="group"
            aria-label={t("group")}
            aria-describedby={hintId}
            // The tiles take the rail's width, not the text's indent.
            className="-ms-6.5 grid grid-cols-2 gap-1.5"
          >
            {choices.map((choice) => (
              <Tile
                key={choice.type}
                choice={choice}
                label={label(choice.type)}
                name={widgetTypeName(choice.type, locale)}
                onAdd={() => add(choice)}
                drag={drag}
              />
            ))}
          </div>
        </Disclosure>
      </div>
      <div className="@min-[160px]/stage-rail:hidden">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                // As high as its words need: "Widget hinzufügen" takes
                // two whole lines in the 88 px rail.
                className={cn(TILE, "h-auto min-h-14 py-2 text-[11px]")}
              >
                <Icon name="plus" size={18} />
                <span className="max-w-full break-words">{t("add")}</span>
              </button>
            }
          />
          <PopoverContent side="right" align="end" aria-label={t("group")}>
            <div className="flex flex-col gap-px">
              {choices.map((choice) => (
                <ListRow
                  key={choice.type}
                  choice={choice}
                  label={label(choice.type)}
                  name={widgetTypeName(choice.type, locale)}
                  onAdd={() => {
                    setOpen(false);
                    add(choice);
                  }}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </>
  );
}

/** A row of the popover's list: icon, name, the reason under a blocked one. */
function ListRow({
  choice,
  label,
  name,
  onAdd,
}: {
  choice: Choice;
  label: string;
  name: string;
  onAdd: () => void;
}) {
  const reasonId = useId();
  const { reason, type } = choice;
  return (
    <PopoverItem
      icon={`widget-${type}`}
      aria-label={label}
      aria-describedby={reason !== null ? reasonId : undefined}
      disabled={reason !== null}
      onClick={onAdd}
    >
      {name}
      {reason !== null ? (
        <span
          id={reasonId}
          className="block text-xs leading-4 font-normal text-ink-muted"
        >
          {reason}
        </span>
      ) : null}
    </PopoverItem>
  );
}
