"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import {
  KeyValueList,
  type KeyValueItem,
} from "@netrics/ui/components/key-value-list";
import { Section } from "@netrics/ui/components/section";
import { Select } from "@netrics/ui/components/select";
import { SlideThumbnail } from "@netrics/ui/components/slide-thumbnail";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import {
  DEVICE_ROTATIONS,
  DISPLAY_MODES,
  type DeviceRotation,
  type DisplayMode,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ScopeFields } from "@/components/build/scope-fields";
import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { RelativeTime } from "@/components/page/relative-time";
import { TextWithTime } from "@/components/page/text-with-time";
import { apiErrorMessage, revokeDevice } from "@/lib/api";
import { describeAppVersion, rotationKey } from "@/lib/device-heartbeat";
import { hasRotationSetting, isHandheld } from "@/lib/device-platform";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import type { ProjectScope } from "@/lib/project-scope";
import { relativeTime } from "@/lib/relative-time";
import { scopeSummary } from "@/lib/screens";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import type { ScreenRow } from "./screen-rows";
import {
  isAppleTvScreen,
  NO_DASHBOARD,
  screenDashboardOptions,
  screenPatch,
  useScreenForm,
  type ScreenForm,
} from "./use-screen-form";

/**
 * A screen's flyout (`?screen=<id>`; spec "Screens", screen flyout): the
 * place a person fixes a screen that is offline in a lobby, so what is
 * wrong and what to do come first.
 *
 * - Head: the screen's name; under it its status and platform ("Offline ·
 *   Apple TV"); as its icon a thumbnail of what it shows, "Offline" over
 *   it when it is (the thumbnail is decorative: the line under the name
 *   says it in words).
 * - An offline screen: a notice first, when it was last seen and what to
 *   check. A revoked one: since when, and that it shows nothing.
 * - Health, for every role: last seen (last opened for an iPad or
 *   iPhone), device, app with its last heartbeat, display, the day it was
 *   paired and its last error, whole and wrapped; for a role that cannot
 *   change it (and a revoked screen) also its dashboard and its limit.
 *   Nothing secret: the device contract holds no token or pairing code;
 *   the last error is the device's own text, shown as text.
 * - Settings (owners and admins, not for a revoked screen): Name,
 *   Dashboard (the active project's and the current one, and "No
 *   dashboard"), Orientation (not for an iPad or iPhone), Mode (a fixed
 *   Screen view on an Apple TV, with the reason).
 * - "Limit what this screen shows": the fixed scope (ScopeFields), or one
 *   line while there is nothing to limit or the dashboard is about to
 *   change.
 * - Footer: Revoke screen at the start, Cancel and Save at the end. One
 *   Save sends one PATCH with only what changed (useScreenForm), then the
 *   flyout closes clean with a notice. A failure keeps the input and says
 *   where it belongs. A screen revoked elsewhere meanwhile (the server's
 *   409 device_revoked, #1271) takes no changes: the flyout says so,
 *   drops the settings (nothing is left unsaved) and the list is read
 *   again, so the screen shows as revoked.
 *
 * The form's work is unsaved work: Cancel, Escape and the close button
 * ask before it is dropped, and Back, a link or the palette ask through
 * GuardedFlyout's guard. The flyout stays mounted while it slides out
 * (showing the last screen), and each opening starts from the screen as
 * saved.
 */
export function ScreenFlyout({
  workspaceId,
  row,
  dashboards,
  scope,
  canManage,
  onOpenChange,
  onRevoked,
  onRevokedElsewhere,
}: {
  workspaceId: string;
  /** The screen it shows; null while closed. */
  row: ScreenRow | null;
  /** Every dashboard; the Dashboard field narrows them (#573). */
  dashboards: ReadonlyArray<{
    id: string;
    name: string;
    projectId: string | null;
  }>;
  scope: ProjectScope;
  /** The role may change screens (`devices:manage`). */
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  /** The screen was revoked here: the page shows it revoked at once. */
  onRevoked: (id: string) => void;
  /**
   * A save found the screen revoked elsewhere (#1271): the page moves the
   * focus on once the row has left and the flyout has closed.
   */
  onRevokedElsewhere: (id: string) => void;
}) {
  // The last screen shown, so the flyout can slide out with it.
  const [shown, setShown] = useState(row);
  if (row !== null && row !== shown) setShown(row);
  if (!shown) return null;
  return (
    <ScreenPanel
      workspaceId={workspaceId}
      row={shown}
      open={row !== null}
      dashboards={dashboards}
      scope={scope}
      canManage={canManage}
      onOpenChange={onOpenChange}
      onRevoked={onRevoked}
      onRevokedElsewhere={onRevokedElsewhere}
    />
  );
}

function ScreenPanel({
  workspaceId,
  row,
  open,
  dashboards,
  scope,
  canManage,
  onOpenChange,
  onRevoked,
  onRevokedElsewhere,
}: {
  workspaceId: string;
  row: ScreenRow;
  open: boolean;
  dashboards: ReadonlyArray<{
    id: string;
    name: string;
    projectId: string | null;
  }>;
  scope: ProjectScope;
  canManage: boolean;
  onOpenChange: (open: boolean) => void;
  onRevoked: (id: string) => void;
  onRevokedElsewhere: (id: string) => void;
}) {
  const t = useT("screens");
  const common = useT("common");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const notify = useNotify();
  const confirm = useConfirmation();
  const formId = `${useId()}screen`;
  const form = useScreenForm(workspaceId, row, {
    // Revoked elsewhere: the list reads the screens again, and the page
    // moves the focus on once the row has left (#1271).
    onRevoked: () => {
      onRevokedElsewhere(row.id);
      router.refresh();
    },
  });
  const [revoking, setRevoking] = useState(false);
  /** Revoked here: nothing is unsaved any more, it is closing. */
  const [revoked, setRevoked] = useState(false);
  /** Saved or revoked: close once the clean state has rendered. */
  const [closeWhenClean, setCloseWhenClean] = useState(false);
  const asking = useRef(false);

  // Each opening starts from the screen as saved.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      form.reset();
      setRevoked(false);
      setCloseWhenClean(false);
    }
  }

  const managed =
    canManage && row.state !== "revoked" && !revoked && !form.revoked;
  const dirty = open && managed && form.dirty;
  const busy = form.saving || revoking;

  // After a save (or a revoke) the guard has seen the flyout clean, so
  // closing goes back without a question (GuardedFlyout's guard runs its
  // effect first: it is a child).
  useEffect(() => {
    if (!closeWhenClean || dirty) return;
    setCloseWhenClean(false);
    onOpenChange(false);
  }, [closeWhenClean, dirty, onOpenChange]);

  async function askToDiscard() {
    if (asking.current || busy) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("flyout.discardTitle"),
      text: t("flyout.discardText"),
      confirm: t("flyout.discard"),
      cancel: t("flyout.keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onOpenChange(false);
  }
  const requestClose = () =>
    busy ? undefined : dirty ? void askToDiscard() : onOpenChange(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!managed) return;
    const changed = screenPatch(form.saved, form.draft) !== null;
    if (!(await form.save())) return;
    if (changed) {
      notify({
        kind: "success",
        title: t("flyout.saved", { name: form.draft.name.trim() }),
      });
      router.refresh();
    }
    setCloseWhenClean(true);
  }

  async function revoke() {
    if (busy || asking.current) return;
    asking.current = true;
    const sure = await confirm.ask({
      title: t("revokeTitle", { name: row.name }),
      text: t("revokeText"),
      confirm: t("revokeConfirm"),
      cancel: common("cancel"),
      destructive: true,
    });
    asking.current = false;
    if (!sure) return;
    setRevoking(true);
    try {
      await revokeDevice(workspaceId, row.id);
      setRevoked(true);
      onRevoked(row.id);
      setCloseWhenClean(true);
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      setRevoking(false);
    }
  }

  const status =
    row.state === "away"
      ? row.lastSeenAt === null
        ? t("status.neverOpened")
        : t("status.lastOpened", {
            time: relativeTime(row.lastSeenAt, locale),
          })
      : t(`status.${row.state}`);

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || busy ? undefined : onOpenChange(false)
        }
        title={row.name}
        description={
          row.platform
            ? t("flyout.description", { status, platform: row.platform })
            : status
        }
        icon={
          // A slide without widgets draws as a plain box: the glyph says
          // more.
          row.drawing && row.drawing.stubs.length > 0 ? (
            <SlideThumbnail
              size="small"
              {...row.drawing}
              {...(row.state === "offline"
                ? { overlayLabel: t("status.offline") }
                : {})}
            />
          ) : (
            <Icon name="screen" size={18} />
          )
        }
        closeLabel={common("close")}
        // What is wrong comes first: the flyout opens on itself, so the
        // notice stays in sight, a screen reader reads the title and
        // "Offline · Apple TV" first, and a stray key edits nothing.
        initialFocus="popup"
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        footerStart={
          managed ? (
            // Quiet, as the goal flyout's Delete: the question is the
            // red step.
            <Button
              variant="ghost"
              icon="trash"
              loading={revoking}
              disabled={form.saving}
              onClick={() => void revoke()}
            >
              {t("flyout.revoke")}
            </Button>
          ) : undefined
        }
        footer={
          managed ? (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={requestClose}
              >
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                form={formId}
                loading={form.saving}
                disabled={revoking}
              >
                {common("save")}
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {common("close")}
            </Button>
          )
        }
      >
        {form.revoked ? (
          <Banner
            tone="error"
            role="alert"
            title={t("flyout.revokedElsewhere")}
          />
        ) : null}
        <StateNotice row={row} />
        <Section
          title={t("flyout.health")}
          // Who may change it, for a role that may not (not for a
          // revoked screen: nothing changes it any more).
          {...(!canManage && row.state !== "revoked"
            ? { description: t("flyout.readOnly") }
            : {})}
        >
          <ScreenHealth row={row} editable={managed} />
        </Section>
        {managed ? (
          <form
            id={formId}
            className="flex min-w-0 flex-col gap-6"
            onSubmit={(event) => void submit(event)}
            noValidate
          >
            <ScreenSettings form={form} dashboards={dashboards} scope={scope} />
            <ScreenScope workspaceId={workspaceId} row={row} form={form} />
            {form.error?.field === "form" ? (
              <Banner tone="error" role="alert" title={form.error.message} />
            ) : null}
          </form>
        ) : null}
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}

/**
 * What is wrong first: an offline screen says since when and what to
 * check; a revoked one since when. Nothing for a screen that is fine, or
 * a handheld that is simply not open now.
 */
function StateNotice({ row }: { row: ScreenRow }) {
  const t = useT("screens");
  const locale = useLocale();
  if (row.state === "offline")
    return (
      <Banner tone="error" title={t("flyout.offlineTitle")}>
        <p className="m-0">
          {row.lastSeenAt ? (
            <TextWithTime
              format={(slot) => t("flyout.offlineSeen", { time: slot })}
              value={row.lastSeenAt}
              locale={locale}
            />
          ) : (
            t("flyout.offlineNever")
          )}{" "}
          {t("flyout.offlineFix")}
        </p>
      </Banner>
    );
  if (row.state === "revoked")
    return (
      <Banner tone="info" title={t("flyout.revokedTitle")}>
        <p className="m-0">
          <TextWithTime
            format={(slot) => t("flyout.revokedNote", { time: slot })}
            value={row.revokedAt}
            locale={locale}
          />
        </p>
      </Banner>
    );
  return null;
}

/** What the screen last reported. */
function ScreenHealth({
  row,
  editable,
}: {
  row: ScreenRow;
  /** The settings below say the dashboard and the limit. */
  editable: boolean;
}) {
  const t = useT("screens");
  const devices = useT("devices");
  const locale = useLocale();
  // The day it was paired, in the viewer's zone (#749).
  const timeZone = useViewerTimeZone();
  const { device } = row;
  const heartbeat = device.heartbeat;
  const lastError = heartbeat?.lastError?.trim() ? heartbeat.lastError : null;
  const items: KeyValueItem[] = [
    {
      id: "seen",
      // An iPad or iPhone is opened, not seen: by the kind of device.
      term:
        isHandheld(device.platform) || row.state === "away"
          ? t("flyout.lastOpened")
          : t("flyout.lastSeen"),
      value: (
        <RelativeTime
          value={row.lastSeenAt}
          locale={locale}
          empty={t("flyout.never")}
        />
      ),
    },
    {
      id: "platform",
      term: t("flyout.platform"),
      value: row.platform ?? t("flyout.notReported"),
    },
    ...(editable
      ? []
      : [
          {
            id: "dashboard",
            term: t("flyout.dashboard"),
            value: row.dashboard?.name ?? t("noDashboard"),
          },
          {
            id: "scope",
            term: t("flyout.scope"),
            value:
              scopeSummary(row.filters, device.scope, {
                true: devices("yes"),
                false: devices("no"),
                missing: "—",
              }) ?? t("flyout.wholeDashboard"),
          },
        ]),
    {
      id: "app",
      term: t("flyout.app"),
      value: heartbeat ? (
        <TextWithTime
          format={(slot) =>
            t("flyout.appReported", {
              version: describeAppVersion(heartbeat.appVersion),
              time: slot,
            })
          }
          value={heartbeat.at}
          locale={locale}
        />
      ) : (
        t("flyout.noHeartbeat")
      ),
    },
    {
      id: "display",
      term: t("flyout.display"),
      value: row.display ?? t("flyout.notReported"),
    },
    {
      id: "paired",
      term: t("flyout.paired"),
      value: new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone,
      }).format(new Date(device.createdAt)),
    },
    {
      id: "error",
      term: t("flyout.lastError"),
      // The device's own words, whole and wrapped, in their direction.
      value: lastError ? (
        <span dir="auto">{lastError}</span>
      ) : (
        t("flyout.noError")
      ),
    },
  ];
  return <KeyValueList items={items} />;
}

type Form = ScreenForm;

/** Name, dashboard, orientation and mode. */
function ScreenSettings({
  form,
  dashboards,
  scope,
}: {
  form: Form;
  dashboards: ReadonlyArray<{
    id: string;
    name: string;
    projectId: string | null;
  }>;
  scope: ProjectScope;
}) {
  const t = useT("screens");
  const devices = useT("devices");
  const { draft, saved, error, saving } = form;
  const appleTv = isAppleTvScreen(saved);
  const dashboardChanged = draft.dashboardId !== saved.dashboardId;
  // The limit goes with the dashboard: said while a new one is chosen.
  const limited = saved.scope !== null || Object.keys(draft.scope).length > 0;
  const fieldError = (field: "name" | "dashboard") =>
    error?.field === field ? { error: error.message } : {};
  return (
    <Section title={t("flyout.settings")}>
      <div className="flex min-w-0 flex-col gap-5">
        <Field label={t("flyout.name")} {...fieldError("name")}>
          <Input
            name="name"
            autoComplete="off"
            maxLength={100}
            value={draft.name}
            disabled={saving}
            onChange={(event) => form.set({ name: event.target.value })}
          />
        </Field>
        <Field
          label={t("flyout.dashboard")}
          {...(dashboardChanged && limited
            ? { description: t("flyout.scopeRemoved") }
            : {})}
          {...fieldError("dashboard")}
        >
          <Combobox
            options={screenDashboardOptions(
              dashboards,
              scope,
              saved.dashboardId,
              t("noDashboard"),
            )}
            value={draft.dashboardId ?? NO_DASHBOARD}
            onValueChange={(value) =>
              form.set({
                dashboardId:
                  value === null || value === NO_DASHBOARD ? null : value,
              })
            }
            searchLabel={t("flyout.searchDashboards")}
            emptyLabel={t("flyout.noDashboardMatches")}
            unavailableLabel={t("flyout.dashboardGone")}
            disabled={saving}
          />
        </Field>
        {hasRotationSetting(saved.platform) ? (
          <Field label={t("flyout.orientation")}>
            <Select
              options={DEVICE_ROTATIONS.map((degrees) => ({
                value: String(degrees),
                label: devices(`rotations.${rotationKey(degrees)}`),
              }))}
              value={String(draft.rotation)}
              onValueChange={(value) =>
                value === null
                  ? undefined
                  : form.set({ rotation: Number(value) as DeviceRotation })
              }
              disabled={saving}
            />
          </Field>
        ) : null}
        {appleTv ? (
          <Field label={t("flyout.mode")} description={t("flyout.appleTvMode")}>
            <Select
              options={[{ value: "screen", label: devices("modes.screen") }]}
              value="screen"
              onValueChange={() => {}}
              readOnly
            />
          </Field>
        ) : (
          <Field label={t("flyout.mode")}>
            <Select
              options={DISPLAY_MODES.map((mode) => ({
                value: mode,
                label: devices(`modes.${mode}`),
              }))}
              value={draft.displayMode}
              onValueChange={(value) =>
                value === null
                  ? undefined
                  : form.set({ displayMode: value as DisplayMode })
              }
              disabled={saving}
            />
          </Field>
        )}
      </div>
    </Section>
  );
}

/** "Limit what this screen shows": the fixed scope (#500), or why not now. */
function ScreenScope({
  workspaceId,
  row,
  form,
}: {
  workspaceId: string;
  row: ScreenRow;
  form: Form;
}) {
  const t = useT("screens");
  const { draft, saved, error, saving } = form;
  const title = t("flyout.scopeTitle");
  if (draft.dashboardId !== saved.dashboardId)
    return (
      <Section title={title} description={t("flyout.scopeSaveDashboardFirst")}>
        {null}
      </Section>
    );
  if (saved.dashboardId === null)
    return (
      <Section title={title} description={t("flyout.scopeNoDashboard")}>
        {null}
      </Section>
    );
  if (row.filters.length === 0 && Object.keys(draft.scope).length === 0)
    return (
      <Section title={title} description={t("flyout.scopeNoFilters")}>
        {null}
      </Section>
    );
  return (
    <Section title={title} description={t("flyout.scopeHelp")}>
      <ScopeFields
        workspaceId={workspaceId}
        dashboardId={saved.dashboardId}
        filters={row.filters}
        value={draft.scope}
        onChange={(value) => form.set({ scope: value })}
        disabled={saving}
        {...(error?.field === "scope" ? { error: error.message } : {})}
      />
    </Section>
  );
}
