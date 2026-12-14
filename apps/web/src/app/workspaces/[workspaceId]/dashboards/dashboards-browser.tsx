"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import type { DashboardListResponse } from "@netrics/contracts";
import { BUILTIN_THEMES, DEFAULT_THEME_KEY } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";
import {
  installUpdatePath,
  installWithUpdate,
  studioUpdateNote,
  updateOfDashboard,
  type StoreInstall,
} from "@/lib/store-updates";

import { CreateDashboardForm, type Choice } from "../create-dashboard-form";
import { DashboardThumbnail } from "./dashboard-thumbnail";

export type DashboardCardData = DashboardListResponse["dashboards"][number] & {
  /** "updated 5 minutes ago", worded on the server in the reader's language. */
  updatedLabel: string;
  /** The theme's name in the reader's language. */
  themeLabel: string;
};

/** The order of the template cards; Blank is last and dashed (design 3a). */
const TEMPLATES: readonly Choice[] = ["overview", "brand", "blank"];

/** The hash the home page's "New dashboard" links to. */
export const NEW_DASHBOARD_HASH = "#new-dashboard";

/**
 * The dashboards page (ADR 0018, design 3a; #304): "New dashboard" in the
 * header, a templates row, and cards with a thumbnail of the first slide,
 * where the dashboard is shown and its theme. Templates and "New
 * dashboard" open the create panel with that choice made. The list is the
 * active project's (#573), chosen in the app shell.
 */
export function DashboardsBrowser({
  workspaceId,
  dashboards,
  projectId = null,
  projectName = null,
  canCreate,
  canEdit,
  title,
  meta,
  storeInstalls = [],
  archived = [],
  readOnlyNote = null,
  hiddenInArchived = 0,
}: {
  workspaceId: string;
  dashboards: DashboardCardData[];
  /**
   * Store-template installs (11E): their dashboards say "Update available"
   * and link to the update.
   */
  storeInstalls?: readonly StoreInstall[];
  /**
   * Archived originals (11E), kept while an updated copy is on their
   * screens: listed apart from the grid, read-only, with the way back.
   */
  archived?: readonly DashboardCardData[];
  /** The active project, where new blank dashboards start (#573). */
  projectId?: string | null;
  /** Its name, for the empty state; null under "All projects". */
  projectName?: string | null;
  /** Dashboards hidden because their project is archived (#640). */
  hiddenInArchived?: number;
  canCreate: boolean;
  canEdit: boolean;
  title: string;
  meta: string;
  /** Why the create and edit actions are missing, for viewers (#636). */
  readOnlyNote?: ReactNode;
}) {
  const t = useT("dashboardsPage");
  const stores = useT("storeTemplate"),
    developer = useT("developerTemplate");
  const updates = useT("storeUpdate");
  const [creating, setCreating] = useState<{
    choice: Choice;
    key: number;
  } | null>(null);
  const panel = useRef<HTMLElement>(null);

  // "New dashboard" elsewhere (home quick actions) links here by hash.
  useEffect(() => {
    if (!canCreate) return;
    const openFromHash = () => {
      if (window.location.hash === NEW_DASHBOARD_HASH) {
        setCreating((open) => open ?? { choice: "blank", key: Date.now() });
      }
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [canCreate]);

  useEffect(() => {
    if (creating) {
      panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      panel.current?.focus({ preventScroll: true });
    }
  }, [creating]);

  const start = (choice: Choice) => setCreating({ choice, key: Date.now() });

  return (
    <>
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="page-meta">{meta}</p>
        </div>
        <div className="page-actions">
          {canCreate ? (
            <button
              type="button"
              className="primary dashboards-new"
              aria-expanded={creating !== null}
              aria-controls="new-dashboard"
              onClick={() => start("blank")}
            >
              <span aria-hidden="true">+</span> {t("newDashboard")}
            </button>
          ) : null}
        </div>
      </header>
      {readOnlyNote}

      {canCreate ? (
        <section
          className="dashboards-templates"
          aria-labelledby="dashboards-templates-title"
        >
          <h2 id="dashboards-templates-title" className="section-label">
            {t("templates")}
          </h2>
          <ul className="dashboards-template-list">
            <li>
              <Link
                className="dashboards-template dashboards-template--overview"
                href={`/workspaces/${workspaceId}/dashboards/stores`}
              >
                <TemplateGlyph choice="overview" />
                <span className="dashboards-template-text">
                  <strong>{stores("title")}</strong>
                  <span>{stores("templateCard")}</span>
                </span>
              </Link>
            </li>
            <li>
              <Link
                className="dashboards-template dashboards-template--overview"
                href={`/workspaces/${workspaceId}/dashboards/developer`}
              >
                <TemplateGlyph choice="overview" />
                <span className="dashboards-template-text">
                  <strong>{developer("title")}</strong>
                  <span>{developer("templateCard")}</span>
                </span>
              </Link>
            </li>
            {TEMPLATES.map((choice) => (
              <li key={choice}>
                <button
                  type="button"
                  className={`dashboards-template dashboards-template--${choice}`}
                  aria-label={t("startWith", {
                    name: t(`template.${choice}.title`),
                  })}
                  aria-pressed={creating?.choice === choice}
                  onClick={() => start(choice)}
                >
                  <TemplateGlyph choice={choice} />
                  <span className="dashboards-template-text">
                    <strong>{t(`template.${choice}.title`)}</strong>
                    <span>{t(`template.${choice}.text`)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canCreate && creating ? (
        <section
          id="new-dashboard"
          ref={panel}
          className="card dashboards-create"
          tabIndex={-1}
          aria-label={t("create")}
        >
          <button
            type="button"
            className="link-button dashboards-create-close"
            onClick={() => {
              setCreating(null);
              if (window.location.hash === NEW_DASHBOARD_HASH) {
                // eslint-disable-next-line netrics/no-raw-history-write -- a page without a Back guard; plan Task 13 deletes this file
                history.replaceState(
                  null,
                  "",
                  window.location.pathname + window.location.search,
                );
              }
            }}
          >
            {t("closeCreate")}
          </button>
          <CreateDashboardForm
            key={creating.key}
            workspaceId={workspaceId}
            initialChoice={creating.choice}
            projectId={projectId}
          />
        </section>
      ) : null}

      {dashboards.length === 0 && projectName !== null ? (
        <p className="dashboards-empty">{t("emptyFilter")}</p>
      ) : dashboards.length === 0 ? (
        <div className="dashboards-empty">
          <h2>{t("empty.title")}</h2>
          {hiddenInArchived > 0 ? (
            <p>
              {t("empty.hiddenInArchived", { count: hiddenInArchived })}{" "}
              <Link href={`/workspaces/${workspaceId}/settings/projects`}>
                {t("projects.summary")}
              </Link>
            </p>
          ) : null}
          <p>{canCreate ? t("empty.text") : t("empty.readOnly")}</p>
        </div>
      ) : (
        <ul className="dashboards-grid" aria-label={t("list")}>
          {dashboards.map((dashboard) => (
            <DashboardCard
              key={dashboard.id}
              workspaceId={workspaceId}
              dashboard={dashboard}
              canEdit={canEdit}
              updateInstall={installWithUpdate(storeInstalls, dashboard.id)}
              updateCopy={
                studioUpdateNote(storeInstalls, dashboard)?.kind === "copy"
              }
            />
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <details className="dashboards-archived">
          <summary>
            <span>{updates("archived")}</span>
            <span className="dashboards-projects-count">{archived.length}</span>
          </summary>
          <p className="muted">{updates("archivedHint")}</p>
          <ul className="dashboards-archived-list">
            {archived.map((dashboard) => {
              const update = updateOfDashboard(storeInstalls, dashboard.id);
              return (
                <li key={dashboard.id}>
                  <span className="dashboards-archived-name">
                    {dashboard.name}
                  </span>
                  <span className="muted">{dashboard.updatedLabel}</span>
                  {update ? (
                    <Link href={installUpdatePath(workspaceId, update.install)}>
                      {updates("switchBackLink")}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </>
  );
}

export function DashboardCard({
  workspaceId,
  dashboard,
  canEdit,
  updateInstall,
  updateCopy = false,
}: {
  workspaceId: string;
  dashboard: DashboardCardData;
  canEdit: boolean;
  /** The store-template install with an update for it (11E). */
  updateInstall?: StoreInstall | undefined;
  /**
   * An update's copy not on the screens yet: named like its original
   * (#783), so the card says what it is.
   */
  updateCopy?: boolean;
}) {
  const t = useT("dashboardsPage");
  const updates = useT("storeUpdate");
  const href = `/workspaces/${workspaceId}/dashboards/${dashboard.id}`;
  return (
    <li className="dash-card">
      <DashboardThumbnail
        dashboard={dashboard}
        pill={t("slides", { count: dashboard.slideCount })}
      />
      <div className="dash-card-title">
        <span
          className="dash-card-accent"
          style={{ background: dashboard.accent }}
          aria-hidden="true"
        />
        <Link className="dash-card-name" href={href}>
          {dashboard.name}
        </Link>
        <span className="dash-card-updated">{dashboard.updatedLabel}</span>
      </div>
      <div className="dash-card-footer">
        <span className="dash-card-chips">
          {dashboard.screenCount > 0 ? (
            <span className="dash-chip dash-chip--shown">
              {t("onScreens", { count: dashboard.screenCount })}
            </span>
          ) : (
            <span className="dash-chip dash-chip--hidden">{t("notShown")}</span>
          )}
          <span
            className="dash-chip dash-chip--theme"
            title={t("theme", { name: dashboard.themeLabel })}
          >
            {dashboard.themeLabel}
          </span>
          {updateCopy ? (
            <span className="dash-chip dash-chip--update">
              {updates("copyChip")}
            </span>
          ) : null}
          {updateInstall ? (
            <Link
              className="dash-chip dash-chip--update"
              href={installUpdatePath(workspaceId, updateInstall)}
              aria-label={updates("badgeNamed", { name: dashboard.name })}
            >
              {updates("badge")}
            </Link>
          ) : null}
        </span>
        {canEdit ? (
          <Link
            className="dash-card-studio"
            href={`${href}/studio`}
            aria-label={t("openInStudioNamed", { name: dashboard.name })}
          >
            {t("openInStudio")}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

/** Template glyphs are tiny TV slides: netrics Dark, the default theme. */
const GLYPH_STYLE = {
  "--thumb-bg": BUILTIN_THEMES[DEFAULT_THEME_KEY].tokens.background,
  "--thumb-surface": BUILTIN_THEMES[DEFAULT_THEME_KEY].tokens.border,
} as CSSProperties;

/** A small schematic per template, like the design's 44 px glyphs. */
function TemplateGlyph({ choice }: { choice: Choice }) {
  return (
    <span
      className={`template-glyph template-glyph--${choice}`}
      style={choice === "blank" ? undefined : GLYPH_STYLE}
      aria-hidden="true"
    >
      {choice === "overview" ? (
        <>
          <span />
          <span />
          <span className="template-glyph-tall" />
          <span className="template-glyph-wide" />
        </>
      ) : choice === "brand" ? (
        <span className="template-glyph-mark" />
      ) : null}
    </span>
  );
}
