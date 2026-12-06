import { Button } from "@netrics/ui/components/button";
import { Kbd } from "@netrics/ui/components/kbd";
import { Tooltip } from "@netrics/ui/components/tooltip";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/*
 * A tooltip opens on hover or keyboard focus; the visual check focuses the
 * trigger (gallery-tooltip-trigger) and takes the open state. Room above
 * the trigger keeps the tooltip inside the section.
 */
export async function TooltipSection() {
  const t = await getT("gallery.tooltip");
  return (
    <GallerySection name="tooltip" heading={t("heading")}>
      <p className="m-0 text-ink-muted">{t("hint")}</p>
      <div className="flex justify-center pt-10">
        <Tooltip
          content={
            <>
              {t("content")}
              <Kbd>⌘K</Kbd>
            </>
          }
        >
          <Button
            variant="secondary"
            icon="search"
            data-testid="gallery-tooltip-trigger"
          >
            {t("trigger")}
          </Button>
        </Tooltip>
      </div>
    </GallerySection>
  );
}
