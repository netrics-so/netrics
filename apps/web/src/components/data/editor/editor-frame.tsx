"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import {
  PageHeader,
  type PageActions,
} from "@netrics/ui/components/page-header";
import { SplitPane } from "@netrics/ui/components/split-pane";
import { clampRatio } from "@netrics/ui/lib/split-ratio";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";
import { SPLIT_COOKIE } from "@/lib/preference-cookies";
import { parseSplit, splitCookie, type SplitKey } from "@/lib/preferences";

export type EditorFrameProps = {
  /** The item's name: the page's one <h1>. */
  title: string;
  /** After the title: its state (a StatusChip). */
  status?: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  /**
   * The way back to the list (`?model=` dropped). With `onFollow`, a
   * plain click runs it instead of following the link (the Data page
   * closes its editor in place: Back, or the list in its entry); other
   * clicks open the link as usual. The leave guard skips this link then
   * (LEAVE_GUARD_SELF), so `onFollow` must itself ask about unsaved
   * changes before it leaves (with leaveQuestion, as the Data page's
   * close does).
   */
  back: { href: string; label: string; onFollow?: () => void };
  /** Save or Publish: rendered twice by PageHeader, so stateless. */
  primaryAction: ReactNode;
  /** PageActions beside it (the overflow menu on phones). */
  actions?: PageActions;
  /** PageActions that always live in the overflow menu. */
  menuActions?: PageActions;
  /** The overflow menu button's name. */
  moreLabel: string;
  /** One Banner: a save or publish error. */
  banner?: ReactNode;
  /** The form or the steps, at the left. */
  edit: ReactNode;
  /** The live preview, at the right. */
  preview: ReactNode;
  /** Which editor's split this is, in the cookie. */
  splitKey: SplitKey;
  /** The split the server read from the cookie (parseSplit). */
  initialSplit: number;
  /**
   * Below 1020 px, the pane shown (SplitPane `pane`), controlled: an
   * editor brings its form forward to show a problem there. Uncontrolled
   * without it.
   */
  pane?: "edit" | "preview";
  /** The user chose the other pane's tab. */
  onPaneChange?: (pane: "edit" | "preview") => void;
  labels: {
    /** The divider's name. */
    divider: string;
    /** The tab list's name below 1020 px. */
    panes: string;
    /** The edit pane's tab and name. */
    edit: string;
    /** The preview pane's tab and name. */
    preview: string;
  };
};

/** The cookie's value, as `document.cookie` holds it. */
function storedSplit(): string | undefined {
  const prefix = `${SPLIT_COOKIE}=`;
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

/**
 * The frame of a Data editor (preparation, model, reference table): a
 * full-width page that fills the height of its scroll container (Page
 * `fill`), with its header (name, status, Save or Publish, the way back)
 * and an optional Banner, then a SplitPane taking the height left, the
 * editor at the left and its live preview at the right (stacked behind
 * Edit and Preview tabs below 1020 px). Each pane scrolls on its own, so
 * the header stays in view; on a screen too short for the panes' least
 * height the page scrolls and the header's bar pins. The divider is
 * remembered per browser: each change writes this editor's share into
 * the split cookie, keeping the other editors'; the server reads it back
 * for the next first paint (`initialSplit`), so the split does not jump
 * after load where the panes are side by side.
 */
export function EditorFrame({
  title,
  status,
  description,
  back,
  primaryAction,
  actions,
  menuActions,
  moreLabel,
  banner,
  edit,
  preview,
  splitKey,
  initialSplit,
  labels,
  pane,
  onPaneChange,
}: EditorFrameProps) {
  const [ratio, setRatio] = useState(() => clampRatio(initialSplit));
  const remember = (next: number) => {
    const clamped = clampRatio(next);
    setRatio(clamped);
    document.cookie = splitCookie({
      ...parseSplit(storedSplit()),
      [splitKey]: clamped,
    });
  };
  const more =
    actions || menuActions ? { actions, menuActions, moreLabel } : {};
  return (
    <Page width="full" fill data-editor-frame="">
      <PageHeader
        breadcrumb={
          // A row of actions: the link is 44 px high on phones.
          <Actions>
            <Button asChild variant="ghost" size="small" icon="chevron-left">
              <Link
                href={back.href}
                // With onFollow the page closes its editor itself and asks
                // about unsaved changes there: the leave guard, which hears
                // the click first (document, capture phase), leaves this
                // link alone, so the question comes once.
                {...(back.onFollow ? { [LEAVE_GUARD_SELF]: "" } : {})}
                onClick={(event) => {
                  // A plain click only: the others open the link as usual.
                  if (
                    !back.onFollow ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  back.onFollow();
                }}
              >
                {back.label}
              </Link>
            </Button>
          </Actions>
        }
        title={title}
        status={status}
        description={description}
        primaryAction={primaryAction}
        {...(more as { actions: PageActions; moreLabel: string })}
      />
      {banner}
      {/* The page's last child takes the height left; at least 15 rem,
          so on a short screen the page scrolls and the header's bar pins
          over the panes. */}
      <div data-slot="editor-frame-body" className="min-h-60 min-w-0">
        <SplitPane
          label={labels.divider}
          ratio={ratio}
          onRatioChange={remember}
          start={edit}
          end={preview}
          {...(pane ? { pane: pane === "edit" ? "start" : "end" } : {})}
          {...(onPaneChange
            ? {
                onPaneChange: (side: "start" | "end") =>
                  onPaneChange(side === "start" ? "edit" : "preview"),
              }
            : {})}
          stackedLabels={{
            label: labels.panes,
            startLabel: labels.edit,
            endLabel: labels.preview,
          }}
        />
      </div>
    </Page>
  );
}
