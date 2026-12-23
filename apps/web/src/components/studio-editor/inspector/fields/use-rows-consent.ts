"use client";
import type { PublishedModelCatalog } from "@netrics/contracts";
import { probeRowsPersonal } from "@/lib/rows-probe";
import { useTrackEdit } from "@/lib/studio-pending";
import {
  type Locale,
  type DashboardDataFilter,
  type RowsWidgetBinding,
} from "@netrics/domain";
import { useConfirmation, type Question } from "@/components/confirm-dialog";
import { webTranslator } from "@/lib/i18n/catalogs";
import { useLocale } from "@/lib/i18n/client";
import {
  rowsConsent,
  rowsSourceFields,
  withPersonalFields,
} from "@/lib/studio-rows";
import { type BindableTable } from "@/lib/studio-tables";

type CatalogModel = PublishedModelCatalog["models"][number];

/**
 * The question before personal fields are shown on screens (#948, owner
 * decision): it names the personal columns and says that every TV and
 * kiosk showing the dashboard shows them to anyone in the room.
 */
export function personalQuestion(
  names: readonly string[],
  locale: Locale,
): Question {
  const t = webTranslator(locale, "data.dashboard.rows");
  return {
    title: t("personalTitle"),
    text: names.length
      ? t("personalText", {
          list: new Intl.ListFormat(locale, { type: "conjunction" }).format(
            names,
          ),
          count: names.length,
        })
      : t("personalTextUnknown"),
    confirm: t("personalConfirm"),
    cancel: t("personalCancel"),
  };
}

/** Asks `personalQuestion` in the app's dialog; render `dialog`. */
export function usePersonalConfirmation() {
  const locale = useLocale();
  const { ask, dialog } = useConfirmation();
  const confirm = (names: readonly string[]) =>
    ask(personalQuestion(names, locale));
  return { confirm, dialog };
}

/**
 * A new rows widget, or another widget changed into one (#948 review),
 * checked before it is made: the server's read of its binding without a
 * confirmation and the catalogue name the personal fields it shows; those
 * are asked for, and confirming adds exactly them (`personalFields`).
 * `prepare` answers the widget to make, or null when cancelled; any other
 * widget as it is.
 */
export function useRowsWidgetConsent(
  workspaceId: string | undefined,
  filters: readonly DashboardDataFilter[],
  tables: readonly BindableTable[],
  models: readonly CatalogModel[],
) {
  const { confirm, dialog } = usePersonalConfirmation();
  const track = useTrackEdit();
  const check = async <W extends { type: string }>(
    widget: W,
    isCurrent: () => boolean,
  ): Promise<W | null> => {
    const binding = (widget as unknown as { binding: RowsWidgetBinding })
      .binding;
    const server = workspaceId
      ? await probeRowsPersonal(workspaceId, filters, binding)
      : {};
    if (!isCurrent()) return null;
    const consent = rowsConsent(
      binding,
      binding.columns,
      rowsSourceFields(binding.source, tables, models),
      server,
    );
    if (consent.confirm && !(await confirm(consent.confirm))) return null;
    return {
      ...widget,
      binding: withPersonalFields(binding, consent.personalFields),
    };
  };
  /**
   * The widget to make once checked. The check counts as a pending edit
   * of the Studio until it answers (#1022); the caller's dispatch follows
   * in the same turn, so no save comes between.
   */
  const prepare = <W extends { type: string }>(
    widget: W,
    /** Whether it is still wanted once the server answered (#948 review). */
    isCurrent: () => boolean = () => true,
  ): Promise<W | null> =>
    widget.type !== "rows"
      ? Promise.resolve(widget)
      : // Moot (another slide, a newer choice): no longer pending.
        track(check(widget, isCurrent), isCurrent);
  return { prepare, dialog };
}
