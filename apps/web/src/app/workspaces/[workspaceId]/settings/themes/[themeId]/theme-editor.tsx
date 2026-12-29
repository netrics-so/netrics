"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { WorkspaceTheme } from "@netrics/contracts";
import {
  THEME_FONT_SCALES,
  type ThemeColorToken,
  type ThemeFontScale,
} from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { ColorField } from "@netrics/ui/components/color-field";
import {
  DataTable,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Section } from "@netrics/ui/components/section";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useConfirmation } from "@/components/confirm-dialog";
import { EditorFrame } from "@/components/data/editor/editor-frame";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ThemePreviewFrame } from "@/components/theme-preview-frame";
import { apiErrorMessage, deleteTheme } from "@/lib/api";
import { themesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { releaseHistoryGuard, useLeaveGuard } from "@/lib/leave-guard";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { useNotify } from "@/lib/notify/notify-provider";

import { contrastChip } from "../theme-rows";
import { inUseBy, ThemeInUseModal, type ThemeUser } from "./theme-in-use-modal";
import {
  ratioNumber,
  useThemeEditor,
  type ThemePair,
} from "./use-theme-editor";

const SCALE_NAMES: Record<ThemeFontScale, "normal" | "large" | "larger"> = {
  1: "normal",
  1.15: "large",
  1.3: "larger",
};

/** The colours in the order a theme is read: canvas, text, signals, charts. */
const GROUPS: readonly {
  key: "canvas" | "text" | "signals" | "charts";
  tokens: readonly ThemeColorToken[];
}[] = [
  { key: "canvas", tokens: ["background", "surface", "border"] },
  { key: "text", tokens: ["text", "label", "muted"] },
  { key: "signals", tokens: ["accent", "up", "down", "warning"] },
  { key: "charts", tokens: ["chartLine", "chartFill"] },
];

const RESULT_TONE = { pass: "ok", warn: "warning", fail: "error" } as const;

/**
 * The theme editor (spec "Themes", Editor; the editor frame): the theme's
 * name as the page's title with its contrast chip, live; Save; Reset to
 * the base and Delete in the header's menu. The form at the start (Name,
 * Text size, one ColorField per colour token in four groups), the sample
 * slide (ThemePreview in its frame) above the contrast table at the end,
 * the two side by side with a divider remembered per browser, stacked
 * behind Edit and Preview tabs below 1020 px.
 *
 * This component holds the draft (useThemeEditor) and its leave guard,
 * and stays mounted for the page's whole life. A save conflict keeps the
 * draft and offers Load theirs (asks first) or Save mine anyway (#1207,
 * the shared useSaveConflict). Delete asks;
 * a theme in use is told with ThemeInUseModal; a deleted theme leaves
 * for Themes, the action busy until the page changes. Without
 * `dashboards:update` (`readOnlyReason`) every field is read-only, Save
 * is absent and the menu's actions say why they are disabled.
 */
export function ThemeEditor({
  workspaceId,
  theme,
  baseName,
  readOnlyReason,
  initialSplit,
}: {
  workspaceId: string;
  theme: WorkspaceTheme;
  /** The base built-in's name in the reader's language. */
  baseName: string;
  /** Why the role cannot change themes; null when it can. */
  readOnlyReason: string | null;
  /** The divider's place from the split cookie (parseSplit). */
  initialSplit: number;
}) {
  const t = useT("themes.editor");
  const list = useT("themes.list");
  const themesT = useT("themes");
  const tokenText = useT("themes.tokens");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const editor = useThemeEditor(workspaceId, theme, {
    // "Save mine anyway" after a save conflict: as after Save.
    onSaved: (saved) => {
      notify({ kind: "success", title: t("saved", { name: saved.name }) });
      refreshRoute();
    },
    // The theme deleted meanwhile: the page's own way back (its leave
    // guard asks about the unsaved draft).
    leave: {
      label: themesT("allThemes"),
      onLeave: () => router.push(themesHref(workspaceId)),
    },
  });
  const { draft, stored, fieldErrors } = editor;
  const canEdit = readOnlyReason === null;

  // Delete: one at a time; after a delete the page leaves, and nothing
  // releases the action until it has: only the page coming back from the
  // back/forward cache, or a navigation that never lands (given up after
  // NAVIGATION_GIVE_UP_MS), frees it.
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const [left, setLeft] = useState(false);
  const giveUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useCallback(() => {
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = null;
    deleting.current = false;
    setRemoving(false);
  }, []);
  // The dashboards a refused delete named; kept while the dialog closes.
  const [inUse, setInUse] = useState<ThemeUser[]>([]);
  const [inUseOpen, setInUseOpen] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) release();
    };
    window.addEventListener("pageshow", restored);
    return () => {
      window.removeEventListener("pageshow", restored);
      if (giveUp.current) clearTimeout(giveUp.current);
    };
  }, [release]);

  const leaveDialog = useLeaveGuard(
    canEdit && editor.dirty && !left,
    common("leaveUnsaved"),
    { history: true },
  );

  async function save() {
    const name = draft.name.trim();
    if (!(await editor.save())) return;
    notify({ kind: "success", title: t("saved", { name }) });
    refreshRoute();
  }

  async function remove() {
    if (deleting.current || !canEdit) return;
    deleting.current = true;
    setRemoving(true);
    try {
      const sure = await confirm.ask({
        title: list("deleteTitle", { name: stored.name }),
        text: list("deleteText"),
        confirm: list("deleteConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) {
        release();
        return;
      }
      await deleteTheme(workspaceId, stored.id);
      // Unsaved work held an entry of the leave guard's own above the
      // editor's: off it first, so the editor's entry is the one Themes
      // takes the place of.
      await releaseHistoryGuard();
      // Gone: nothing is left unsaved. The page leaves for Themes in
      // place of its own entry, so Back from Themes never shows the
      // deleted theme; busy until it has left.
      setLeft(true);
      notify({
        kind: "success",
        title: list("deleted", { name: stored.name }),
      });
      router.replace(themesHref(workspaceId));
      giveUp.current = setTimeout(release, NAVIGATION_GIVE_UP_MS);
    } catch (cause) {
      release();
      const users = inUseBy(cause);
      if (users) {
        setInUse(users);
        setInUseOpen(true);
      } else notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    }
  }

  // As on the Themes card ("AA", "2 pairs below AA"), but in its own
  // words and red while pairs are too low to save.
  const chip =
    editor.tooLow > 0
      ? {
          tone: "error" as const,
          text: t("chipTooLow", { count: editor.tooLow }),
        }
      : contrastChip(editor.failing, list);
  // Below AA but saveable: said beside Save, under the title.
  const saveWarning =
    canEdit && editor.tooLow === 0 && editor.failing > 0
      ? t("saveWarning", { count: editor.failing })
      : null;
  const description = readOnlyReason ?? saveWarning;
  const readOnly = canEdit ? {} : { readOnly: true };
  const disabledMenu = readOnlyReason
    ? { disabled: true, disabledReason: readOnlyReason }
    : {};
  const nothingToSave = !editor.dirty;
  const blocked =
    editor.saveBlockedReason ?? (nothingToSave ? t("nothingToSave") : null);

  const banner = editor.conflict.banner ? (
    editor.conflict.banner
  ) : editor.error ? (
    <Banner tone="error" role="alert" title={editor.error} />
  ) : null;

  const columns: DataTableColumn<ThemePair>[] = [
    {
      id: "pair",
      label: t("columns.pair"),
      role: "primary",
      priority: "always",
      cell: (pair) => pair.label,
    },
    {
      id: "ratio",
      label: t("columns.ratio"),
      align: "end",
      priority: "always",
      cell: (pair) => (
        <span className="tabular-nums">
          {t("ratio", { ratio: ratioNumber(pair.ratio, locale) })}
        </span>
      ),
    },
    {
      id: "result",
      label: t("columns.result"),
      role: "status",
      priority: "always",
      cell: (pair) => (
        <StatusChip tone={RESULT_TONE[pair.level]}>
          {t(`levels.${pair.level}`)}
        </StatusChip>
      ),
    },
  ];

  const edit = (
    <div className="flex max-w-180 min-w-0 flex-col gap-8 p-1 narrow:pe-4">
      <div className="grid min-w-0 gap-5 phone:grid-cols-2">
        <Field
          label={t("name")}
          description={t("basedOn", { name: baseName })}
          {...(fieldErrors.name ? { error: fieldErrors.name } : {})}
        >
          <Input
            autoComplete="off"
            maxLength={100}
            value={draft.name}
            onChange={(event) => editor.setName(event.target.value)}
            {...readOnly}
          />
        </Field>
        <Field label={t("textSize")} description={t("textSizeHint")}>
          <Select
            value={String(draft.tokens.fontScale)}
            onValueChange={(value) =>
              editor.setTextSize(Number(value) as ThemeFontScale)
            }
            options={THEME_FONT_SCALES.map((scale) => ({
              value: String(scale),
              label: t(`scales.${SCALE_NAMES[scale]}`, {
                factor: new Intl.NumberFormat(locale, {
                  minimumFractionDigits: 1,
                }).format(scale),
              }),
            }))}
            {...readOnly}
          />
        </Field>
      </div>
      {GROUPS.map((group) => (
        <Section key={group.key} title={t(`groups.${group.key}`)}>
          {/* Two colours a row from 720 px: a hex code needs no more. */}
          <div className="grid min-w-0 gap-5 phone:grid-cols-2">
            {group.tokens.map((token) => {
              const label = tokenText(`${token}.label`);
              const error = fieldErrors.tokens[token];
              return (
                <ColorField
                  key={token}
                  label={label}
                  description={
                    editor.fieldWarnings[token] ?? tokenText(`${token}.help`)
                  }
                  {...(error ? { error } : {})}
                  pickerLabel={t("colourPicker", { label })}
                  invalidLabel={t("enterColour")}
                  value={draft.tokens[token]}
                  text={draft.texts[token]}
                  onTextChange={(text, colour) =>
                    editor.setText(token, text, colour)
                  }
                  onValueChange={(colour) => editor.setToken(token, colour)}
                  {...readOnly}
                />
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );

  const preview = (
    <div className="flex min-w-0 flex-col gap-6 p-1 narrow:ps-4">
      <div data-testid="theme-preview" className="min-w-0">
        <ThemePreviewFrame tokens={draft.tokens} />
      </div>
      <Section title={t("contrast")} description={t("contrastHint")}>
        <DataTable
          label={t("contrast")}
          columns={columns}
          rows={editor.pairs}
          rowKey={(pair) => pair.id}
          locale={locale}
          empty={null}
        />
      </Section>
    </div>
  );

  return (
    <>
      <EditorFrame
        title={stored.name}
        status={<StatusChip tone={chip.tone}>{chip.text}</StatusChip>}
        {...(description ? { description } : {})}
        back={{ href: themesHref(workspaceId), label: themesT("allThemes") }}
        primaryAction={
          canEdit ? (
            <Button
              icon="check"
              loading={editor.saving}
              disabled={blocked !== null}
              disabledReason={blocked ?? undefined}
              // The below-AA line is said by Save itself too: the
              // header's line scrolls away on a phone, the pinned bar's
              // Save stays (its tooltip, and its description).
              {...(saveWarning ? { description: saveWarning } : {})}
              onClick={() => void save()}
            >
              {t("save")}
            </Button>
          ) : null
        }
        menuActions={[
          {
            label: t("resetTo", { name: baseName }),
            icon: "refresh",
            onClick: editor.reset,
            ...disabledMenu,
          },
          {
            label: list("delete"),
            icon: "trash",
            tone: "danger",
            onClick: () => void remove(),
            ...(removing ? { disabled: true } : {}),
            ...disabledMenu,
          },
        ]}
        moreLabel={t("more")}
        banner={banner}
        edit={edit}
        preview={preview}
        splitKey="theme"
        initialSplit={initialSplit}
        labels={{
          divider: t("divider"),
          panes: t("panes"),
          edit: t("edit"),
          preview: t("preview"),
        }}
      />
      <ThemeInUseModal
        workspaceId={workspaceId}
        open={inUseOpen}
        themeName={stored.name}
        dashboards={inUse}
        onOpenChange={setInUseOpen}
      />
      {/* The verdict in one line, said as it changes, whichever pane
          shows (the table itself is not re-read on every colour). */}
      <span aria-live="polite" className="sr-only">
        {chip.text}
      </span>
      {confirm.dialog}
      {leaveDialog}
    </>
  );
}
