"use client";

import {
  cloneElement,
  createContext,
  Fragment,
  isValidElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "#lib/cn";
import { focusables } from "#lib/focusable";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import type { IconName } from "./icon";
import { IconButton } from "./icon-button";

/*
 * The head of a page (spec "Page frame", mockup ".crumbs", ".head", "h1",
 * ".meta", ".actions"): breadcrumb, the page's one <h1> (with an icon
 * before it and a status after it on a detail page), a meta line, and
 * the actions at the right, the primary one last. menuActions live in an
 * overflow menu at every size. On phones the other actions fold into
 * that menu too, before the menu actions; the primary one stays.
 *
 * When the title scrolls out of the scroll container, a compact bar with
 * the title and the primary action pins to the container's top (spec
 * "Layers": long pages). It is there from the first paint, hidden, and
 * takes no room, so nothing shifts when it shows; it fades and slides in
 * with the motion tokens (not at all with reduced motion). It pins once
 * the title and the header's primary action have both scrolled out of
 * the top: when the actions wrap under the title, the action leaves
 * later, and until then it stays the one to use. An IntersectionObserver
 * on both, rooted in the nearest scroll container, decides; nothing
 * listens to scrolling. That container is
 * found once, at mount: a PageHeader moved into another scroll container
 * keeps observing the first.
 *
 * Accessibility: the bar's title is a copy, hidden from assistive
 * technology (the <h1> stays the page's only heading of that level). The
 * primary action exists twice, but only one copy is reachable at a time:
 * the bar is inert until it pins, and the header's copy is inert while it
 * is pinned. If the focus is on one copy when they swap, it moves to the
 * same control in the other, so it is never lost.
 *
 * PageHeader goes directly inside Page (page.tsx): its bar's anchor is a
 * sibling of the header there, sticky for the height of the whole page,
 * and reaches the container's edges through the Page padding variables.
 * Give the primary action no id: it is rendered twice.
 */

type Placement = "row" | "menu";
const PlacementContext = createContext<Placement>("row");

export type PageActionProps = {
  /** The action's name. */
  children: ReactNode;
  icon?: IconName;
  /** danger: a destructive action (Delete), in the danger colour. */
  tone?: "default" | "danger";
  onClick?: () => void;
  disabled?: boolean;
  /**
   * Why it is disabled, with disabled: it stays focusable and the reason
   * shows as a tooltip and describes it, in the row and in the menu.
   */
  disabledReason?: string;
  /**
   * A link action: the link element, such as `<Link href="/sync" />`
   * (its children are the action's). A link-styled button in the row, a
   * link item in the overflow menu.
   */
  render?: ReactElement;
} & NativeAttributes;

/**
 * A secondary action of a page, for PageHeader's `actions` and
 * `menuActions`: a secondary button in the header, an item of the
 * overflow menu.
 */
export function PageAction({
  children,
  icon,
  tone = "default",
  onClick,
  disabled,
  disabledReason,
  render,
  ...native
}: PageActionProps) {
  const placement = useContext(PlacementContext);
  if (placement === "menu")
    return (
      <DropdownMenuItem
        {...native}
        icon={icon}
        tone={tone}
        onClick={onClick}
        disabled={disabled}
        disabledReason={disabledReason}
        render={render}
      >
        {children}
      </DropdownMenuItem>
    );
  const shared = {
    ...native,
    variant: tone === "danger" ? ("danger" as const) : ("secondary" as const),
    icon,
    onClick,
    disabled,
    disabledReason,
  };
  return render ? (
    <Button {...shared} asChild>
      {cloneElement(render, undefined, children)}
    </Button>
  ) : (
    <Button {...shared}>{children}</Button>
  );
}

/**
 * What PageHeader's `actions` and `menuActions` take: PageAction
 * elements, in fragments or arrays as a list renders them, and nothing
 * for a condition that does not hold. In development anything else (a
 * SegmentedControl, a component that renders PageActions, text) throws,
 * naming it: it would land in the overflow menu as it is. A list of
 * actions built elsewhere is a function returning PageActions, called in
 * place, not a component.
 */
export type PageActions =
  | ReactElement<PageActionProps>
  | Iterable<PageActions>
  | false
  | null
  | undefined;

function elementName(node: unknown): string {
  if (!isValidElement(node)) return JSON.stringify(String(node));
  const type = node.type as
    string | { displayName?: string; name?: string } | undefined;
  if (typeof type === "string") return `<${type}>`;
  return `<${type?.displayName || type?.name || "anonymous component"}>`;
}

/** Throws (in development) on anything in `node` that is no PageAction. */
function checkPageActions(prop: string, node: unknown): void {
  if (node === null || node === undefined || node === false) return;
  if (isValidElement<{ children?: unknown }>(node)) {
    if (node.type === PageAction) return;
    if (node.type === Fragment) {
      checkPageActions(prop, node.props.children);
      return;
    }
  } else if (typeof node === "object" && Symbol.iterator in node) {
    for (const child of node as Iterable<unknown>)
      checkPageActions(prop, child);
    return;
  }
  throw new Error(
    `PageHeader ${prop}: ${elementName(node)} is not a PageAction. Pass PageAction elements only (in fragments or arrays); a list built elsewhere is a function returning them, not a component.`,
  );
}

/** An overflow menu of PageActions, behind a "more" icon button. */
function MoreMenu({
  label,
  shownFrom,
  children,
}: {
  label: string;
  /** wide: from the phone breakpoint up; phone: below it. */
  shownFrom: "wide" | "phone";
  children: ReactNode;
}) {
  return (
    <div
      data-more={shownFrom}
      className={shownFrom === "wide" ? "max-phone:hidden" : "phone:hidden"}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton
              icon="more"
              label={label}
              data-testid={shownFrom === "phone" ? "page-more" : undefined}
            />
          }
        />
        <DropdownMenuContent>
          <PlacementContext.Provider value="menu">
            {children}
          </PlacementContext.Provider>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export type BreadcrumbProps = {
  /** The navigation's name ("Breadcrumb"). */
  label: string;
  /** From the top down: text, or links (the app's own Link). */
  items: ReactNode[];
} & NativeAttributes;

/** Where the page sits, for PageHeader's `breadcrumb`. */
export function Breadcrumb({ label, items, ...native }: BreadcrumbProps) {
  return (
    <nav {...native} aria-label={label} data-slot="breadcrumb">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-1.5 p-0 text-[13px] text-ink-muted">
        {items.map((item, index) => (
          <li key={index} className="flex min-w-0 items-center gap-1.5">
            {index > 0 ? (
              <span aria-hidden="true" className="text-ink-faint">
                /
              </span>
            ) : null}
            <span className="min-w-0 break-words [&_a]:rounded-small [&_a]:text-ink-muted [&_a]:no-underline [&_a]:outline-none [&_a]:transition-colors [&_a]:duration-fast [&_a:focus-visible]:focus-ring [&_a:hover]:text-ink">
              {item}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export type PageHeaderProps = NativeAttributes & {
  /** Above the title: a Breadcrumb. */
  breadcrumb?: ReactNode;
  /** Before the title: what the page is about (a provider's mark). */
  icon?: ReactNode;
  /** The page's name: its one <h1>, and the pinned bar's title. */
  title: string;
  /** After the title: its state, a StatusChip. */
  status?: ReactNode;
  /** One line under the title (counts, state, role). */
  description?: ReactNode;
  /**
   * The page's main action, last at the right, and in the pinned bar. It
   * is rendered twice (header and bar): pass a stateless trigger (a
   * Button with onClick, a link) and keep any dialog or flyout state it
   * opens in the page, not inside this node; give it no id.
   */
  primaryAction?: ReactNode;
} & (
    | { actions?: undefined; menuActions?: undefined; moreLabel?: undefined }
    | {
        /**
         * The other actions, as buttons; on phones items of the overflow
         * menu. PageActions only (development throws on anything else).
         */
        actions: PageActions;
        /**
         * Actions that live in the overflow menu at every size (rarely
         * used, or many): PageActions only.
         */
        menuActions?: PageActions;
        /** The name of the overflow menu button ("More actions"). */
        moreLabel: string;
      }
    | {
        actions?: PageActions;
        menuActions: PageActions;
        moreLabel: string;
      }
  );

/** The nearest ancestor that scrolls, or null for the viewport. */
function scrollContainer(element: Element): Element | null {
  for (
    let node = element.parentElement;
    node && node !== document.body && node !== document.documentElement;
    node = node.parentElement
  ) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

export function PageHeader({
  breadcrumb,
  icon,
  title,
  status,
  description,
  actions,
  menuActions,
  moreLabel,
  primaryAction,
  ...native
}: PageHeaderProps) {
  if (process.env.NODE_ENV !== "production") {
    checkPageActions("actions", actions);
    checkPageActions("menuActions", menuActions);
  }
  const [pinned, setPinned] = useState(false);
  const pinnedRef = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const headerPrimary = useRef<HTMLDivElement>(null);
  const barPrimary = useRef<HTMLDivElement>(null);
  /** Index of the focused control in the copy that is about to go inert. */
  const handOff = useRef<number | null>(null);

  useEffect(() => {
    const heading = titleRef.current;
    if (!heading || typeof IntersectionObserver === "undefined") return;
    // What has scrolled out above the container's top edge (not below its
    // end): the title and, when there is one, the header's primary action.
    const watched: Element[] = headerPrimary.current
      ? [heading, headerPrimary.current]
      : [heading];
    const gone = new Map<Element, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const top = entry.rootBounds?.top ?? 0;
          gone.set(
            entry.target,
            !entry.isIntersecting && entry.boundingClientRect.top < top,
          );
        }
        const next = watched.every((element) => gone.get(element) === true);
        if (next === pinnedRef.current) return;
        const leaving = next ? headerPrimary.current : barPrimary.current;
        const index = focusables(leaving).indexOf(
          document.activeElement as HTMLElement,
        );
        handOff.current = index >= 0 ? index : null;
        pinnedRef.current = next;
        setPinned(next);
      },
      { root: scrollContainer(heading) },
    );
    for (const element of watched) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const index = handOff.current;
    if (index === null) return;
    handOff.current = null;
    const target = focusables(
      pinned ? barPrimary.current : headerPrimary.current,
    )[index];
    target?.focus({ preventScroll: true });
  }, [pinned]);

  return (
    <>
      {/* Browsers stick inside the container's padding; the negative top
          (its padding, 0 outside a Page container) puts the bar flush at
          the container's edge, under its rounded corner. */}
      <div
        data-slot="page-bar-anchor"
        className="sticky top-[calc(var(--page-pad-y,0px)*-1)] z-10 -mx-(--page-pad-x) h-0"
      >
        <div
          data-slot="page-bar"
          data-testid="page-bar"
          data-pinned={pinned || undefined}
          inert={!pinned}
          className={cn(
            "border-b border-line-soft bg-surface/85 backdrop-blur-md backdrop-saturate-150",
            "duration-base ease-standard",
            // Visible at once when it pins (a focus handed to it must
            // land: a transitioning visibility starts hidden), and only
            // hidden once it has faded out.
            pinned
              ? "visible translate-y-0 opacity-100 transition-[opacity,translate]"
              : "invisible -translate-y-2 opacity-0 transition-[opacity,translate,visibility]",
          )}
        >
          <div className="flex h-14 items-center px-(--page-pad-x)">
            <div className="flex w-full max-w-(--page-max) min-w-0 items-center gap-3">
              <p
                aria-hidden="true"
                className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] text-ink"
              >
                {title}
              </p>
              {primaryAction ? (
                <div
                  ref={barPrimary}
                  className="flex max-w-[70%] min-w-0 shrink-0 items-center"
                >
                  {primaryAction}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <header
        {...native}
        data-slot="page-header"
        className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3"
      >
        <div className="flex max-w-full min-w-0 flex-col">
          {breadcrumb ? <div className="mb-1.5">{breadcrumb}</div> : null}
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            {icon ? (
              <div data-slot="page-header-icon" className="flex shrink-0">
                {icon}
              </div>
            ) : null}
            <h1
              ref={titleRef}
              className="m-0 max-w-full min-w-0 text-[28px] leading-[1.2] font-semibold tracking-[-0.025em] text-balance break-words hyphens-auto text-ink max-phone:text-2xl"
            >
              {title}
            </h1>
            {status ? (
              <div data-slot="page-header-status" className="flex shrink-0">
                {status}
              </div>
            ) : null}
          </div>
          {description ? (
            <div className="mt-1 break-words text-ink-muted">{description}</div>
          ) : null}
        </div>
        {actions || menuActions || primaryAction ? (
          <div
            data-slot="page-actions"
            className="flex max-w-full min-w-0 flex-wrap items-center gap-2"
          >
            {actions ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2 max-phone:hidden">
                {actions}
              </div>
            ) : null}
            {menuActions ? (
              <MoreMenu label={moreLabel ?? ""} shownFrom="wide">
                {menuActions}
              </MoreMenu>
            ) : null}
            {/* Phones: one menu, the actions first. Only one of the two
                menus is ever shown (and in the accessibility tree). */}
            {actions || menuActions ? (
              <MoreMenu label={moreLabel ?? ""} shownFrom="phone">
                {actions}
                {actions && menuActions ? <DropdownMenuSeparator /> : null}
                {menuActions}
              </MoreMenu>
            ) : null}
            {primaryAction ? (
              <div
                ref={headerPrimary}
                inert={pinned}
                className="flex max-w-full min-w-0 items-center"
              >
                {primaryAction}
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
    </>
  );
}
