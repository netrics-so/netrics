"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { Input } from "@netrics/ui/components/input";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { NumberField } from "@netrics/ui/components/number-field";
import { Slider } from "@netrics/ui/components/slider";
import { Switch } from "@netrics/ui/components/switch";
import { useState } from "react";

import {
  BACKGROUND_DIM,
  SLIDE_SECONDS,
  STUDIO_LIMITS,
  type DashboardFilterValue,
} from "@netrics/domain";

import { ScopeFields } from "@/components/build/scope-fields";
import { pinnedTableVersions } from "@/lib/dashboard-data-api";
import { useT } from "@/lib/i18n/client";
import {
  filterValueStep,
  typedStep,
  type EditStep,
  type StudioSlide,
} from "@/lib/studio-document";

import { useStudio } from "../context/studio-context";
import { heldNumber, useHeld } from "../session/use-held";
import { ImageField } from "./image-field";

type Scope = Record<string, DashboardFilterValue>;

/** Whether a scope entry limits anything ("all" is no entry). */
function restricts(value: DashboardFilterValue): boolean {
  return (
    value !== null &&
    (value.kind === "values"
      ? value.values.length > 0
      : value.from !== null || value.to !== null)
  );
}

/*
 * The slide's own settings (spec "The slide inspector", "Slide tab"; web
 * UI redesign, stage 5): its name, how long it shows (empty: the
 * dashboard's default), whether screens show it, its background with the
 * dim, its logo (its own or the dashboard's) and its scope per shared
 * filter (#707), read at the versions the draft's widgets pin.
 */
/**
 * The Duration field's element id, per slide (an issue's link finds its
 * own slide's field, never another's).
 */
export function slideDurationId(slideId: string): string {
  return `inspector-slide-duration-${slideId}`;
}

export function SlideTab({
  slide,
  index,
  onShowFilters,
  removed,
}: {
  slide: StudioSlide;
  index: number;
  /** The inspector's removal notice (its images' Remove offers Undo). */
  removed?: (input: { text: string }) => void;
  /**
   * "Open the Filters tab": shows it and gives it the focus. None in
   * review mode, which has no Filters tab.
   */
  onShowFilters?: () => void;
}) {
  const t = useT("studio.slideTab");
  const review = useT("studio.review");
  const rail = useT("studio.rail");
  const inspector = useT("studio.inspector");
  const { workspaceId, dashboardId } = useStudio();
  const { draft, dispatch } = useStudio();
  const update = (patch: Parameters<typeof updateSlide>[0]) =>
    dispatch(updateSlide(patch, slide.id));
  // Typed (or dragged): its changes join one undo step while it goes on.
  const type = (patch: Parameters<typeof updateSlide>[0]) =>
    dispatch(updateSlide(patch, slide.id, "typing"));
  const defaultSeconds = draft.settings.defaultSlideSeconds;
  const filters = draft.settings.dataFilters ?? [];
  // A whole number outside 5 to 3,600 goes into the draft as before:
  // the slide's problem says so and Save refuses it (the banner names the
  // slide). Only a text that is no number ("1,", "abc") is held as
  // unfinished; an empty one is the default.
  const duration = useHeld({
    key: `field:slide:${slide.id}:duration`,
    value: slide.durationSeconds,
    at: {
      widgetId: null,
      slideId: slide.id,
      tab: "slide",
      fieldId: slideDurationId(slide.id),
      label: t("duration"),
    },
    parse: (text, parsed: number | null) =>
      /^\d+$/.test(text.trim())
        ? { ok: true, value: Number(text.trim()) }
        : heldNumber(true)(text, parsed),
  });
  // A filter ticked without a value yet limits nothing: it stays ticked
  // here and enters the slide's scope once it has a value.
  const [ticked, setTicked] = useState<{ slideId: string; scope: Scope }>({
    slideId: slide.id,
    scope: {},
  });
  const pending = ticked.slideId === slide.id ? ticked.scope : {};
  const scope: Scope = { ...(slide.scope as Scope), ...pending };

  return (
    <>
      <Field label={t("name")}>
        <Input
          value={slide.name ?? ""}
          maxLength={STUDIO_LIMITS.slideNameLength}
          placeholder={rail("slide", { number: index + 1 })}
          onChange={(event) =>
            type({
              name: event.target.value === "" ? null : event.target.value,
            })
          }
        />
      </Field>
      <Field label={t("duration")} description={t("durationHelp")}>
        <NumberField
          id={slideDurationId(slide.id)}
          value={slide.durationSeconds}
          min={SLIDE_SECONDS.min}
          max={SLIDE_SECONDS.max}
          step={1}
          unit={t("seconds")}
          placeholder={String(defaultSeconds)}
          text={duration.text}
          onTextChange={(text, parsed) => {
            // A number the field takes (or none, the default) reaches the
            // draft through onValueChange; a whole number it does not
            // take, here.
            const read = duration.onTextChange(text, parsed);
            if (read.ok && read.value !== null && parsed === null)
              type({ durationSeconds: read.value });
          }}
          // Typed digits join; each step (the arrows, +, −) is its own.
          onValueChange={(durationSeconds, how) =>
            dispatch(updateSlide({ durationSeconds }, slide.id, typedStep(how)))
          }
          labels={{
            increment: inspector("increase"),
            decrement: inspector("decrease"),
          }}
        />
      </Field>
      <Switch
        label={t("showOnScreens")}
        description={t("showOnScreensHelp")}
        checked={slide.enabled}
        onCheckedChange={(enabled) => update({ enabled })}
      />
      <ImageField
        label={t("background")}
        value={slide.background?.imageId ?? null}
        allowNone
        {...(removed ? { removed } : {})}
        onChange={(imageId) =>
          update({
            background: imageId
              ? {
                  imageId,
                  dim: slide.background?.dim ?? BACKGROUND_DIM.default,
                }
              : null,
          })
        }
      />
      {slide.background ? (
        <Slider
          label={t("dim")}
          value={slide.background.dim}
          min={BACKGROUND_DIM.min}
          max={BACKGROUND_DIM.max}
          step={5}
          valueText={(percent) => t("dimValue", { percent })}
          onValueChange={(dim) =>
            type({
              background: { imageId: slide.background!.imageId, dim },
            })
          }
          // A drag (or a key) ends: the next one is a step of its own.
          onValueCommitted={() => dispatch({ type: "endTyping" })}
        />
      ) : null}
      <ImageField
        label={t("logo")}
        value={slide.logoImageId}
        option={{ label: t("dashboardLogo"), value: "dashboard" }}
        {...(removed ? { removed } : {})}
        onChange={(logoImageId) => update({ logoImageId })}
      />
      <InspectorSection
        title={t("scope")}
        {...(filters.length > 0 ? { description: t("scopeHint") } : {})}
      >
        {filters.length > 0 ? (
          <ScopeFields
            workspaceId={workspaceId}
            dashboardId={dashboardId}
            valuesFrom={{ versions: pinnedTableVersions(draft.slides) }}
            filters={filters}
            value={scope}
            onChange={(next) => {
              const kept = Object.entries(next);
              // The one filter whose value changed while it stays ticked:
              // a range's typed end joins its keystrokes. A tick or an
              // untick, and any other choice, is a step of its own.
              const changed = filters.filter(
                (filter) =>
                  filter.id in next &&
                  filter.id in scope &&
                  JSON.stringify(next[filter.id]) !==
                    JSON.stringify(scope[filter.id]),
              );
              const membership =
                Object.keys(next).length !== Object.keys(scope).length ||
                Object.keys(next).some((id) => !(id in scope));
              const step =
                !membership && changed.length === 1
                  ? filterValueStep(changed[0]!)
                  : undefined;
              setTicked({
                slideId: slide.id,
                scope: Object.fromEntries(
                  kept.filter(([, value]) => !restricts(value)),
                ),
              });
              (step === "typing" ? type : update)({
                scope: Object.fromEntries(
                  kept.filter(([, value]) => restricts(value)),
                ) as StudioSlide["scope"],
              });
            }}
          />
        ) : (
          <div className="flex min-w-0 flex-col items-start gap-2">
            <InlineMessage tone="muted">
              {/* Review mode has no Filters tab. */}
              {onShowFilters ? t("noFilters") : review("noFilters")}
            </InlineMessage>
            {onShowFilters ? (
              <Button
                variant="ghost"
                size="small"
                icon="filter"
                onClick={onShowFilters}
              >
                {t("toFilters")}
              </Button>
            ) : null}
          </div>
        )}
      </InspectorSection>
    </>
  );
}

function updateSlide(
  patch: Extract<
    import("@/lib/studio-document").StudioAction,
    { type: "updateSlide" }
  >["patch"],
  slideId: string,
  step?: EditStep,
) {
  return {
    type: "updateSlide" as const,
    slideId,
    patch,
    ...(step ? { step } : {}),
  };
}
