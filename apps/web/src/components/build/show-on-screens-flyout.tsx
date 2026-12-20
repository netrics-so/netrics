"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Icon } from "@netrics/ui/components/icon";
import { Skeleton } from "@netrics/ui/components/skeleton";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { Device } from "@netrics/contracts";

import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import {
  apiErrorMessage,
  fetchDashboards,
  fetchDevices,
  updateDevice,
} from "@/lib/api";
import { pairHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { assignmentChanges, scopeLimits, screenState } from "@/lib/screens";

import { ScreenStatusChip } from "./screen-status-chip";

/*
 * "Show on screens" (spec "Show on screens"; plan Task 15): which of the
 * workspace's screens show one dashboard. The Studio's AssignTvs as an
 * app flyout, opened as URL state by its page (`?onscreens=<id>` on
 * Dashboards, `?onscreens=1` on a dashboard's page) for a role with
 * `devices:manage`.
 *
 * - It reads the screens and the dashboards' names itself, in the
 *   browser, each time it opens: skeleton rows meanwhile, an error Banner
 *   with "Try again" when the read fails. The statuses are then current.
 * - Body: one Checkbox row per active screen (revoked ones are history),
 *   by name, with its status chip. What a tick takes away is said before
 *   the click: "Shows Sales now" for a screen on another dashboard, "Shows
 *   no dashboard once saved" for one unticked here, and for a screen with
 *   a fixed scope whose tick changed, that its limit is removed (the move
 *   sends `scope: null`; the server refuses it without). Offline screens,
 *   handhelds and kiosks are rows like any other: a screen shows what it
 *   is given once it is on again.
 * - No screens: an EmptyState whose "Pair a screen" opens the pairing
 *   flyout on Screens with this dashboard chosen.
 * - Footer: Cancel and Save, which names the count once a tick changed
 *   ("Show on 3 screens"). Save sends one updateDevice per change, in
 *   order, under a progress notice. A failure stops there: the screens
 *   done are changed (the page is told, `onSaved`), the rest stay ticked,
 *   and a Banner says "2 of 5 screens changed" with the reason. After a
 *   whole save the flyout closes clean.
 *
 * Unsaved ticks are unsaved work: Cancel, Escape and the close button ask
 * first, and Back, a link or the palette ask through GuardedFlyout. Each
 * opening (and another dashboard opened in place) starts from the screens
 * as they are.
 */

export type ShowOnScreensFlyoutProps = {
  workspaceId: string;
  /** The dashboard whose screens are chosen; null: closed. */
  dashboard: { id: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  /** Screens changed (also part-way): the page reads its chips again. */
  onSaved: () => void;
};

export function ShowOnScreensFlyout({
  workspaceId,
  dashboard,
  onOpenChange,
  onSaved,
}: ShowOnScreensFlyoutProps) {
  // The last dashboard shown, so the flyout can slide out with it.
  const [shown, setShown] = useState(dashboard);
  if (
    dashboard !== null &&
    (dashboard.id !== shown?.id || dashboard.name !== shown.name)
  )
    setShown(dashboard);
  if (!shown) return null;
  return (
    <ShowOnScreensPanel
      workspaceId={workspaceId}
      dashboard={shown}
      open={dashboard !== null}
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />
  );
}

type Loaded = {
  status: "ready";
  /** The active screens, by name. */
  devices: Device[];
  /** Every dashboard's name by id, for "Shows {name} now". */
  names: ReadonlyMap<string, string>;
  /** When they were read: their status chips are of that moment. */
  now: number;
};
type Load =
  { status: "loading" } | { status: "error"; reason: string } | Loaded;

/** A save that stopped part-way: how many changed, and why the rest did not. */
type Failure = { done: number; total: number; reason: string };

function ShowOnScreensPanel({
  workspaceId,
  dashboard,
  open,
  onOpenChange,
  onSaved,
}: {
  workspaceId: string;
  dashboard: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const t = useT("showOnScreens");
  const devicesT = useT("devices");
  const common = useT("common");
  const locale = useLocale();
  const notify = useNotify();
  const confirm = useConfirmation();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Each read of the screens; a newer one makes an older answer stale. */
  const [attempt, setAttempt] = useState(0);
  /** Saved: close once the clean state has rendered. */
  const [closeWhenClean, setCloseWhenClean] = useState(false);
  const busy = useRef(false);
  const asking = useRef(false);

  // Each opening, and another dashboard opened in place, starts from the
  // screens as they are now.
  const session = open ? dashboard.id : null;
  const [current, setCurrent] = useState<string | null>(null);
  if (session !== current) {
    setCurrent(session);
    if (session !== null) {
      setLoad({ status: "loading" });
      setChecked(new Set());
      setFailure(null);
      setCloseWhenClean(false);
      setAttempt((n) => n + 1);
    }
  }

  const dashboardId = dashboard.id;
  useEffect(() => {
    if (attempt === 0) return;
    let stale = false;
    void Promise.all([fetchDevices(workspaceId), fetchDashboards(workspaceId)])
      .then(([{ devices }, { dashboards }]) => {
        if (stale) return;
        const collator = new Intl.Collator(locale, { numeric: true });
        const active = devices
          .filter((device) => device.revokedAt === null)
          .toSorted(
            (a, b) =>
              collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
          );
        setLoad({
          status: "ready",
          devices: active,
          names: new Map(dashboards.map((d) => [d.id, d.name])),
          now: Date.now(),
        });
        setChecked(
          new Set(
            active
              .filter((device) => device.dashboardId === dashboardId)
              .map((device) => device.id),
          ),
        );
      })
      .catch((cause: unknown) => {
        if (!stale)
          setLoad({ status: "error", reason: apiErrorMessage(cause, locale) });
      });
    return () => {
      stale = true;
    };
    // A new read only per attempt: an opening or "Try again".
  }, [attempt]);

  const changes =
    load.status === "ready"
      ? assignmentChanges(load.devices, dashboardId, checked)
      : [];
  const dirty = open && changes.length > 0;

  // After a whole save the guard has seen the flyout clean, so closing
  // goes back without a question (GuardedFlyout's guard runs first).
  useEffect(() => {
    if (!closeWhenClean || dirty) return;
    setCloseWhenClean(false);
    onOpenChange(false);
  }, [closeWhenClean, dirty, onOpenChange]);

  async function askToDiscard() {
    if (asking.current || busy.current) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) onOpenChange(false);
  }
  const requestClose = () =>
    saving ? undefined : dirty ? void askToDiscard() : onOpenChange(false);

  async function save() {
    if (busy.current || load.status !== "ready" || changes.length === 0) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    const count = load.devices.filter((device) =>
      checked.has(device.id),
    ).length;
    const notice = notify({
      kind: "progress",
      title: t("saving", { name: dashboard.name }),
    });
    let devices = load.devices;
    let done = 0;
    try {
      for (const { deviceId, ...body } of changes) {
        const { device } = await updateDevice(workspaceId, deviceId, body);
        devices = devices.map((other) =>
          other.id === device.id ? device : other,
        );
        done += 1;
      }
      setLoad({ ...load, devices });
      notice.update({
        kind: "success",
        title: t("saved", { name: dashboard.name, count }),
      });
      onSaved();
      setCloseWhenClean(true);
    } catch (cause) {
      // The screens done are changed; the rest stay ticked to try again.
      setLoad({ ...load, devices });
      const partial = t("partial", { done, total: changes.length });
      setFailure({
        done,
        total: changes.length,
        reason: apiErrorMessage(cause, locale),
      });
      notice.update({ kind: "error", title: partial });
      if (done > 0) onSaved();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const ticked =
    load.status === "ready"
      ? load.devices.filter((device) => checked.has(device.id)).length
      : 0;

  return (
    <>
      <GuardedFlyout
        open={open}
        // Closed this way only when nothing is unsaved, or after Leave at
        // browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next || saving ? undefined : onOpenChange(false)
        }
        title={t("title")}
        description={t("description", { name: dashboard.name })}
        icon={<Icon name="screen" size={18} />}
        closeLabel={common("close")}
        // Its rows arrive after it opens (read in the browser), so there
        // is no field to start in: it opens on itself, a screen reader
        // reads the title and which dashboard, and Tab goes on from there.
        initialFocus="popup"
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={saving}
              onClick={requestClose}
            >
              {common("cancel")}
            </Button>
            <Button
              loading={saving}
              disabled={changes.length === 0}
              onClick={() => void save()}
              data-testid="show-on-screens-save"
            >
              {changes.length > 0
                ? t("saveCount", { count: ticked })
                : t("save")}
            </Button>
          </>
        }
      >
        {failure ? (
          <Banner
            tone="error"
            role="alert"
            title={t("partial", { done: failure.done, total: failure.total })}
          >
            <p className="m-0">{failure.reason}</p>
            <p className="m-0">{t("partialText")}</p>
          </Banner>
        ) : null}
        {load.status === "loading" ? (
          <ScreenRowsSkeleton label={t("loading")} />
        ) : load.status === "error" ? (
          <Banner
            tone="error"
            role="alert"
            title={t("loadFailed")}
            action={
              <Button
                size="small"
                variant="secondary"
                onClick={() => {
                  setLoad({ status: "loading" });
                  setAttempt((n) => n + 1);
                }}
              >
                {common("retry")}
              </Button>
            }
          >
            {load.reason}
          </Banner>
        ) : load.devices.length === 0 ? (
          <EmptyState
            icon="screen"
            title={t("empty.title")}
            description={t("empty.text", { name: dashboard.name })}
            action={
              <Button icon="plus" asChild>
                <Link href={pairHref(workspaceId, { dashboardId })}>
                  {t("empty.pair")}
                </Link>
              </Button>
            }
          />
        ) : (
          <FieldGroup label={t("screens")} description={t("intro")}>
            {load.devices.map((device) => {
              const on = checked.has(device.id);
              const changed = on !== (device.dashboardId === dashboardId);
              const limit = changed
                ? scopeLimits(device.scope, {
                    true: devicesT("yes"),
                    false: devicesT("no"),
                    missing: "—",
                  })
                : null;
              const scoped = {
                scoped: limit ? "yes" : "no",
                limit: limit ?? "",
              };
              const other =
                device.dashboardId === null
                  ? null
                  : (load.names.get(device.dashboardId) ?? null);
              const description =
                device.dashboardId === dashboardId
                  ? on
                    ? undefined
                    : t("row.leaves", scoped)
                  : device.dashboardId === null
                    ? t("row.showsNone")
                    : other !== null
                      ? t("row.showsOther", { name: other, ...scoped })
                      : t("row.showsAnother", scoped);
              return (
                <Checkbox
                  key={device.id}
                  data-device-id={device.id}
                  label={device.name}
                  {...(description ? { description } : {})}
                  badges={
                    <ScreenStatusChip
                      state={screenState(device, load.now)}
                      lastSeenAt={device.lastSeenAt}
                      locale={locale}
                    />
                  }
                  checked={on}
                  disabled={saving}
                  onCheckedChange={(next) =>
                    setChecked((before) => {
                      const after = new Set(before);
                      if (next) after.add(device.id);
                      else after.delete(device.id);
                      return after;
                    })
                  }
                />
              );
            })}
          </FieldGroup>
        )}
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}

/** Three rows in the shape of the loaded ones while the screens load. */
function ScreenRowsSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex flex-col gap-5"
    >
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-start gap-3">
          <Skeleton className="size-4" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="w-2/5" />
            <Skeleton className="w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}
