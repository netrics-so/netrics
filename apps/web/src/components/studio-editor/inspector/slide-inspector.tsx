"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { IconButton } from "@netrics/ui/components/icon-button";
import { InspectorPanel } from "@netrics/ui/components/inspector-panel";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";

import { useRef, useSyncExternalStore } from "react";

import { STUDIO_LIMITS } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { StudioSlide } from "@/lib/studio-document";
import { slideTitle } from "@/lib/studio-widgets";

import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import type { InspectorTab, UnfinishedText } from "../session/unfinished-texts";
import { LegacyDashboardTab, LegacyFiltersTab } from "./fields/legacy-fields";
import { SlideTab } from "./slide-tab";
import { StudioProblems } from "./studio-problems";

const noItems: readonly UnfinishedText[] = [];

type SlideInspectorTab = Extract<
  InspectorTab,
  "slide" | "filters" | "dashboard"
>;

/** The slide inspector's tab for the Studio's tab, "slide" for a widget's. */
export function slideInspectorTab(tab: InspectorTab): SlideInspectorTab {
  return tab === "filters" || tab === "dashboard" ? tab : "slide";
}

/*
 * Nothing selected: the slide inspector (spec "The slide inspector"; web
 * UI redesign, stage 5, Task 13). Its head names the slide ("Slide 3",
 * "3 of 5 · 12 s") with a menu (Duplicate, Move up, Move down, Delete:
 * never on the last slide, and never asked: the notice offers Undo);
 * tabs Slide, Filters and Dashboard (the last marked while the dashboard
 * has problems, which head its tab). Filters and Dashboard are today's
 * editors until Task 18 rebuilds them (`legacy-fields.tsx`).
 */
export function SlideInspector({
  slide,
  removed,
}: {
  slide: StudioSlide;
  /** The removal notice (`useRemovalNotice`, held by the region). */
  removed(input: { text: string }): void;
}) {
  const t = useT("studio.inspector");
  const rail = useT("studio.rail");
  const session = useT("studio.session");
  const { inspectorTab, setInspectorTab, locale, unfinished } = useStudio();
  const { draft, slideIndex, dispatch, problems } = useStudioModelContext();
  const count = draft.slides.length;
  const index = Math.max(0, slideIndex);
  // Its name, else "Slide 3" (as the rail and the sheet name it).
  const title = slideTitle(slide, index, locale);
  const seconds = slide.durationSeconds ?? draft.settings.defaultSlideSeconds;
  const own = problems.filter((problem) => problem.slideId === null);
  const tab = slideInspectorTab(inspectorTab);
  // The Slide tab is marked for the slide's own problems (an out-of-range
  // duration) and its held texts, as a widget's tabs are.
  const entries = useSyncExternalStore(
    unfinished.subscribe,
    () => unfinished.items,
    () => noItems,
  );
  const slideMarked =
    problems.some(
      (problem) => problem.slideId === slide.id && problem.widgetId === null,
    ) ||
    entries.some(
      (entry) => entry.slideId === slide.id && entry.widgetId === null,
    );
  const filtersTab = useRef<HTMLButtonElement>(null);
  const first = index === 0;
  const last = index === count - 1;

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setInspectorTab(value as SlideInspectorTab)}
      className="h-full"
    >
      <InspectorPanel
        title={title}
        description={t("slideDescription", {
          number: index + 1,
          count,
          seconds,
        })}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  variant="ghost"
                  icon="more"
                  label={t("slideMenu")}
                />
              }
            />
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                icon="duplicate"
                disabled={count >= STUDIO_LIMITS.slides}
                disabledReason={rail("atMost", { max: STUDIO_LIMITS.slides })}
                onClick={() =>
                  dispatch({ type: "duplicateSlide", slideId: slide.id })
                }
              >
                {t("duplicate")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="arrow-up"
                disabled={first}
                disabledReason={t("firstSlide")}
                onClick={() =>
                  dispatch({
                    type: "moveSlide",
                    slideId: slide.id,
                    to: index - 1,
                  })
                }
              >
                {t("moveUp")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon="arrow-down"
                disabled={last}
                disabledReason={t("lastSlide")}
                onClick={() =>
                  dispatch({
                    type: "moveSlide",
                    slideId: slide.id,
                    to: index + 1,
                  })
                }
              >
                {t("moveDown")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                icon="trash"
                tone="danger"
                disabled={count <= 1}
                disabledReason={rail("keepOne")}
                onClick={() => {
                  dispatch({ type: "deleteSlide", slideId: slide.id });
                  removed({ text: t("slideDeleted") });
                }}
              >
                {rail("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        pinned={
          <TabsList aria-label={t("slideTabsLabel")}>
            <TabsTrigger
              value="slide"
              {...(slideMarked ? { problem: t("tabProblem") } : {})}
            >
              {t("slide")}
            </TabsTrigger>
            <TabsTrigger value="filters" ref={filtersTab}>
              {t("filters")}
            </TabsTrigger>
            <TabsTrigger
              value="dashboard"
              {...(own.length > 0 ? { problem: t("tabProblem") } : {})}
            >
              {t("dashboard")}
            </TabsTrigger>
          </TabsList>
        }
      >
        <TabsContent value="slide">
          <div className="flex flex-col gap-4">
            <SlideTab
              key={slide.id}
              slide={slide}
              index={index}
              onShowFilters={() => {
                setInspectorTab("filters");
                // The button that asked goes with the Slide tab.
                filtersTab.current?.focus();
              }}
            />
          </div>
        </TabsContent>
        <TabsContent value="filters">
          <div className="flex flex-col gap-4">
            <LegacyFiltersTab />
          </div>
        </TabsContent>
        <TabsContent value="dashboard">
          <div className="flex flex-col gap-4">
            {own.length > 0 ? (
              <StudioProblems problems={own} title={session("problems")} />
            ) : null}
            <LegacyDashboardTab />
          </div>
        </TabsContent>
      </InspectorPanel>
    </Tabs>
  );
}
