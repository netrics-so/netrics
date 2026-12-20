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

import { DEVICE_REVOKED, type Device } from "@netrics/contracts";

import { useConfirmation } from "@/components/confirm-dialog";
import { GuardedFlyout } from "@/components/guarded-flyout";
import {
  ApiError,
  apiErrorMessage,
  fetchDashboards,
  fetchDevices,
  updateDevice,
} from "@/lib/api";
import { pairHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import {
  assignmentChanges,
  scopeLimits,
  screenState,
  type AssignmentChange,
} from "@/lib/screens";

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
 *   order, under a progress notice. After a whole save the flyout closes
 *   clean.
 * - A failure stops there: the screens done are changed (the page is
 *   told, `onSaved`), and the flyout reads the screens again, so what is
 *   left is worked out against how they are now, the person's ticks kept:
 *   a screen that gained a fixed scope meanwhile says its limit goes and
 *   the next Save sends `scope: null`; a screen revoked meanwhile leaves
 *   the list with a line that says so; a dashboard archived or deleted
 *   meanwhile ends in a notice with Close only. The Banner says "2 of 5
 *   screens changed", why, and what each screen still waiting will show.
 *   The same request failing the same way twice is said plainly, and Save
 *   waits for a changed choice instead of sending it a third time.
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
  | { status: "loading" }
  | { status: "error"; reason: string }
  /** The dashboard was archived or deleted meanwhile: nothing to choose. */
  | { status: "gone" }
  | Loaded;

/** A save that stopped part-way: how many changed, and why the rest did not. */
type Failure = {
  done: number;
  total: number;
  reason: string;
  /** The screen whose request failed. */
  name: string;
  /** The failed request and its answer, to tell a repeat. */
  key: string;
  /** The same request failed the same way as the time before. */
  repeated: boolean;
  /** The screens could not be read again: the list may be out of date. */
  unread: boolean;
  /** What was left to send then: a repeat holds Save until it changes. */
  outstanding: string;
};

/** The screens as they are now, or null when the dashboard is gone. */
type Read = {
  devices: Device[];
  names: ReadonlyMap<string, string>;
  exists: boolean;
};

async function readScreens(
  workspaceId: string,
  dashboardId: string,
  locale: string,
): Promise<Read> {
  const [{ devices }, { dashboards }] = await Promise.all([
    fetchDevices(workspaceId),
    fetchDashboards(workspaceId),
  ]);
  const collator = new Intl.Collator(locale, { numeric: true });
  return {
    devices: devices
      .filter((device) => device.revokedAt === null)
      .toSorted(
        (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
      ),
    names: new Map(dashboards.map((d) => [d.id, d.name])),
    // The list leaves archived dashboards out, and deleted ones are gone.
    exists: dashboards.some((d) => d.id === dashboardId),
  };
}

const keyOf = (changes: readonly AssignmentChange[]) => JSON.stringify(changes);

/**
 * What the person touched: the screens whose tick they changed, and to
 * what. A screen they did not touch takes its tick from the screens as
 * last read, so nobody else's change meanwhile is undone.
 */
type Touched = ReadonlyMap<string, boolean>;

/** The ticks shown: the person's choice, else what each screen shows. */
function ticksOf(
  devices: readonly Device[],
  touched: Touched,
  dashboardId: string,
): ReadonlySet<string> {
  return new Set(
    devices
      .filter(
        (device) =>
          touched.get(device.id) ?? device.dashboardId === dashboardId,
      )
      .map((device) => device.id),
  );
}

/**
 * The touches still worth keeping against `devices`: a screen gone (revoked)
 * or one that already is as the person chose (saved, or someone did the
 * same) is no longer a change of theirs.
 */
function prune(
  devices: readonly Device[],
  touched: Touched,
  dashboardId: string,
): Touched {
  return new Map(
    [...touched].filter(([id, on]) => {
      const device = devices.find((other) => other.id === id);
      return (
        device !== undefined && on !== (device.dashboardId === dashboardId)
      );
    }),
  );
}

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
  const [touched, setTouched] = useState<Touched>(new Map());
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Screens revoked while this flyout was open, by name: left out. */
  const [revoked, setRevoked] = useState<readonly string[]>([]);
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
      setTouched(new Map());
      setFailure(null);
      setRevoked([]);
      setCloseWhenClean(false);
      setAttempt((n) => n + 1);
    }
  }

  const dashboardId = dashboard.id;
  useEffect(() => {
    if (attempt === 0) return;
    let stale = false;
    readScreens(workspaceId, dashboardId, locale)
      .then((read) => {
        if (stale) return;
        if (!read.exists) {
          setLoad({ status: "gone" });
          return;
        }
        setLoad({
          status: "ready",
          devices: read.devices,
          names: read.names,
          now: Date.now(),
        });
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

  const checked =
    load.status === "ready"
      ? ticksOf(load.devices, touched, dashboardId)
      : new Set<string>();
  const changes =
    load.status === "ready"
      ? assignmentChanges(load.devices, dashboardId, checked)
      : [];
  const dirty = open && changes.length > 0;
  // The same failure twice: Save waits until the choice changes.
  const held =
    failure !== null &&
    failure.repeated &&
    failure.outstanding === keyOf(changes);

  // After a whole save the guard has seen the flyout clean, so closing
  // goes back without a question (GuardedFlyout's guard runs first). Not
  // once it is closed already (Leave at Back while the save ran): a second
  // close would step back once more.
  useEffect(() => {
    if (!closeWhenClean || dirty) return;
    setCloseWhenClean(false);
    if (open) onOpenChange(false);
  }, [closeWhenClean, dirty, open, onOpenChange]);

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
    if (busy.current || load.status !== "ready" || changes.length === 0 || held)
      return;
    busy.current = true;
    setSaving(true);
    let base: Loaded = load;
    let touches = touched;
    if (failure?.unread) {
      // The last read after a failure did not arrive: read first, so what
      // is sent is worked out against the screens as they are now.
      try {
        const read = await readScreens(workspaceId, dashboardId, locale);
        if (!read.exists) {
          setLoad({ status: "gone" });
          setFailure(null);
          busy.current = false;
          setSaving(false);
          return;
        }
        base = {
          status: "ready",
          devices: read.devices,
          names: read.names,
          now: Date.now(),
        };
        touches = prune(base.devices, touches, dashboardId);
      } catch {
        // Still not read: sent as chosen; the server checks each change.
      }
    }
    const todo = assignmentChanges(
      base.devices,
      dashboardId,
      ticksOf(base.devices, touches, dashboardId),
    );
    if (todo.length === 0) {
      setLoad(base);
      setTouched(touches);
      setFailure(null);
      busy.current = false;
      setSaving(false);
      return;
    }
    const notice = notify({
      kind: "progress",
      title: t("saving", { name: dashboard.name }),
    });
    let devices = base.devices;
    let done = 0;
    /** Found revoked meanwhile (409 device_revoked, #1271): left out. */
    const gone: string[] = [];
    let failed: { change: AssignmentChange; cause: unknown } | null = null;
    for (const change of todo) {
      const { deviceId, ...body } = change;
      try {
        const { device } = await updateDevice(workspaceId, deviceId, body);
        if (device.revokedAt !== null) {
          // Revoked meanwhile, answered 200 by an older server (this one
          // refuses the change, 409 device_revoked, #1271): it shows
          // nothing, so it is not one of the screens on this dashboard.
          gone.push(device.name);
          devices = devices.filter((other) => other.id !== device.id);
        } else {
          devices = devices.map((other) =>
            other.id === device.id ? device : other,
          );
          done += 1;
        }
      } catch (cause) {
        // Revoked meanwhile: the server refuses any change to it (#1271).
        // It shows nothing, so it is left out like the branch above, and
        // the other screens are still sent.
        if (cause instanceof ApiError && cause.code === DEVICE_REVOKED) {
          const name = devices.find((other) => other.id === deviceId)?.name;
          if (name !== undefined) gone.push(name);
          devices = devices.filter((other) => other.id !== deviceId);
          continue;
        }
        failed = { change, cause };
        break;
      }
    }
    if (gone.length > 0) setRevoked((before) => [...before, ...gone]);

    if (failed === null) {
      const left = prune(devices, touches, dashboardId);
      setLoad({ ...base, devices });
      setTouched(left);
      setFailure(null);
      const count = ticksOf(devices, left, dashboardId).size;
      notice.update({
        kind: "success",
        title: t("saved", { name: dashboard.name, count }),
      });
      onSaved();
      // A screen revoked meanwhile is said in the flyout, which stays.
      if (gone.length === 0) setCloseWhenClean(true);
      busy.current = false;
      setSaving(false);
      return;
    }

    // The Banner in the flyout says it (role=alert): one announcement.
    notice.dismiss();
    if (done > 0 || gone.length > 0) onSaved();
    const { change, cause } = failed;
    const code = cause instanceof ApiError ? cause.code : "network";
    const key = `${keyOf([change])}:${code}`;
    const name =
      base.devices.find((device) => device.id === change.deviceId)?.name ?? "";
    // What is left is worked out against the screens as they are now: a
    // scope gained or a screen revoked meanwhile, a dashboard archived,
    // and a screen nobody here touched as someone else left it.
    let next: Loaded = { ...base, devices };
    let unread = false;
    try {
      const read = await readScreens(workspaceId, dashboardId, locale);
      if (!read.exists) {
        setLoad({ status: "gone" });
        setFailure(null);
        busy.current = false;
        setSaving(false);
        return;
      }
      const fresh = new Set(read.devices.map((device) => device.id));
      const left = todo.filter(
        (outstanding) =>
          !fresh.has(outstanding.deviceId) &&
          devices.some((device) => device.id === outstanding.deviceId),
      );
      if (left.length > 0)
        setRevoked((before) => [
          ...before,
          ...left.map(
            (outstanding) =>
              devices.find((device) => device.id === outstanding.deviceId)!
                .name,
          ),
        ]);
      next = {
        status: "ready",
        devices: read.devices,
        names: read.names,
        now: Date.now(),
      };
    } catch {
      // Not read: worked out against what was read before, and said.
      unread = true;
    }
    const kept = prune(next.devices, touches, dashboardId);
    setLoad(next);
    setTouched(kept);
    setFailure({
      done,
      total: todo.length,
      reason: apiErrorMessage(cause, locale),
      name,
      key,
      repeated: failure?.key === key,
      unread,
      outstanding: keyOf(
        assignmentChanges(
          next.devices,
          dashboardId,
          ticksOf(next.devices, kept, dashboardId),
        ),
      ),
    });
    busy.current = false;
    setSaving(false);
  }

  const ticked =
    load.status === "ready"
      ? load.devices.filter((device) => checked.has(device.id)).length
      : 0;
  const booleans = {
    true: devicesT("yes"),
    false: devicesT("no"),
    missing: "—",
  };
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const nameOf = (id: string) =>
    load.status === "ready"
      ? (load.devices.find((device) => device.id === id)?.name ?? "")
      : "";
  const waiting = list.format(
    changes.map((change) =>
      change.dashboardId === null
        ? t("willShowNone", { screen: nameOf(change.deviceId) })
        : t("willShow", {
            screen: nameOf(change.deviceId),
            dashboard: dashboard.name,
          }),
    ),
  );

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
          load.status === "gone" ? (
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {common("close")}
            </Button>
          ) : (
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
                disabled={changes.length === 0 || held}
                onClick={() => void save()}
                data-testid="show-on-screens-save"
              >
                {changes.length > 0
                  ? t("saveCount", { count: ticked })
                  : t("save")}
              </Button>
            </>
          )
        }
      >
        {failure && load.status === "ready" ? (
          <Banner
            tone="error"
            role="alert"
            title={
              failure.repeated
                ? t("repeated", { name: failure.name })
                : t("partial", { done: failure.done, total: failure.total })
            }
            data-testid="show-on-screens-failure"
          >
            <p className="m-0">{failure.reason}</p>
            <p className="m-0">
              {failure.repeated
                ? t("repeatedText")
                : changes.length > 0
                  ? t("outstanding", { list: waiting })
                  : t("nothingLeft")}
            </p>
            {failure.unread ? <p className="m-0">{t("unread")}</p> : null}
          </Banner>
        ) : null}
        {revoked.length > 0 && load.status === "ready" ? (
          <Banner
            tone="info"
            title={t("revoked", { names: list.format(revoked) })}
          />
        ) : null}
        {load.status === "loading" ? (
          <ScreenRowsSkeleton label={t("loading")} />
        ) : load.status === "gone" ? (
          <Banner
            tone="warning"
            role="alert"
            title={t("gone.title", { name: dashboard.name })}
          >
            {t("gone.text")}
          </Banner>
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
                ? scopeLimits(device.scope, booleans)
                : null;
              const other =
                device.dashboardId === null
                  ? null
                  : (load.names.get(device.dashboardId) ?? null);
              const shows =
                device.dashboardId === dashboardId
                  ? on
                    ? null
                    : t("row.leaves")
                  : device.dashboardId === null
                    ? t("row.showsNone")
                    : other !== null
                      ? t("row.showsOther", { name: other })
                      : t("row.showsAnother");
              // Two whole sentences: what it shows, then that its fixed
              // scope goes with the move.
              const description = [
                shows,
                limit ? t("limitRemoved", { limit }) : null,
              ]
                .filter(Boolean)
                .join(". ");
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
                    setTouched((before) => {
                      const after = new Map(before);
                      // Back to what it shows: not touched any more.
                      if (next === (device.dashboardId === dashboardId))
                        after.delete(device.id);
                      else after.set(device.id, next);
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
