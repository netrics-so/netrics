"use client";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { DataImpact } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Modal } from "@netrics/ui/components/modal";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useT } from "@/lib/i18n/client";

/*
 * The publish confirmation with what depends on the item (11C "Impact
 * before publish"), one for every area: the Data area's editors and the
 * Build area's template updates and developer products.
 */

/**
 * Saves (when needed), then asks before publishing, with the impact list.
 * Every publish asks, a first one too ("Nothing uses this yet"), so
 * preparations and models behave alike (#632): the question lists the
 * dashboards and screens that read the item, or says nothing does yet;
 * Cancel publishes nothing. Answers whether it published.
 */
export async function publishAfterConfirmation<T>(steps: {
  save: () => Promise<T>;
  confirm: (saved: T) => Promise<boolean>;
  publish: (saved: T) => Promise<void>;
}): Promise<"published" | "cancelled"> {
  const saved = await steps.save();
  if (!(await steps.confirm(saved))) return "cancelled";
  await steps.publish(saved);
  return "published";
}

export interface ImpactCheck {
  impact: DataImpact;
  /** Widgets reading a measure whose draft differs from the live release. */
  changedWidgetIds?: readonly string[];
}

type ImpactState = DataImpact | "loading" | "failed";

/** What a press may have opened a layer from. */
const OPENERS = 'button, a[href], [role="button"], [role="menuitem"]';

/**
 * The publish confirmation's state: `ask(load)` opens the modal while
 * `load` runs and settles true on Publish, false on Cancel (or Escape).
 * With `requireImpact` (#783: publishing an update's drafts at the
 * versions the impact was read for) Publish waits until the impact has
 * loaded, and a failed load offers to try again, never to publish.
 *
 * Focus return, for every caller (packages/ui README, "Focus return"):
 * `ask` takes as the opener `returnFocusTo` when given, else the control
 * that has the focus, else the control last pressed (Safari and Firefox
 * on macOS do not focus a clicked button). The modal closes (it is not
 * unmounted), so the focus goes back to that opener on Cancel, Escape
 * and Publish; after Publish the page may move it on.
 */
export function usePublishImpact(
  name: string,
  options: {
    requireImpact?: boolean;
    /** The control that opens it, when the hook cannot tell. */
    returnFocusTo?: RefObject<HTMLElement | null>;
  } = {},
) {
  const [state, setState] = useState<{
    token: number;
    open: boolean;
    impact: ImpactState;
    changedWidgetIds: ReadonlySet<string>;
    resolve: (confirmed: boolean) => void;
    retry: () => void;
    opener: RefObject<HTMLElement | null>;
  } | null>(null);
  const tokens = useRef(0);
  // The control last pressed, for a click that focused nothing.
  const pressed = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const remember = (event: Event) => {
      const target = event.target;
      pressed.current =
        target instanceof Element ? target.closest<HTMLElement>(OPENERS) : null;
    };
    document.addEventListener("pointerdown", remember, true);
    return () => document.removeEventListener("pointerdown", remember, true);
  }, []);
  const openerNow = (): HTMLElement | null => {
    if (options.returnFocusTo?.current) return options.returnFocusTo.current;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body)
      return active;
    return pressed.current?.isConnected ? pressed.current : null;
  };
  const ask = (load: () => Promise<ImpactCheck>) =>
    new Promise<boolean>((resolve) => {
      const token = (tokens.current += 1);
      const settle = (next: {
        impact: DataImpact | "failed";
        changedWidgetIds?: readonly string[];
      }) =>
        setState((current) =>
          current?.token === token && current.open
            ? {
                ...current,
                impact: next.impact,
                changedWidgetIds: new Set(next.changedWidgetIds ?? []),
              }
            : current,
        );
      const run = () => {
        setState((current) =>
          current?.token === token
            ? { ...current, impact: "loading" }
            : current,
        );
        load().then(settle, () => settle({ impact: "failed" }));
      };
      // A question still open is answered "no": one at a time.
      if (state?.open) state.resolve(false);
      setState({
        token,
        open: true,
        impact: "loading",
        changedWidgetIds: new Set(),
        resolve,
        retry: run,
        opener: { current: openerNow() },
      });
      load().then(settle, () => settle({ impact: "failed" }));
    });
  // Closed, not unmounted: the Modal gives the focus back as it closes.
  const answer = (confirmed: boolean) => {
    if (!state?.open) return;
    state.resolve(confirmed);
    setState({ ...state, open: false });
  };
  const dialog = state ? (
    <PublishImpactModal
      key={state.token}
      open={state.open}
      returnFocusTo={state.opener}
      name={name}
      impact={state.impact}
      changedWidgetIds={state.changedWidgetIds}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
      {...(options.requireImpact
        ? { requireImpact: true, onRetry: state.retry }
        : {})}
    />
  ) : null;
  return { ask, dialog };
}

/**
 * The publish confirmation (11C "Impact before publish") as a Modal: what
 * depends on the item, across every project. Never blocks unless
 * `requireImpact`: Publish stays enabled while the list loads and when it
 * could not be read.
 */
export function PublishImpactModal({
  open = true,
  returnFocusTo,
  name,
  impact,
  changedWidgetIds = new Set(),
  onConfirm,
  onCancel,
  requireImpact = false,
  onRetry,
}: {
  /** Closed: it animates out and gives the focus back. */
  open?: boolean;
  /** The control that opened it (Modal's returnFocusTo). */
  returnFocusTo?: RefObject<HTMLElement | null>;
  name: string;
  impact: ImpactState;
  changedWidgetIds?: ReadonlySet<string>;
  onConfirm: () => void;
  onCancel: () => void;
  /** Publish only once the impact has loaded (#783); a failure retries. */
  requireImpact?: boolean;
  onRetry?: () => void;
}) {
  const t = useT("data.impact");
  const waiting = requireImpact && typeof impact === "string";
  return (
    <Modal
      open={open}
      {...(returnFocusTo ? { returnFocusTo } : {})}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("title", { name })}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {t("cancel")}
          </Button>
          {requireImpact && impact === "failed" && onRetry ? (
            <Button variant="secondary" icon="refresh" onClick={onRetry}>
              {t("retry")}
            </Button>
          ) : null}
          <Button
            variant="primary"
            onClick={onConfirm}
            disabled={waiting}
            {...(waiting
              ? {
                  disabledReason:
                    impact === "loading" ? t("loading") : t("failedRequired"),
                }
              : {})}
          >
            {t("confirm")}
          </Button>
        </>
      }
    >
      {impact === "loading" ? (
        <p role="status" className="m-0 text-ink-muted">
          {t("loading")}
        </p>
      ) : impact === "failed" ? (
        <Banner
          tone="warning"
          role="alert"
          title={requireImpact ? t("failedRequired") : t("failed")}
        />
      ) : (
        <ImpactList impact={impact} changedWidgetIds={changedWidgetIds} />
      )}
    </Modal>
  );
}

/** What depends on a publish, as the confirmation lists it. */
export function ImpactList({
  impact,
  changedWidgetIds,
}: {
  impact: DataImpact;
  changedWidgetIds: ReadonlySet<string>;
}) {
  const t = useT("data.impact");
  const { hidden } = impact;
  const total =
    impact.preparations.length +
    impact.models.length +
    impact.measures.length +
    impact.dashboards.length +
    impact.screens.length +
    hidden.preparations +
    hidden.models +
    hidden.dashboards +
    hidden.screens;
  if (total === 0) return <p className="m-0 text-ink-muted">{t("none")}</p>;
  const preparationTarget = impact.target.kind === "preparation";
  // A model release keeps the preparation version it was published with,
  // so its dashboards and screens change only when it is published again.
  const pinned =
    preparationTarget && impact.models.some((m) => m.pinnedVersion !== null);
  const muted = "text-[13px] leading-5 text-ink-muted";
  const section = (
    key: "preparations" | "models" | "measures" | "dashboards" | "screens",
    items: ReactNode[],
    unnamed = 0,
  ) =>
    items.length + unnamed > 0 ? (
      <section key={key} className="flex min-w-0 flex-col gap-1.5">
        <h3 className="m-0 text-[13px] leading-5 font-semibold text-ink">
          {t(key, { count: items.length + unnamed })}
        </h3>
        {pinned && (key === "dashboards" || key === "screens") ? (
          <p className={`m-0 ${muted}`}>{t("pinnedSection")}</p>
        ) : null}
        <ul className="m-0 flex list-disc flex-col gap-1 ps-5 break-words">
          {items}
          {unnamed > 0 ? (
            <li className={muted}>{t("hidden", { count: unnamed })}</li>
          ) : null}
        </ul>
      </section>
    ) : null;
  return (
    <div data-slot="impact-list" className="flex min-w-0 flex-col gap-4">
      <p className={`m-0 ${muted}`}>{t("scope")}</p>
      {section(
        "preparations",
        impact.preparations.map((p) => <li key={p.id}>{p.name}</li>),
        hidden.preparations,
      )}
      {section(
        "models",
        impact.models.map((m) => (
          <li key={m.id}>
            {m.name}
            {preparationTarget && m.pinnedVersion !== null ? (
              <span className={`block ${muted}`}>
                {t("pinned", { version: m.pinnedVersion })}
              </span>
            ) : null}
          </li>
        )),
        hidden.models,
      )}
      {section(
        "measures",
        impact.measures.map((m) => <li key={m.id}>{m.name}</li>),
      )}
      {section(
        "dashboards",
        impact.dashboards.map((d) => (
          <li key={d.id}>
            {d.name}
            {d.viaFilter ? (
              <span className={`block ${muted}`}>{t("viaFilter")}</span>
            ) : null}
            {d.widgets.length ? (
              <ul className="m-0 mt-1 flex list-[circle] flex-col gap-1 ps-5">
                {d.widgets.map((w) => (
                  <li key={w.id}>
                    <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
                      {w.title ?? t("untitledWidget")}
                      {changedWidgetIds.has(w.id) ? (
                        <StatusChip tone="warning">{t("changed")}</StatusChip>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        )),
        hidden.dashboards,
      )}
      {section(
        "screens",
        impact.screens.map((s) => <li key={s.id}>{s.name}</li>),
        hidden.screens,
      )}
    </div>
  );
}
