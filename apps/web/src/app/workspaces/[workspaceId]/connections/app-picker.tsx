"use client";

import { useId, useRef, useState } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { Toolbar } from "@netrics/ui/components/toolbar";

import type { DiscoveredResource } from "@netrics/contracts";
import { useFocusKeeper } from "@/lib/focus-handoff";
import { useT } from "@/lib/i18n/client";

const PAGE_SIZE = 50;

/** Marks the picker's fieldset, for the focus keepers of the forms around it. */
export const APP_PICKER_ATTRIBUTE = "data-app-picker";

/**
 * null follows all current and future apps; an empty list collects none.
 * `texts` names the resources: apps, or the projects of a website
 * connection (#782). `noneHelpId` is the id of the note shown for an empty
 * list, for a form that refers to it (#854). `describe` adds a note to a
 * listed resource's line (a project without Web Analytics, #871).
 */
export function AppPicker({
  resources,
  value,
  onChange,
  disabled = false,
  texts = "connections.apps",
  noneHelpId,
  describe,
  allDescription,
  unlistedDescription,
}: {
  resources: DiscoveredResource[];
  value: string[] | null;
  onChange: (value: string[] | null) => void;
  disabled?: boolean;
  texts?: "connections.apps" | "connections.projects";
  noneHelpId?: string;
  describe?: (resource: DiscoveredResource) => string | null;
  /** The caller's own line under "all" and under the unlisted choices. */
  allDescription?: string;
  unlistedDescription?: string;
}) {
  const t = useT(texts);
  const projectTexts = useT("connections.projects");
  const id = useId();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const selected = new Set(value ?? []);
  const listed = new Set(resources.map((resource) => resource.id));
  const missing = (value ?? []).filter((key) => !listed.has(key));
  const choices = [
    ...resources,
    ...missing.map((key) => ({ id: key, name: key, kind: "unlisted" })),
  ];
  const needle = search.trim().toLocaleLowerCase();
  const filtered = choices.filter((resource) =>
    `${resource.name} ${resource.id}`.toLocaleLowerCase().includes(needle),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(
    current * PAGE_SIZE,
    (current + 1) * PAGE_SIZE,
  );
  // Changes here remove what may have the keyboard focus: a selected
  // resource the account no longer lists leaves the list when it is
  // unticked or the selection is cleared, a search or another page replaces
  // the rows, "all" removes the list with its search field and buttons.
  // The picker keeps its focus (`useFocusKeeper`): when the focused element
  // goes, the focus moves to the checkbox that took a row's place (or the
  // last one), else to the search field, else to the chosen mode. While
  // the whole picker is disabled it has nowhere to go here; the form around
  // it has its own keeper.
  const root = useRef<HTMLFieldSetElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const boxes = () => [
    ...(list.current?.querySelectorAll<HTMLElement>('[role="checkbox"]') ?? []),
  ];
  useFocusKeeper<number>(
    root,
    (row = -1) => {
      if (root.current?.disabled) return null;
      const rows = boxes();
      return (
        (row >= 0 ? rows[Math.min(row, rows.length - 1)] : undefined) ??
        root.current?.querySelector<HTMLElement>('input[type="search"]') ??
        root.current?.querySelector<HTMLElement>(
          '[role="radio"][aria-checked="true"]',
        ) ??
        root.current?.querySelector<HTMLElement>('[role="radio"]')
      );
    },
    // The row of a focused checkbox, while it is still in the list.
    (element) => boxes().findIndex((box) => box === element),
  );
  function toggle(key: string) {
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    onChange([...selected]);
  }
  function show(next: number) {
    if (next >= 0 && next < pages) setPage(next);
  }
  return (
    // A fieldset, so that disabling it disables the native search field
    // and buttons inside at once; the controls of @netrics/ui are disabled
    // one by one, and inert takes them all out of the tab order (Base UI
    // keeps a disabled radio focusable) and tells the focus keepers that
    // a focused one went (lib/focus-handoff).
    <fieldset
      className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
      disabled={disabled}
      inert={disabled}
      ref={root}
      {...{ [APP_PICKER_ATTRIBUTE]: "" }}
    >
      <RadioGroup
        label={t("title")}
        options={[
          {
            value: "all",
            label: t("all"),
            description: allDescription ?? t("allHelp"),
          },
          { value: "choose", label: t("choose") },
        ]}
        value={value === null ? "all" : "choose"}
        onValueChange={(mode) =>
          onChange(
            mode === "all" ? null : resources.map((resource) => resource.id),
          )
        }
        disabled={disabled}
      />
      {value !== null ? (
        <>
          <Toolbar
            label={t("search")}
            search={{
              value: search,
              onValueChange: (next) => {
                setSearch(next);
                setPage(0);
              },
              label: t("search"),
              clearLabel: t("clearSearch"),
            }}
            count={t("selected", { count: value.length })}
            actions={
              <Actions>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={disabled}
                  onClick={() =>
                    onChange([
                      ...new Set([
                        ...value,
                        ...filtered.map((resource) => resource.id),
                      ]),
                    ])
                  }
                >
                  {t("selectResults", { count: filtered.length })}
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={disabled}
                  onClick={() => onChange([])}
                >
                  {t("clear")}
                </Button>
              </Actions>
            }
          />
          {visible.length > 0 ? (
            <ul
              ref={list}
              id={`${id}list`}
              aria-label={t("listLabel")}
              className="m-0 flex max-h-80 min-w-0 list-none flex-col overflow-y-auto overscroll-contain rounded-card bg-background px-3.5 py-1"
            >
              {visible.map((resource) => {
                const notes = [
                  resource.name !== resource.id ? resource.id : null,
                  missing.includes(resource.id) ? t("unlisted") : null,
                  describe?.(resource) ?? null,
                ].filter((part) => part !== null);
                return (
                  <li key={resource.id} className="min-w-0">
                    <Checkbox
                      checked={selected.has(resource.id)}
                      onCheckedChange={() => toggle(resource.id)}
                      disabled={disabled}
                      label={resource.name}
                      {...(notes.length > 0
                        ? { description: notes.join(" · ") }
                        : {})}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={resources.length === 0 ? "inbox" : "search"}
              title={resources.length === 0 ? t("empty") : t("noResults")}
            />
          )}
          {pages > 1 ? (
            <nav
              aria-label={t("pages")}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
            >
              <Actions>
                <Button
                  variant="secondary"
                  // Not disabled at the first page: a disabled button drops
                  // the keyboard focus that just pressed it.
                  disabled={disabled}
                  aria-disabled={current === 0}
                  onClick={() => show(current - 1)}
                >
                  {t("previous")}
                </Button>
                {/* Read out when the page changes. */}
                <span
                  role="status"
                  className="text-[13px] leading-5 text-ink-muted tabular-nums"
                >
                  {t("page", { page: current + 1, pages })}
                </span>
                <Button
                  variant="secondary"
                  disabled={disabled}
                  aria-disabled={current + 1 === pages}
                  onClick={() => show(current + 1)}
                >
                  {t("next")}
                </Button>
              </Actions>
            </nav>
          ) : null}
          {value.length === 0 ? (
            <Banner tone="warning" id={noneHelpId} title={t("noneHelp")} />
          ) : null}
        </>
      ) : null}
      {missing.length ? (
        <p className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted">
          {unlistedDescription ??
            // The projects' text names where access is restored.
            (texts === "connections.projects"
              ? projectTexts("unlistedHelp", {
                  where: projectTexts("theProvider"),
                })
              : t("unlistedHelp"))}
        </p>
      ) : null}
    </fieldset>
  );
}
