"use client";

import { useCallback } from "react";

import type { ScreenFormat } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import type { StudioAction } from "@/lib/studio-document";
import { formatRatio } from "@/lib/studio-formats";

/** The removal notice (`useRemovalNotice`), or nothing where none shows. */
export type RemovalNotice = (input: { text: string }) => void;

/**
 * Removes a widget the one way every caller does (spec "Consistency
 * rules", Removal; owner's call 7: "Undo, no question"): in the primary
 * format it is deleted ("Widget deleted."), in a custom format it is
 * hidden there ("Widget hidden in 9:16."), and the notice offers Undo.
 * The canvas's Delete key and the inspector's Delete and Hide use it, so
 * a third caller cannot forget the notice. Where the focus goes is the
 * caller's: it knows which of its controls went.
 */
export function useRemoveWidget(
  dispatch: (action: StudioAction) => void,
  removed: RemovalNotice,
): (widgetId: string, customFormat: ScreenFormat | null) => void {
  const t = useT("studio.inspector");
  return useCallback(
    (widgetId, customFormat) => {
      if (customFormat) {
        dispatch({
          type: "setWidgetHidden",
          widgetId,
          format: customFormat,
          hidden: true,
        });
        removed({
          text: t("widgetHidden", { ratio: formatRatio(customFormat) }),
        });
        return;
      }
      dispatch({ type: "deleteWidget", widgetId });
      removed({ text: t("widgetDeleted") });
    },
    [dispatch, removed, t],
  );
}
