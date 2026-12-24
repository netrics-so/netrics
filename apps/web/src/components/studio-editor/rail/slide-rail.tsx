"use client";

import { AddWidgetMenu } from "../add-widget-menu";
import { useStudio } from "../context/studio-context";
import { useStudioModelContext } from "../context/studio-model";
import { SlideRail } from "../slide-rail";
import { reviewConnectionIds } from "../widget-panel";

/**
 * The frame's rail (web UI redesign, stage 5, Task 8): today's slide rail
 * and add-widget menu, read from the Studio's contexts, inside the legacy
 * wrapper (`.studio-page` for the old tokens, `.studio` for studio.css)
 * until Task 10 rebuilds the rail (plan "Surface roots, task by task").
 */
export function RailRegion() {
  const { workspaceId, catalogs, setIncoming } = useStudio();
  const {
    draft,
    slide,
    primaryFormat,
    theme,
    slidesWithProblems,
    unreadable,
    dispatch,
    setConfirmDeleteSlide,
    format,
    catalog,
    tableCatalog,
    pickerMetrics,
    images,
    goals,
  } = useStudioModelContext();
  return (
    // The old rail's panel fills the region (one surface, until Task 10).
    <div className="studio-page studio flex-1" data-testid="studio-rail">
      <SlideRail
        slides={draft.slides}
        primaryFormat={primaryFormat}
        selectedSlideId={slide?.id ?? ""}
        tokens={theme.tokens}
        defaultSeconds={draft.settings.defaultSlideSeconds}
        slidesWithProblems={slidesWithProblems}
        unreadableCounts={unreadable.perSlide}
        dispatch={dispatch}
        onRequestDelete={setConfirmDeleteSlide}
      >
        {slide && format.editing && format.customFormat === null ? (
          <AddWidgetMenu
            models={catalog.models}
            tables={tableCatalog.tables}
            document={draft}
            slide={slide}
            metrics={pickerMetrics}
            imageIds={images.map((image) => image.id)}
            goals={goals}
            reviewConnectionIds={reviewConnectionIds(catalogs.connections)}
            dispatch={dispatch}
            showHeader={draft.settings.showHeader}
            primaryFormat={primaryFormat}
            onDragNew={setIncoming}
            workspaceId={workspaceId}
          />
        ) : null}
      </SlideRail>
    </div>
  );
}
