"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type RefObject,
} from "react";

import { Icon } from "@netrics/ui/components/icon";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import {
  PopoverGroup,
  PopoverItem,
  PopoverSeparator,
} from "@netrics/ui/components/popover-list";
import { Tooltip } from "@netrics/ui/components/tooltip";
import { Truncate } from "@netrics/ui/components/truncate";
import { cn } from "@netrics/ui/lib/cn";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { workspacePath } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import type { ProjectList } from "@/lib/project-scope";

import { useNewWorkspaceFlyout } from "./new-workspace-flyout";
import { useMenuContext } from "./side-nav";
import type { ProjectSwitch } from "./use-project-switch";

/*
 * The workspace switcher at the bottom of the left menu (spec "Workspace
 * switcher"): flat, a dark square with the workspace's initial, its name
 * and, under it, the active project; a soft background on hover only.
 * Minimized, the initial alone, and it still opens. A cut name, and the
 * minimized initial, show the full name in a tooltip.
 *
 * It opens a popover upward: the workspaces (the current one marked) and
 * New workspace, which opens the shell's New workspace flyout
 * (new-workspace-flyout.tsx; the phone drawer closes first); the current workspace's projects with All projects (the
 * active one marked), and Manage projects. Choosing a project stores it
 * (#573) and refreshes the page; a refused choice keeps the popover open
 * with the reason. When the projects could not be read (null), the
 * projects group says so and offers "Try again", which reads the
 * workspace layout again (#1458). A refusal that arrives after the popover closed is
 * announced in the search pill (useNotify), and the reason waits in the
 * popover for its next open. The phone drawer has its own instance; the popover
 * opens above the drawer, where the thumb is.
 */

type Named = { id: string; name: string };

export interface WorkspaceSwitcherProps {
  workspaces: readonly Named[];
  currentId: string;
  /**
   * The current workspace's projects that are not archived; null when
   * they could not be read.
   */
  projects: ProjectList<Named>;
  /** The active project and its switch: AppShell's one instance. */
  project: ProjectSwitch;
  minimized: boolean;
  /** New workspace was chosen: the phone drawer closes (the flyout opens). */
  onNewWorkspace?: () => void;
}

function initialOf(name: string): string {
  // Not toLocaleUpperCase: a Turkish browser would differ from the server.
  return Array.from(name.trim())[0]?.toUpperCase() ?? "";
}

/**
 * A workspace's mark: a dark square with its initial (mockup ".ws i").
 * The trigger's is 28 px; a popover row's is 24 px, within the row's line.
 */
function WorkspaceMark({
  name,
  size = "default",
  "data-testid": testId,
}: {
  name: string;
  size?: "default" | "small";
  "data-testid"?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      className={cn(
        "grid shrink-0 place-items-center rounded-small bg-ink text-xs font-[650] text-on-ink",
        size === "small" ? "size-6" : "size-7",
      )}
    >
      {initialOf(name)}
    </span>
  );
}

export function WorkspaceSwitcher({
  workspaces,
  currentId,
  projects,
  project,
  minimized,
  onNewWorkspace,
}: WorkspaceSwitcherProps) {
  const t = useT("shell");
  const common = useT("common");
  const newWorkspace = useNewWorkspaceFlyout();
  const refreshRoute = useRouteRefresh();
  const [retrying, startRetry] = useTransition();
  const failedId = useId();
  const projectsId = useId();
  const manageId = useId();
  // A retry asked for, and how many retries failed (re-keys the line so a
  // repeated failure is announced).
  const retried = useRef(false);
  const [failedRetries, setFailedRetries] = useState(0);
  useEffect(() => {
    if (retrying || !retried.current) return;
    retried.current = false;
    if (projects === null) {
      setFailedRetries((count) => count + 1);
      return;
    }
    // The retry row is gone: the focus goes to the first project row
    // ("All projects"), or with no project to list to Manage projects,
    // not to the popup or the page.
    const first =
      document
        .getElementById(projectsId)
        ?.querySelector<HTMLElement>("button") ??
      document.getElementById(manageId);
    first?.focus();
  }, [retrying, projects, projectsId, manageId]);
  const { placement } = useMenuContext();
  const [open, setOpen] = useState(false);
  const name = workspaces.find((w) => w.id === currentId)?.name ?? "";
  const context =
    projects === null || projects.length === 0
      ? t("workspaceKind")
      : (projects.find((p) => p.id === project.activeId)?.name ??
        t("allProjects"));

  // The tooltip only when it adds something: the name is cut, or hidden.
  const nameRef = useRef<HTMLElement>(null);
  const contextRef = useRef<HTMLElement>(null);
  const cut = useIsCut(nameRef, name);
  const contextCut = useIsCut(contextRef, context);

  const notify = useNotify();
  // Whether the popover is open now, for an answer that arrives later;
  // false once this instance is gone (the phone drawer closed).
  const openNow = useRef(open);
  useEffect(() => {
    openNow.current = open;
    return () => {
      openNow.current = false;
    };
  }, [open]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) return;
    project.dismiss();
    // Told once: opened again, the load error is quiet until a retry
    // fails again.
    setFailedRetries(0);
  };
  const close = () => onOpenChange(false);
  const choose = async (projectId: string | null) => {
    const target =
      projectId === null
        ? t("allProjects")
        : (projects?.find((p) => p.id === projectId)?.name ?? "");
    const outcome = await project.choose(projectId);
    if (outcome === "switched") close();
    else if (outcome !== "busy" && !openNow.current) {
      notify({
        kind: "error",
        title: t("projectNotSwitched", { project: target }),
      });
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {/* The one place a cut or hidden name or context line shows whole:
          both lines, no native title on either. */}
      <Tooltip
        content={
          <span
            data-testid="workspace-switcher-tooltip"
            className="flex flex-col"
          >
            <span>{name}</span>
            <span className="font-normal">{context}</span>
          </span>
        }
        side="right"
        disabled={!minimized && !cut && !contextCut}
      >
        <PopoverTrigger
          data-testid="workspace-switcher"
          className={cn(
            // As wide as the menu, so it narrows with it; its row keeps
            // the full menu's width inside and is clipped, never reflowed.
            "flex h-12 w-full min-w-0 shrink-0 cursor-pointer items-center overflow-hidden rounded-control text-left",
            "transition-colors duration-fast ease-standard hover:bg-fill data-popup-open:bg-fill",
            "outline-none focus-visible:focus-ring focus-visible:outline-offset-0",
          )}
        >
          {/* Its name, as text: the row below repeats it for the eye
              (aria-hidden), so names and visible text cannot drift apart
              (WCAG 2.5.3). */}
          <span className="sr-only">
            {t("switcher.label", { workspace: name, context })}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "flex min-w-0 items-center gap-2.5 pr-2.5 pl-2",
              placement === "rail" ? "w-52 shrink-0" : "flex-1",
            )}
          >
            <WorkspaceMark
              name={name}
              data-testid="workspace-switcher-initial"
            />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              {/* Cut or hidden, both lines show in the Tooltip above. */}
              <Truncate
                ref={nameRef}
                withTitle={false}
                data-testid="workspace-switcher-name"
                className={cn(
                  "font-semibold transition-opacity duration-fast ease-standard",
                  minimized && "opacity-0",
                )}
              >
                {name}
              </Truncate>
              <Truncate
                ref={contextRef}
                withTitle={false}
                data-testid="workspace-switcher-context"
                className={cn(
                  "text-xs text-ink-muted transition-opacity duration-fast ease-standard",
                  minimized && "opacity-0",
                )}
              >
                {context}
              </Truncate>
            </span>
            <Icon
              name="chevrons-up-down"
              size={14}
              className={cn(
                "text-ink-muted transition-opacity duration-fast ease-standard",
                minimized && "opacity-0",
              )}
            />
          </span>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        side="top"
        align="start"
        aria-label={t("switcher.popover")}
        data-testid="workspace-switcher-popover"
        className="w-[min(18rem,var(--available-width))] gap-0 p-1.5"
      >
        <PopoverGroup title={t("switcher.workspaces")}>
          {workspaces.map((workspace) => (
            <PopoverItem
              key={workspace.id}
              current={workspace.id === currentId}
              leading={<WorkspaceMark name={workspace.name} size="small" />}
              render={<Link href={workspacePath(workspace.id)} />}
              onClick={close}
            >
              {workspace.name}
            </PopoverItem>
          ))}
          <PopoverItem
            icon="plus"
            onClick={() => {
              close();
              onNewWorkspace?.();
              newWorkspace.open();
            }}
          >
            {t("switcher.newWorkspace")}
          </PopoverItem>
        </PopoverGroup>
        <PopoverSeparator />
        {projects === null ? (
          <PopoverGroup title={t("switcher.projects")}>
            <div className="px-2.5 py-1">
              {/* Quiet when the popover opens with it; an alert, mounted
                  anew, after each retry that failed again. */}
              <InlineMessage
                key={failedRetries}
                tone="bad"
                id={failedId}
                {...(failedRetries > 0 ? { live: "alert" as const } : {})}
              >
                {t("switcher.projectsFailed")}
              </InlineMessage>
            </div>
            <PopoverItem
              icon="refresh"
              pending={retrying}
              aria-describedby={failedId}
              onClick={() => {
                if (retrying) return;
                retried.current = true;
                startRetry(() => refreshRoute());
              }}
            >
              {common("retry")}
            </PopoverItem>
          </PopoverGroup>
        ) : projects.length > 0 ? (
          <PopoverGroup id={projectsId} title={t("switcher.projects")}>
            <PopoverItem
              current={project.activeId === null}
              pending={project.pending === ""}
              onClick={() => void choose(null)}
            >
              {t("allProjects")}
            </PopoverItem>
            {projects.map((entry) => (
              <PopoverItem
                key={entry.id}
                current={project.activeId === entry.id}
                pending={project.pending === entry.id}
                onClick={() => void choose(entry.id)}
              >
                {entry.name}
              </PopoverItem>
            ))}
          </PopoverGroup>
        ) : null}
        {/* Outside the project list: a refused switch can leave no
            project to list (the only one was archived meanwhile). */}
        {project.failed ? (
          <p
            role="alert"
            className="m-0 px-2.5 pt-1 pb-1.5 text-xs leading-4 break-words text-bad"
          >
            {t(
              project.failed === "archived"
                ? "projectArchived"
                : "projectSwitchFailed",
            )}
          </p>
        ) : null}
        <PopoverItem
          id={manageId}
          icon="folder"
          render={<Link href={workspacePath(currentId, "settings/projects")} />}
          onClick={close}
        >
          {t("manageProjects")}
        </PopoverItem>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Whether the text of `ref` is cut with an ellipsis, kept up to date as
 * its width changes (the drawer, a resized window); measured after
 * layout, so the tooltip is ready before the pointer arrives.
 */
function useIsCut(ref: RefObject<HTMLElement | null>, text: string): boolean {
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setCut(element.scrollWidth > element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, text]);
  return cut;
}
