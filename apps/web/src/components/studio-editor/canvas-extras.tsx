"use client";
import type { DashboardWidget } from "@netrics/contracts";
import { widgetName } from "@/lib/studio-document";
import { useLocale, useT } from "@/lib/i18n/client";

// Canvas additions of #241: readability warnings, and copy, paste and
// duplicate for widgets (keyboard shortcuts and buttons).

/** Buttons for the same, for pointer and touch users. */
export function WidgetClipboardBar({
  selected,
  clipboard,
  onCopy,
  onPaste,
  onDuplicate,
}: {
  selected: DashboardWidget | null;
  clipboard: DashboardWidget | null;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
}) {
  const locale = useLocale();
  const t = useT("studio.clipboard");
  return (
    <div className="widget-clipboard" role="group" aria-label={t("group")}>
      <button
        type="button"
        disabled={!selected}
        onClick={onDuplicate}
        aria-keyshortcuts="Control+D Meta+D"
      >
        {t("duplicate")}
      </button>
      <button
        type="button"
        disabled={!selected}
        onClick={onCopy}
        aria-keyshortcuts="Control+C Meta+C"
      >
        {t("copy")}
      </button>
      <button
        type="button"
        disabled={!clipboard}
        onClick={onPaste}
        aria-keyshortcuts="Control+V Meta+V"
        title={
          clipboard
            ? t("pasteNamed", { name: widgetName(clipboard, locale) })
            : undefined
        }
      >
        {t("paste")}
      </button>
    </div>
  );
}
