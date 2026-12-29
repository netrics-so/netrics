"use client";

import { Button } from "@netrics/ui/components/button";
import { CardGrid } from "@netrics/ui/components/card-grid";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { MediaCard } from "@netrics/ui/components/media-card";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useFocusAfterRemoval } from "@/components/page/use-focus-after-removal";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { ThemePreviewFrame } from "@/components/theme-preview-frame";
import { apiErrorMessage, createTheme, deleteTheme } from "@/lib/api";
import { themeHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { NAVIGATION_GIVE_UP_MS } from "@/lib/navigation-give-up";
import { useNotify } from "@/lib/notify/notify-provider";
import { copyName } from "@/lib/theme-name";

import {
  inUseBy,
  ThemeInUseModal,
  type ThemeUser,
} from "./[themeId]/theme-in-use-modal";
import { NewThemeFlyout } from "./new-theme-flyout";
import { contrastChip, type ThemeCard } from "./theme-rows";

export { NAVIGATION_GIVE_UP_MS };

/** The link of own theme `next`'s card, else the header's New theme. */
function focusTargetAfterDelete(next: string | null): HTMLElement | null {
  const card = next
    ? document.querySelector(`[data-theme-id="${CSS.escape(next)}"]`)
    : null;
  const link = card?.querySelector<HTMLElement>("a[href]");
  // The copy that can be reached now (a pinned bar's would be inert).
  const fallback = [
    ...document.querySelectorAll<HTMLElement>('[data-testid="new-theme"]'),
  ].find((button) => !button.closest("[inert]"));
  return link ?? fallback ?? null;
}

/**
 * The Themes page (spec "Themes", the card grid page): its header with
 * "New theme", then two sections of cards, the workspace's own themes and
 * the built-ins, each card's picture the theme's sample slide
 * (ThemePreview, a dashboard surface used as it is).
 *
 * - Own theme: its name is the card's one link (the editor), "Based on
 *   {built-in}", the contrast chip; Edit, Duplicate and Delete in its menu.
 * - Built-in: no link and no menu; "Customize" at its foot copies it under
 *   a free name and opens the copy.
 * - "New theme" opens NewThemeFlyout as URL state (`?new=1`,
 *   useFlyoutParam): Back closes it, a reload keeps it.
 *
 * A role that may not change themes (`readOnlyReason`) sees New theme,
 * Customize, Duplicate and Delete disabled with that reason, and `?new=1`
 * opens nothing (the reason is told once).
 */
export function ThemesGrid({
  workspaceId,
  custom,
  builtin,
  readOnlyReason,
}: {
  workspaceId: string;
  custom: readonly ThemeCard[];
  builtin: readonly ThemeCard[];
  /** Why the role cannot change themes; null when it can. */
  readOnlyReason: string | null;
}) {
  const t = useT("themes");
  const list = useT("themes.list");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const confirm = useConfirmation();
  const canEdit = readOnlyReason === null;
  const flyout = useFlyoutParam("new", {
    valid: (value) => canEdit && value === "1",
    ...(readOnlyReason ? { invalidNotice: readOnlyReason } : {}),
  });
  // One request at a time from the cards: a double click sends once.
  // After a successful Customize nothing releases it: the route change to
  // the editor unmounts this grid, so no other Customize makes a second
  // copy meanwhile. Two ways the page can stay with the navigation gone
  // are covered by `release`: the page restored from the back/forward
  // cache, and a navigation that never lands (a hard-load fallback that
  // failed or was stopped), given up after NAVIGATION_GIVE_UP_MS.
  const busy = useRef(false);
  const [customizing, setCustomizing] = useState<string | null>(null);
  // A delete the server refused because dashboards show the theme.
  // Kept while the dialog closes, so its text stays as it animates out.
  const [inUse, setInUse] = useState<{
    name: string;
    dashboards: ThemeUser[];
    open: boolean;
  } | null>(null);
  const giveUp = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useCallback(() => {
    if (giveUp.current) clearTimeout(giveUp.current);
    giveUp.current = null;
    busy.current = false;
    setCustomizing(null);
  }, []);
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
  // After a delete: once the card is gone and the question has given the
  // focus back, the next card's link, the one before, or New theme.
  const moveFocusAfter = useFocusAfterRemoval(
    custom,
    (theme) => theme.id,
    focusTargetAfterDelete,
  );

  const disabledProps = readOnlyReason
    ? { disabled: true, disabledReason: readOnlyReason }
    : {};
  const takenNames = custom.map((theme) => theme.name);

  async function copy(theme: ThemeCard, open: boolean) {
    if (busy.current || !canEdit) return;
    busy.current = true;
    if (open) setCustomizing(theme.id);
    const name = copyName(theme.name, takenNames, locale);
    try {
      const { theme: made } = await createTheme(workspaceId, {
        name,
        base: theme.base,
        ...(theme.kind === "custom" ? { tokens: theme.tokens } : {}),
      });
      if (open) {
        // Busy until the page leaves (no finally releases it), or until
        // the navigation is given up.
        router.push(themeHref(workspaceId, made.id));
        giveUp.current = setTimeout(release, NAVIGATION_GIVE_UP_MS);
        return;
      }
      notify({ kind: "success", title: list("duplicated", { name }) });
      refreshRoute();
      busy.current = false;
    } catch (cause) {
      release();
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    }
  }

  async function remove(theme: ThemeCard) {
    if (busy.current || !canEdit) return;
    busy.current = true;
    try {
      const sure = await confirm.ask({
        title: list("deleteTitle", { name: theme.name }),
        text: list("deleteText"),
        confirm: list("deleteConfirm"),
        cancel: common("cancel"),
        destructive: true,
      });
      if (!sure) return;
      // The focus was on the card's menu, which goes with the card: it
      // moves to the next card (or the one before), else to New theme.
      // Picked from the cards as they are before the request, as the
      // other lists do (a refresh meanwhile cannot move it).
      const at = custom.findIndex((card) => card.id === theme.id);
      const next = custom[at + 1] ?? custom[at - 1] ?? null;
      await deleteTheme(workspaceId, theme.id);
      moveFocusAfter(theme.id, next?.id ?? null);
      notify({
        kind: "success",
        title: list("deleted", { name: theme.name }),
      });
      refreshRoute();
    } catch (cause) {
      // In use (409 theme_in_use): told, with the dashboards named.
      const users = inUseBy(cause);
      if (users) setInUse({ name: theme.name, dashboards: users, open: true });
      else notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
    }
  }

  const newTheme = (
    <Button
      icon="plus"
      data-testid="new-theme"
      onClick={() => flyout.open("1")}
      {...disabledProps}
    >
      {list("newTheme")}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={list("description")}
        primaryAction={newTheme}
      />

      <Section title={list("custom")}>
        <CardGrid
          label={list("custom")}
          empty={
            <EmptyState
              icon="palette"
              title={list("emptyTitle")}
              description={list("emptyDescription")}
            />
          }
        >
          {custom.map((theme) => {
            const chip = contrastChip(theme.failingPairs, list);
            return (
              <MediaCard
                key={theme.id}
                data-testid="theme-card"
                data-theme-id={theme.id}
                media={<ThemePreviewFrame tokens={theme.tokens} />}
                title={theme.name}
                render={<Link href={themeHref(workspaceId, theme.id)} />}
                description={list("basedOn", { name: theme.baseName })}
                badges={<StatusChip tone={chip.tone}>{chip.text}</StatusChip>}
                menuLabel={list("menuLabel", { name: theme.name })}
                menu={
                  <>
                    <DropdownMenuItem
                      icon="pencil"
                      render={<Link href={themeHref(workspaceId, theme.id)} />}
                    >
                      {canEdit ? list("edit") : list("view")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon="copy"
                      onClick={() => void copy(theme, false)}
                      {...disabledProps}
                    >
                      {list("duplicate")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      icon="trash"
                      tone="danger"
                      onClick={() => void remove(theme)}
                      {...disabledProps}
                    >
                      {list("delete")}
                    </DropdownMenuItem>
                  </>
                }
              />
            );
          })}
        </CardGrid>
      </Section>

      <Section title={list("builtin")}>
        <CardGrid label={list("builtin")}>
          {builtin.map((theme) => (
            <MediaCard
              key={theme.id}
              data-testid="theme-card"
              media={<ThemePreviewFrame tokens={theme.tokens} />}
              title={theme.name}
              footer={
                <Button
                  variant="secondary"
                  size="small"
                  aria-label={list("customizeNamed", { name: theme.name })}
                  loading={customizing === theme.id}
                  disabled={customizing !== null && customizing !== theme.id}
                  onClick={() => void copy(theme, true)}
                  {...disabledProps}
                >
                  {list("customize")}
                </Button>
              }
            />
          ))}
        </CardGrid>
      </Section>

      <NewThemeFlyout
        workspaceId={workspaceId}
        open={flyout.value !== null}
        builtins={builtin}
        onOpenChange={(open) => (open ? flyout.open("1") : flyout.close())}
      />
      <ThemeInUseModal
        workspaceId={workspaceId}
        open={inUse?.open ?? false}
        themeName={inUse?.name ?? ""}
        dashboards={inUse?.dashboards ?? []}
        onOpenChange={(open) => {
          if (!open) setInUse((shown) => shown && { ...shown, open: false });
        }}
      />
      {confirm.dialog}
    </>
  );
}
