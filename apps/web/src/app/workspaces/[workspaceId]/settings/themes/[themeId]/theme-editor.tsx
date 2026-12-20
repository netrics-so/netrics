"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Section } from "@netrics/ui/components/section";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { useConfirmation } from "@/components/confirm-dialog";
import { EditorFrame } from "@/components/data/editor/editor-frame";
import { ThemePreviewFrame } from "@/components/theme-preview-frame";
import { apiErrorMessage, deleteTheme } from "@/lib/api";
import { themesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";

import { contrastChip } from "../theme-rows";
import { inUseBy, ThemeInUseModal } from "./theme-in-use-modal";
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
 * draft and offers Reload, which asks before it discards. Delete asks;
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
  const notify = useNotify();
  const confirm = useConfirmation();
  const editor = useThemeEditor(workspaceId, theme);
  const { draft, stored, fieldErrors } = editor;
  const canEdit = readOnlyReason === null;

  // Delete: one at a time; after a delete the page leaves, and nothing
  // releases the action until it has (or the page comes back from the
  // back/forward cache).
  const deleting = useRef(false);
  const [removing, setRemoving] = useState(false);
  const [left, setLeft] = useState(false);
  // The dashboards a refused delete named; kept while the dialog closes.
  const [inUse, setInUse] = useState<string[]>([]);
  const [inUseOpen, setInUseOpen] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      deleting.current = false;
      setRemoving(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const leaveDialog = useLeaveGuard(
    canEdit && editor.dirty && !left,
    common("leaveUnsaved"),
    { history: true },
  );

  async function save() {
    const name = draft.name.trim();
    if (!(await editor.save())) return;
    notify({ kind: "success", title: t("saved", { name }) });
    router.refresh();
  }

  async function reload() {
    if (editor.dirty) {
      const sure = await confirm.ask({
        title: t("reloadTitle"),
        text: t("reloadText"),
        confirm: t("reloadConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return;
    }
    await editor.reload();
  }

  async function remove() {
    if (deleting.current || !canEdit) return;
    deleting.current = true;
    setRemoving(true);
    const release = () => {
      deleting.current = false;
      setRemoving(false);
    };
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
      // Gone: nothing is left unsaved; the page leaves for Themes.
      setLeft(true);
      notify({
        kind: "success",
        title: list("deleted", { name: stored.name }),
      });
      router.push(themesHref(workspaceId));
    } catch (cause) {
      release();
      const users = inUseBy(cause);
      if (users) {
        setInUse(users);
        setInUseOpen(true);
      } else notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    }
  }

  // As on the Themes card, but red while a pair is too low to save.
  const chip = contrastChip(editor.failing, list);
  const chipTone = editor.pairs.some((pair) => pair.level === "fail")
    ? "error"
    : chip.tone;
  const readOnly = canEdit ? {} : { readOnly: true };
  const disabledMenu = readOnlyReason
    ? { disabled: true, disabledReason: readOnlyReason }
    : {};
  const nothingToSave = !editor.dirty;
  const blocked =
    editor.saveBlockedReason ?? (nothingToSave ? t("nothingToSave") : null);

  const banner = editor.conflict ? (
    <Banner
      tone="error"
      role="alert"
      title={t("conflictTitle")}
      action={
        <Button
          variant="secondary"
          size="small"
          icon="refresh"
          loading={editor.saving}
          onClick={() => void reload()}
        >
          {t("reload")}
        </Button>
      }
    >
      {t("conflictText")}
    </Banner>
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
      <div className="flex min-w-0 flex-col gap-5">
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
      <Section title={t("colours")}>
        <div className="flex min-w-0 flex-col gap-6">
          {GROUPS.map((group) => (
            <FieldGroup key={group.key} label={t(`groups.${group.key}`)}>
              <div className="flex min-w-0 flex-col gap-4">
                {group.tokens.map((token) => {
                  const label = tokenText(`${token}.label`);
                  const error = fieldErrors.tokens[token];
                  return (
                    <ColorField
                      key={token}
                      label={label}
                      description={tokenText(`${token}.help`)}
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
            </FieldGroup>
          ))}
        </div>
      </Section>
    </div>
  );

  const preview = (
    <div className="flex min-w-0 flex-col gap-6 p-1 narrow:ps-4">
      <ThemePreviewFrame tokens={draft.tokens} />
      <Section title={t("contrast")} description={t("contrastHint")}>
        {/* Said as the pairs change, whichever pane shows. */}
        <div aria-live="polite" className="min-w-0">
          <DataTable
            label={t("contrast")}
            columns={columns}
            rows={editor.pairs}
            rowKey={(pair) => pair.id}
            locale={locale}
            empty={null}
          />
        </div>
      </Section>
    </div>
  );

  return (
    <>
      <EditorFrame
        title={stored.name}
        status={<StatusChip tone={chipTone}>{chip.text}</StatusChip>}
        {...(readOnlyReason ? { description: readOnlyReason } : {})}
        back={{ href: themesHref(workspaceId), label: themesT("allThemes") }}
        primaryAction={
          canEdit ? (
            <Button
              icon="check"
              loading={editor.saving}
              disabled={blocked !== null}
              disabledReason={blocked ?? undefined}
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
        open={inUseOpen}
        themeName={stored.name}
        dashboards={inUse}
        onOpenChange={setInUseOpen}
      />
      {confirm.dialog}
      {leaveDialog}
    </>
  );
}
