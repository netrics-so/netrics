# Web UI Data Area Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every page of the Data area (Connected, Add source, Custom APIs, Data & measures, Sync health) on `@netrics/ui`, add the page patterns the next stages reuse (data table, detail page with URL tabs, wizard, whole-page states, split pane), and delete `sources.css`, `custom-api.css` and `data.css`.

**Architecture:** New patterns land in `packages/ui` first, each with unit tests, a gallery section and baselines. Pages stay server components that load data; each table, wizard and editor is a small client component beside its page that turns serialisable rows and catalog text into `DataTable` columns (functions cannot cross the server boundary). Tabs, wizard steps, filters, pages and the open editor are URL state (`?tab=`, `?step=`, `?result=`, `?page=`, `?model=`), so reload and Back keep their meaning. The editors keep their logic: files are first split without behaviour change, then re-clad. One read-only endpoint is added (workspace sync runs).

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, Base UI 1.9.0 through `@netrics/ui`, Lucide, Fastify routes with zod contracts, drizzle, Vitest, Playwright 1.65.1 (Chromium, WebKit, Firefox), axe-core.

**Spec:** `docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md` (binding for this stage), on top of `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`. Read both, `packages/ui/README.md` and the root `CLAUDE.md` before any task. "Findings for the controller" at the end lists where the repository and the spec disagree; a task that names a finding follows the decision written in the task.

## Global Constraints

- All work targets `redesign/web-ui`, never `main`. One GitHub issue per task, one PR per issue into `redesign/web-ui`, `Closes #N` in the body, squash-merge on green CI. Commits are signed. Work only in the worktree you were given.
- Before every PR: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`; `pnpm web:build-check`; `pnpm openapi:check` when a route or contract changed.
- Pages are built only from `@netrics/ui` components, tokens and the Tailwind theme. No page CSS, no new stylesheet (`eslint.layering.test.ts` lists every CSS file), no `className` that changes a component's colour, radius, size or type. A missing component or variant is added to `packages/ui` and its gallery first.
- `packages/ui`: no Next.js, no message catalogs, no data fetching; text arrives as props or children; every component passes `NativeAttributes` (`data-*`, `aria-*`, `id`) to its interactive element or root and its family's test checks that; parts carry `data-slot`; tests sit beside the component (`<name>.test.tsx`, `// @vitest-environment jsdom` with `src/test/dom.tsx` for popups); imports inside the package are `#components/<name>` and `#lib/<name>`.
- Prop naming (settled in Task 2): `title` for a heading, `label` for a control's or landmark's accessible name, `description` for the line under either.
- Tokens only: no raw colours, no ad-hoc breakpoints (720, 900, 1020, 1280 px as `phone`, `compact`, `narrow`, `wide`), no numeric durations, no shadow outside the shadow tokens. Controls 40 px, small 32 px, inputs 44 px, 14 px base text, tabular numerals for figures. Every animation respects `prefers-reduced-motion`.
- Width: list, detail and editor pages use `<Page width="full">`. Forms, settings tabs and wizard steps sit in a readable column of at most 720 px inside it. No Data page uses the 1180 px default.
- Dependencies pinned exactly (no `^`, no `~`), no release younger than a few days; look up current documentation (Context7) before using a Base UI, Next.js or Playwright API from memory. No new dependency is expected in this stage.
- No new `NEXT_PUBLIC_*`. CSP unchanged, no CDN.
- Every string comes from the typed catalogs `apps/web/src/messages/<area>/{en,de}.ts`, in English and German in the same PR. Keys nobody reads any more are deleted in the same PR.
- URLs stay. New query parameters are allowed; an existing path or parameter keeps working. The only new route is `…/sync`.
- Not touched, ever: `apps/web/src/components/studio/*`, `components/studio-editor/*`, `--t-*` variables, `tv.css`, `/tv`, `/kiosk`, tvOS test vectors. The six existing baselines in `e2e/visual/__screenshots__/tv-safety.visual.spec/` stay byte-identical in every task: `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` shows no `M` line.
- Baselines come only from `pnpm build && pnpm visual:update …` in the pinned container (`scripts/visual.sh`), never from a local browser. Look at every new or changed image before committing it. Check `df -h` on the repository's volume before the first container run and stop under 30 GB free. `docker run --rm` only; never prune volumes.
- Four sizes (375, 768, 1280, 1920 px), both themes, both languages, three engines for gallery sections; for a rebuilt page the reduced set of `forEachPageVariant` (Task 11): four sizes × two themes, English, Chromium, plus laptop-light in WebKit and Firefox (10 baselines per page state). Every page and section passes `expectNoA11yViolations` and, at 320 px, `expectNoHorizontalOverflow`. Budget for the stage: about 400 new baselines and each engine's CI job under 20 minutes (Finding 9); each task states its allowance.
- Every dirty editor registers a leave guard (`useLeaveGuard`, `apps/web/src/lib/leave-guard.ts`); a flyout is a `GuardedFlyout` (`apps/web/src/components/guarded-flyout.tsx`), never the bare `Flyout`. Layers as in the redesign spec: flyout to create or edit from a list, modal for a short (mainly destructive) confirmation through `useConfirmation`, `useNotify` for the result of an action, dropdown menu for row actions.
- Tests select by role, label or test id, never by CSS class. A selector a journey loses is replaced by a role/name query, not a new test id; the one fixed test id is `data-testid="sync-interval-value"`. Each journey a task names is run before the change and after it, in both projects: `pnpm e2e <file> --project=en --project=de`.
- `LEGACY_WEB` (`eslint.config.mjs`) only shrinks. A task that rebuilds every file of an entry removes the entry; a task that rebuilds part of a folder entry replaces the glob with the files still legacy, one by one. New files go to folders that are not listed.
- Shared with legacy callers (Studio, Build pages): `format-editor.tsx`, `expression-editor.tsx`, `publish-impact-dialog.tsx`, `connector-icon.tsx`, `connections/oauth-outcome.tsx`, `health-badge.tsx`, `sync-interval-select.tsx`. Do not change their markup; the Data page gets a new component and the old file stays until its stage (Finding 8).
- Tenant isolation holds twice for the new endpoint: RLS under `netrics_app` and an explicit `workspace_id` predicate. Secrets never reach logs, errors or responses.
- The repository is public: no production details, no private repository content, no real names in fixtures.
- The PR body lists every choice a user sees (columns and their priorities, filter tiles, icons, wording, tab placement), so the owner can review it on the running app. Before the PR, look at the page in a real browser in both themes at 375 and 1280 px, in German once, and use it with the keyboard only.

## Review Focus

Input classes most likely to bite users. Each has a named test in the task listed.

1. **Long and unbroken text.** A 200-character cell value without spaces, a 60-character source name, German labels in the Stepper and Toolbar at 375 px: nothing widens the page, cut text is readable through `title`. (Tasks 3, 4, 5, 6, 12, 13)
2. **Empty, single, huge and out-of-range lists.** 0, 1 and 500 rows; a filter that matches nothing; `?page=` past the end, `0`, `-1`, `abc`; a source filter naming a deleted source. (Tasks 4, 10, 11, 12, 14)
3. **Restricted roles.** A viewer without `connections:update`, `connections:create`, `data:edit`, `data:explore` or `data:preview`: forms absent, actions disabled with a reason, no data leaked into a tab, and a direct URL to a wizard or editor gives the `no-access` state. (Tasks 3, 7, 12, 13, 16, 19, 20, 24)
4. **URL state typed by hand.** An unknown `?tab=`, a `?step=` ahead of what is filled in, an old `#anchor`, a reload in the middle of a wizard, Back and Forward across tabs and steps, `?model=` of a deleted item. (Tasks 9, 13, 19, 21, 24)
5. **Unsaved and interrupted work.** A dirty form then a tab link, the palette or Back; two dirty forms ask once; a failed save keeps the input; a double click submits once; the divider and the Stepper work by keyboard alone. (Tasks 6, 8, 16, 19, 21, 27, 30)

---

## File Structure

- `packages/ui/src/components/`: new `data-table`, `pagination`, `toolbar`, `card`, `key-value-list`, `code-block`, `stepper`, `wizard-frame`, `page-state`, `split-pane`, `truncate`; changed `stat-tile`, `tabs`, `page-header`, `dropdown-menu`, `button`, `icon-button`, `select`, `checkbox`, `field`, `flyout`, `drawer`. Gallery sections in `apps/web/src/app/gallery/sections/`: new `tables`, `cards`, `wizard`, `page-state`, `split-pane`.
- `apps/web/src/components/data-area/`: what the Data pages share (status chip, relative time, route states, query notice, hash redirect, URL state); a new folder, so linted from its first file.
- `apps/web/src/app/workspaces/[workspaceId]/`: new route `sync/`; `sources/`, `connections/[connectionId]/` (frame + `tabs/`), `connections/new/`, `custom-apis/`, `data/` rebuilt in place; `apps/web/src/components/{data,custom-api,sources}/` rebuilt in place, large files split.
- Backend, Task 10 only: `apps/server/src/routes/connections.ts`, `packages/contracts`, `packages/database`.
- `e2e/visual/data.visual.spec.ts` and `e2e/visual/data-seed.ts`: page baselines, from Task 11.
- Deleted in Task 33: `apps/web/src/app/styles/{sources,custom-api,data}.css`.

---

### Task 1: TV safety net for every widget type

**Files:**

- Modify: `e2e/visual/values-dashboard.ts`, `e2e/visual/tv-safety.visual.spec.ts`
- Create (by `pnpm visual:update` only): `e2e/visual/__screenshots__/tv-safety.visual.spec/{tv-mode,studio-canvas,kiosk}-widgets-chromium.png`

**Interfaces:**

- Consumes: `seedReferenceTable`, `startWorkspace` (`e2e/support/session.ts`), `createModel` (`e2e/support/api.ts`), `WIDGET_TYPES` (`packages/domain/src/studio.ts`), the paused clock of the spec (2026-11-16).
- Produces: `export async function widgetsDashboard(page: Page, workspaceId: string, name: string): Promise<string>` in `values-dashboard.ts`, and `export const SEEDED_WIDGET_TYPES: readonly WidgetType[]` (the types of `valuesDashboard` and `widgetsDashboard` together). A third board `widgets` in the spec's board list, snapshotted like the other two.

The existing board `values` covers `measure`, `rows`, `state`, `text`. The new board seeds the rest: `items`, `review`, `gauge`, `image`, `clock`, `countdown`, and the connection-metric widgets `metric`, `line`, `bar`, `table`, `compare`, `status`. Those six need a connection with observations: seed one the way `e2e/latest-observations.spec.ts` does (rows written to `connections`, `connection_state` and `observations`), with fixed timestamps before the paused clock; `e2e/items-widget-journey.spec.ts` shows the items seed. The image comes from a file in the repository, not the network.

- [ ] **Step 1:** Add to `tv-safety.visual.spec.ts` a test `seeds every widget type`: `expect([...SEEDED_WIDGET_TYPES].sort()).toEqual([...WIDGET_TYPES].sort())`, so a new widget type fails until it is seeded. Add the `widgets` board to the board list. Run `pnpm build && pnpm visual tv-safety`. Expected: FAIL (export missing, three baselines missing), the six existing snapshots PASS.
- [ ] **Step 2:** Implement `widgetsDashboard`. Do not edit `valuesDashboard` or the `empty` board: their pixels must not move.
- [ ] **Step 3:** `pnpm visual:update tv-safety`, look at the three new images (every widget shows a value, no spinner, no "no data"), then `pnpm visual tv-safety` three times. Expected: PASS each time, no flaky diff.
- [ ] **Step 4:** `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` lists exactly three `??`/`A` lines and no `M`. Commit, PR. Allowance: 3 baselines.

---

### Task 2: One prop naming for `packages/ui`

**Files:**

- Modify: `packages/ui/src/components/{field,field-message,flyout,stat-tile,command,popover-list,page-header,drawer}.tsx` and their tests, every caller in `apps/web/src` (shell, gallery, `guarded-flyout.tsx`), `packages/ui/README.md`
- Test: `packages/ui/src/components/prop-naming.test.ts` (new)

**Interfaces:**

- Produces (renames only, no visual change):

  ```ts
  Field: help → description                 FieldMessage: help → description
  Flyout: context → description             StatTile: note → description
  CommandGroup: heading → title             PopoverGroup: label → title
  PageHeader: meta → description (ReactNode)
  Drawer: trigger removed; the caller renders its own button and passes open/onOpenChange (as Modal and Flyout);
          focus returns to the element that had it when the drawer opened
  ```

  Unchanged on purpose: `label` on IconButton, Switch, Checkbox, RadioGroup, SegmentedControl, Spinner, Breadcrumb, Drawer and CommandDialog (accessible names), `optionalLabel`, `CommandItem.hint`.

- [ ] **Step 1:** Write `prop-naming.test.ts`: it reads every `components/*.tsx` (not tests) as text and fails on a prop declaration named `help`, `context`, `note`, `heading`, `meta`, `subtitle`, `caption` or `hint` outside an allow list of `{ file, prop }` pairs (`command.tsx: hint`). Run it. Expected: FAIL with the seven props above.
- [ ] **Step 2:** Rename, update callers and tests. For Drawer, update `mobile-drawer.tsx` and `drawer.test.tsx`; keep `e2e/shell-navigation.spec.ts` "focus returns to the menu button" green.
- [ ] **Step 3:** Add the naming rule to `packages/ui/README.md` ("Rules").
- [ ] **Step 4:** `pnpm test packages/ui apps/web`, `pnpm typecheck`, `pnpm e2e shell-navigation shell-layers shell-menus`, `pnpm build && pnpm visual gallery shell`. Expected: PASS with no baseline changed (a rename moves no pixel). Commit, PR. Allowance: 0 baselines.

---

### Task 3: Stage 1 carry-overs the tables and headers need

**Files:**

- Create: `packages/ui/src/components/truncate.tsx`, `truncate.test.tsx`
- Modify: `packages/ui/src/components/{dropdown-menu,button,icon-button,page-header,select,checkbox,stat-tile}.tsx` and tests, `apps/web/src/components/shell/{side-nav,workspace-switcher}.tsx`, `apps/web/src/app/gallery/sections/{layers,layers-examples,buttons,form}.tsx`, gallery catalogs, `e2e/shell-layers.spec.ts`, `e2e/shell-page-header.spec.ts`, `e2e/visual/gallery.visual.spec.ts`

**Interfaces:**

- Consumes: Task 2 names.
- Produces:
  ```ts
  Truncate: { children: string; as?: "span" | "div" } & NativeAttributes
  // one line, ellipsis, title={children}; min-w-0 so it can shrink inside flex and grid
  DropdownMenuItem: adds { render?: ReactElement }   // a link item: render={<Link href=… />}
  Button, IconButton, PageAction, DropdownMenuItem: add { disabledReason?: string }
  // with disabled: the control stays focusable (aria-disabled="true", not the disabled attribute), activation does
  // nothing, a Tooltip shows the reason on hover and focus and aria-describedby links it
  PageAction: adds { render?: ReactElement }         // link action, in the row and in the overflow menu
  PageHeader: adds { icon?: ReactNode; status?: ReactNode; menuActions?: ReactNode; }
  // icon before the title, status (a StatusChip) after it; menuActions are PageActions that live in the overflow
  // menu at every size (moreLabel required then); on phones `actions` join them
  Select: readOnly no longer opens the popup (aria-readonly, focusable, value announced)
  Checkbox: readOnly unchecked draws a muted box distinct from enabled; aria-readonly
  ```
- Focus return: a `DropdownMenuItem` whose `onClick` opens a Modal or Flyout gives focus back to the menu's trigger when that layer closes.

- [ ] **Step 1:** Unit tests: `Truncate` sets `title` to the full text and passes `data-testid`; `Button disabled disabledReason="x"` renders `aria-disabled="true"`, no `disabled` attribute, `aria-describedby` pointing at the reason, and `onClick` is not called on click or Enter; the same for IconButton and a menu item; `DropdownMenuItem render` renders an `<a>` with the menu item role; `PageHeader` with `menuActions` renders the more button at desktop width and one `<h1>`; `Select readOnly` does not render a popup on click (jsdom); `Checkbox readOnly` has `aria-readonly="true"` and ignores a click. Expected: FAIL.
- [ ] **Step 2:** Journeys. `shell-layers.spec.ts` on new gallery states: "row menu → modal → cancel returns focus to the row's more button"; "row menu → flyout → close returns focus to the more button"; "a control with a disabled reason shows it on keyboard focus" (Review Focus 3). `shell-page-header.spec.ts`: "an overflow link item navigates"; "menu actions are in the overflow menu at 1280 px". Expected: FAIL.
- [ ] **Step 3:** Implement. Use `Truncate` for the menu labels and the workspace name in the shell (the stage 1 gap "a cut label has no title"); a 60-character name shows its `title` (Review Focus 1).
- [ ] **Step 4:** Gallery: the buttons section gains the disabled-with-reason states, the form section read-only Select and Checkbox, the layers section a row with a more menu that opens a modal and a flyout. `pnpm build && pnpm visual:update gallery -g "buttons|form|layers"`; review. Changed baselines of those sections are expected; nothing else changes.
- [ ] **Step 5:** `pnpm test`, `pnpm e2e shell-layers shell-page-header shell-navigation shell-menus`, `pnpm visual`. Expected: PASS. Commit, PR. Allowance: 0 new baselines (existing ones change).

---

### Task 4: DataTable, Pagination, Toolbar

**Files:**

- Create in `packages/ui/src/components/`: `data-table.tsx`, `data-table.test.tsx`, `pagination.tsx`, `pagination.test.tsx`, `toolbar.tsx`, `toolbar.test.tsx`, `packages/ui/src/lib/sort-rows.ts`, `sort-rows.test.ts`
- Create: `apps/web/src/app/gallery/sections/tables.tsx`, `tables-examples.tsx` (client); `e2e/shell-table.spec.ts`
- Modify: `apps/web/src/app/gallery/page.tsx`, gallery catalogs, `e2e/visual/gallery.visual.spec.ts` (`SECTIONS` + `"tables"`), `packages/ui/README.md`

**Interfaces:**

- Consumes: `Truncate`, `disabledReason`, `DropdownMenu*`, `IconButton`, `Skeleton`, `EmptyState`, `Input`.
- Produces (all `"use client"`; column functions mean a table is always declared in a client component):

  <!-- prettier-ignore -->
  ```ts
  export type SortDirection = "asc" | "desc";
  export type SortState = { columnId: string; direction: SortDirection };
  export type DataTableColumn<Row> = {
    id: string;
    header: string;
    cell: (row: Row) => ReactNode;
    /** "always": every width. "normal" (default): from 720 px. "low": from 1020 px. */
    priority?: "always" | "normal" | "low";
    /** primary: first cell, holds the row link, first line on phones. status: beside it on phones. */
    role?: "primary" | "status";
    align?: "start" | "end";         // "end" also sets tabular numerals
    /** Makes the header a sort button; null sorts last in both directions. */
    sortValue?: (row: Row) => string | number | null;
    /** Cut to one line with a title: pass the text for the title. */
    truncate?: (row: Row) => string;
  };
  export type DataTableProps<Row> = {
    label: string;                                   // the table's accessible name
    columns: DataTableColumn<Row>[];                 // exactly one role "primary"
    rows: Row[];
    rowKey: (row: Row) => string;
    /** Wraps the primary cell's content in the app's link; the table stretches it over the row. */
    rowLink?: (row: Row, content: ReactNode) => ReactElement;
    rowMenu?: (row: Row) => ReactNode;               // DropdownMenuItems
    rowMenuLabel?: (row: Row) => string;             // required with rowMenu: "Actions for <name>"
    phoneDetail?: (row: Row) => ReactNode;           // second line of a row below 720 px
    sort?: SortState; defaultSort?: SortState; onSortChange?: (sort: SortState) => void;
    locale?: string;                                 // collation of string sort values
    loading?: boolean; loadingRows?: number;         // skeleton of the table's own rows (default 5)
    empty: ReactNode;                                // an EmptyState, shown inside the frame when rows is []
    footer?: ReactNode;                              // a Pagination
  } & NativeAttributes;
  export function DataTable<Row>(props: DataTableProps<Row>): ReactElement;

  export function sortRows<Row>(rows: readonly Row[], value: (row: Row) => string | number | null,
    direction: SortDirection, locale?: string): Row[];   // stable; numbers numerically, strings by Intl.Collator numeric

  export type PaginationProps = {
    label: string;                 // nav name
    page: number; pageCount: number;                 // page is clamped into 1…max(1, pageCount)
    rangeText: string;             // "1–25 of 212", built by the caller
    previousLabel: string; nextLabel: string; pageLabel: (page: number) => string;
    link: (page: number, props: { "aria-label"?: string; "aria-current"?: "page"; children: ReactNode }) => ReactElement;
  } & NativeAttributes;            // page numbers from 720 px; at most 7 entries with gaps (1 … 4 5 6 … 20)

  export type ToolbarProps = {
    label: string;                 // role="toolbar"-free: a <div role="search"> with this name
    search?: { value: string; onValueChange: (value: string) => void; label: string; placeholder?: string; clearLabel: string };
    filters?: ReactNode;           // Selects or SegmentedControls
    count?: string;                // "12 of 40", aria-live="polite"
    actions?: ReactNode;
  } & NativeAttributes;
  ```

- Markup decisions: a real `<table>` with `<caption class="sr-only">`; sortable headers are `<button>` inside `<th aria-sort>`; hidden columns use `max-phone:hidden` / `max-narrow:hidden` (CSS only, no measuring, correct on the server render); below 720 px a row is a two-line grid: primary, status, menu, then `phoneDetail`. The whole row is clickable through the primary anchor's stretched `::after`; the menu button sits above it and is a separate tab stop. Row actions are only ever in the menu. `data-slot`s: `data-table`, `data-table-row`, `data-table-sort`, `data-table-menu`, `data-table-empty`, `pagination`, `toolbar`, `toolbar-search`.

- [ ] **Step 1: Failing unit tests** (`data-table.test.tsx`, jsdom):
  - `renders the empty node and no tbody rows for no rows`; `renders one row`; `renders 500 rows` (500 `tr`, under 1 s) (Review Focus 2).
  - `a 200-character value without spaces is cut with its title` (cell has `title`, the `td` has `max-w-0`/`min-w-0` truncation classes; no `overflow-x` on the frame) (Review Focus 1).
  - `clicking a sortable header sorts ascending, again descending, and sets aria-sort`; `null sort values come last in both directions`; `a controlled sort calls onSortChange and does not reorder by itself`.
  - `the primary cell holds the only anchor of the row; the menu button is not inside it`; `rowMenuLabel names the menu button`; `loading renders loadingRows skeleton rows with aria-busy`; `low priority columns carry the narrow-hidden class, normal ones the phone-hidden class`; `data-testid and aria-describedby reach the table`.
  - `sort-rows.test.ts`: stable order for equal keys; "item 10" after "item 9"; German umlauts with `locale: "de"`.
  - `pagination.test.tsx`: `page 3 of 20 renders 1 … 2 3 4 … 20`; `page past the end is shown as the last page` (page 99 of 4 → `aria-current` on 4, next disabled) (Review Focus 2); `page 0 and -1 are shown as page 1`; `one page renders the range text and no links`; previous is `aria-disabled` on page 1.
  - `toolbar.test.tsx`: `the count is a polite live region`; `the clear button appears only with a value and empties it`; German labels render without a fixed width (no `w-[…]` on the root).
- [ ] **Step 2:** Run `pnpm test packages/ui/src/components/data-table.test.tsx packages/ui/src/components/pagination.test.tsx packages/ui/src/components/toolbar.test.tsx packages/ui/src/lib/sort-rows.test.ts`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Implement the three components and `sortRows`.
- [ ] **Step 4:** Gallery section `tables`: a table of invented sources with all column kinds, a row link, a row menu (one item opens a modal), client sort, a search that filters with "Clear filters" in the filtered-empty state, a paged example, and beside it the loading and the empty state. Long German and a 200-character name are in the sample rows.
- [ ] **Step 5:** `e2e/shell-table.spec.ts` on the gallery: `Tab reaches the row link, then the row's menu button, then the next row`; `Enter on the row link navigates, Enter on the menu button opens the menu and Escape returns focus to it`; `clicking anywhere on a row follows its link, clicking the menu button does not`; `at 1000 px the low priority columns are not visible, at 375 px a row shows name, status and menu`; `a search that matches nothing shows the filtered-empty state and Clear filters restores the rows`; `sorting by keyboard (Enter on a header) reorders the rows`. Expected: PASS after implementation.
- [ ] **Step 6:** `pnpm build && pnpm visual:update gallery -g tables`, review every image, `pnpm visual gallery`. Browser check both themes at 375 and 1280 px. Add the three components to `packages/ui/README.md`. Commit, PR. Allowance: 48 baselines.

---

### Task 5: Card, KeyValueList, CodeBlock

**Files:**

- Create in `packages/ui/src/components/`: `card.tsx`, `key-value-list.tsx`, `code-block.tsx`, each with a test
- Create: `apps/web/src/app/gallery/sections/cards.tsx`, `cards-examples.tsx`
- Modify: gallery page and catalogs, `e2e/visual/gallery.visual.spec.ts` (`"cards"`), `packages/ui/README.md`

**Interfaces:**

- Produces:

  ```ts
  Card: { title?: string; description?: string; actions?: ReactNode; footer?: ReactNode; children?: ReactNode;
          tone?: "default" | "danger"; as?: "section" | "div" } & NativeAttributes
  // bordered surface, --radius-card; with a title it is a <section aria-labelledby>; tone "danger" is the danger zone
  CardLink: { render: ReactElement; icon?: ReactNode; title: string; description?: string; meta?: ReactNode;
              disabledReason?: string } & NativeAttributes
  // the whole card is one link (render={<Link href=… />}); with disabledReason it is not a link and says why
  CardOptionGroup: { label: string; value: string | null; onValueChange: (value: string) => void; children: ReactNode;
                     columns?: 1 | 2 | 3 } & NativeAttributes        // role="radiogroup", arrow keys
  CardOption: { value: string; icon?: ReactNode; title: string; description?: string; disabled?: boolean }   // role="radio"
  KeyValueList: { items: { id: string; term: string; value: ReactNode; description?: string }[]; columns?: 1 | 2 }
                & NativeAttributes                                    // a <dl>; two columns from 900 px
  CodeBlock: { code: string; label: string; copyLabel: string; copiedLabel: string; maxHeight?: "small" | "large" | "none";
               onCopy?: () => void } & NativeAttributes
  // <pre><code>, monospace, scrolls sideways inside itself (tabIndex 0, role="region", aria-label), never wraps the page
  ```

- [ ] **Step 1:** Failing tests: `Card with a title is a section named by it`; `CardLink renders one anchor that contains the title` and `with disabledReason renders no anchor and links the reason`; `CardOptionGroup: one radio checked, ArrowRight moves the selection, a disabled option is skipped`; `KeyValueList renders dt/dd pairs in order and a 200-character value wraps inside the dd` (`break-words`) (Review Focus 1); `CodeBlock: the copy button writes the code to the clipboard and shows copiedLabel, the pre is a focusable region named by label, a 2,000-character line keeps overflow-x on the pre`; native attributes reach each root.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. PASS.
- [ ] **Step 3:** Gallery `cards`: plain, with header actions and footer, danger zone, a responsive grid of `CardLink`s (one disabled with a reason), a `CardOptionGroup`, a `KeyValueList` in one and two columns, a `CodeBlock` with long JSON.
- [ ] **Step 4:** `pnpm visual:update gallery -g cards`, review, `pnpm visual gallery`; browser check. Commit, PR. Allowance: 48 baselines.

---

### Task 6: Stepper and WizardFrame

**Files:**

- Create in `packages/ui/src/components/`: `stepper.tsx`, `wizard-frame.tsx`, each with a test
- Create: `apps/web/src/app/gallery/sections/wizard.tsx`, `wizard-examples.tsx`; `e2e/shell-wizard.spec.ts`
- Modify: gallery page and catalogs, `gallery.visual.spec.ts` (`"wizard"`), README

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type StepState = "done" | "current" | "upcoming";
  Stepper: { label: string;                         // nav name
             steps: { id: string; label: string; state: StepState; render?: ReactElement }[];
             compactText: string;                   // "Step 2 of 4", shown with the current step's label below 720 px
           } & NativeAttributes
  // an <ol>; a done step with `render` is that link (render={<Link href="?step=connect" />}); the current step has
  // aria-current="step"; an upcoming step is plain text with aria-disabled="true", never a link or button
  WizardFrame: { title: string; description?: string; back: ReactNode;      // the back or cancel link
                 stepper: ReactNode; children: ReactNode;                   // the step, in a column of at most 720 px
                 footer: ReactNode; footerStart?: ReactNode;                // Continue/Back at the end, e.g. Save draft at the start
                 width?: "column" | "full" } & NativeAttributes
  // one <h1>; the footer is sticky at the bottom of the scroll container and reads --page-pad-x like the pinned bar
  ```

- [ ] **Step 1:** Failing tests: `a done step with render is a link, the current one has aria-current="step", an upcoming one is neither link nor button`; `the compact text and the current label are rendered for the phone form`; `German step labels ("Anmeldung einrichten", "Daten auswählen") render without truncating classes on the list and with Truncate on each label` (Review Focus 1); `WizardFrame renders one h1, the footer after the content, and footerStart before the footer actions`; native attributes.
- [ ] **Step 2:** Run, FAIL, implement, PASS.
- [ ] **Step 3:** Gallery `wizard`: a four-step example driven by `?wizardStep=` in the gallery URL, with a form in step 2 and a long page in step 3 so the pinned footer shows.
- [ ] **Step 4:** `e2e/shell-wizard.spec.ts` (projects `en`, `de`): `Tab reaches each done step and skips upcoming ones; Enter opens it` (Review Focus 5); `at 375 px the Stepper shows "Step 2 of 4" and the step name, in German without overflow` (`expectNoHorizontalOverflow`) (Review Focus 1); `the footer stays visible while the content scrolls and the window itself does not scroll`; `Back in the browser returns to the previous step`.
- [ ] **Step 5:** `pnpm visual:update gallery -g wizard`, review, `pnpm visual gallery`; browser check. Commit, PR. Allowance: 48 baselines.

---

### Task 7: PageState

**Files:**

- Create: `packages/ui/src/components/page-state.tsx`, `page-state.test.tsx`, `apps/web/src/app/gallery/sections/page-state.tsx`
- Modify: gallery page and catalogs, `gallery.visual.spec.ts` (`"page-state"`), README

**Interfaces:**

- Produces:

  ```ts
  PageState: { kind: "error" | "no-access" | "not-found"; title: string; description?: string;
               action?: ReactNode;            // error: "Try again"; no-access and not-found: the way back
               secondaryAction?: ReactNode; detail?: string } & NativeAttributes
  // fills the content container, centred; one <h1>; kind "error" has role="alert"; data-kind on the root;
  // `detail` (an error digest) is small monospace text, selectable
  ```

- [ ] **Step 1:** Failing tests: one `<h1>` with the title for each kind; `error` has `role="alert"`, the others do not; `data-kind`; `detail` renders only when given; native attributes; a 200-character title wraps (`break-words`).
- [ ] **Step 2:** Implement; gallery `page-state` with the three kinds in English and German; `pnpm visual:update gallery -g page-state`; review; `pnpm visual gallery`. Commit, PR. Allowance: 48 baselines.

---

### Task 8: SplitPane

**Files:**

- Create: `packages/ui/src/components/split-pane.tsx`, `split-pane.test.tsx`, `packages/ui/src/lib/split-ratio.ts`, `split-ratio.test.ts`, `apps/web/src/app/gallery/sections/split-pane.tsx`, `e2e/shell-split-pane.spec.ts`
- Modify: gallery page and catalogs, `gallery.visual.spec.ts` (`"split-pane"`), `apps/web/src/lib/preferences.ts`, `preferences.test.ts`, README

**Interfaces:**

- Consumes: link-free `Tabs` (existing) for the stacked form.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // split-ratio.ts, pure
  export const SPLIT_MIN = 0.25; export const SPLIT_MAX = 0.75; export const SPLIT_STEP = 0.02;
  export function clampRatio(value: number): number;                      // NaN → 0.5
  export function ratioAfterKey(ratio: number, key: string): number;      // ArrowLeft/Right ±STEP, Home MIN, End MAX, else same
  SplitPane: { label: string;                         // the divider's name ("Resize panes")
               start: ReactNode; end: ReactNode;
               ratio?: number; defaultRatio?: number; onRatioChange?: (ratio: number) => void;   // share of `start`
               stacked: { label: string; startLabel: string; endLabel: string };                 // Tabs below 1020 px
             } & NativeAttributes
  // divider: role="separator" aria-orientation="vertical" aria-valuemin/max/now (percent), tabIndex 0; pointer drag,
  // arrow keys, Home, End, double click resets to 0.5. Below 1020 px: no divider, Tabs "Edit" | "Preview".
  // preferences.ts
  export type SplitKey = "preparation" | "model" | "reference";
  export const SPLIT_COOKIE = "netrics_split";
  export function parseSplit(value: string | undefined): Record<SplitKey, number>;   // missing or garbage → 0.5 each
  export function serializeSplit(split: Record<SplitKey, number>): string;
  ```

  "Remembered per user" is per browser, like the menu state (Finding 7).

- [ ] **Step 1:** Failing tests: `clampRatio` for 0, 1, NaN, 0.4; `ratioAfterKey` for each key at the limits; `parseSplit` for `undefined`, `""`, `"x"`, a value out of range (clamped), a valid value, an unknown key (ignored); `SplitPane` renders the separator with `aria-valuenow="50"` and both panes; `ArrowRight on the separator calls onRatioChange(0.52)`; `End sets 75, a further ArrowRight stays 75`; native attributes reach the separator.
- [ ] **Step 2:** Run, FAIL, implement, PASS.
- [ ] **Step 3:** `e2e/shell-split-pane.spec.ts` on the gallery: `the divider is reachable by Tab and moves with the arrow keys; the panes' widths follow` (Review Focus 5); `dragging past the limit stops at 75 %`; `double click resets`; `at 900 px there is no divider and the Edit/Preview tabs switch the pane`; `text inside a pane is not selected by a drag`.
- [ ] **Step 4:** Gallery section, `pnpm visual:update gallery -g split-pane`, review, `pnpm visual gallery`. Commit, PR. Allowance: 48 baselines.

---

### Task 9: StatTile as a toggle, and link tabs

**Files:**

- Modify: `packages/ui/src/components/stat-tile.tsx`, `stat-tile.test.tsx`, `tabs.tsx`, `tabs.test.tsx`, `apps/web/src/app/gallery/sections/{stat-tiles,tabs}.tsx`, gallery catalogs, `e2e/shell-layers.spec.ts` or a new `e2e/shell-link-tabs.spec.ts`, README
- Create: `apps/web/src/components/data-area/tab-param.ts`, `tab-param.test.ts`

**Interfaces:**

- Produces:

  ```ts
  StatTile: adds { pressed?: boolean; onPressedChange?: (pressed: boolean) => void; tone?: "default" | "ok" | "warning" | "error" }
  // with onPressedChange the root is <button type="button" aria-pressed> (label and value as spans, same look, a pressed
  // ring on --accent); without it the <dl> of today, unchanged pixel for pixel
  StatTileGroup: { label: string; children: ReactNode } & NativeAttributes     // role="group", the responsive grid
  LinkTabs: { label: string; children: ReactNode } & NativeAttributes          // <nav aria-label>, same look and edge fade as TabsList
  LinkTab: { render: ReactElement; current?: boolean; count?: string; children: ReactNode } & NativeAttributes
  // an anchor (render={<Link href="?tab=sync" />}); current → aria-current="page"; no role="tab": the panel is the page
  // tab-param.ts (app)
  export function tabFromParam<T extends string>(value: string | string[] | undefined, tabs: readonly T[], fallback: T): T;
  export function tabHref(basePath: string, tab: string, fallback: string, keep?: URLSearchParams): string;  // default tab → no parameter
  ```

- [ ] **Step 1:** Failing tests: `StatTile without onPressedChange renders the dl exactly as before` (snapshot of the markup string from the current implementation); `with onPressedChange renders a button with aria-pressed and calls it with the opposite value`; `LinkTab current has aria-current="page" and no role`; `LinkTabs is a nav named by label`; `tabFromParam` for a valid tab, `undefined`, an array, `"nope"` and `""` (all → fallback) (Review Focus 4); `tabHref` drops the parameter for the default tab and keeps other parameters.
- [ ] **Step 2:** Implement. Journey on the gallery (tabs section driven by `?galleryTab=`): `a link tab changes the URL, reload keeps it, Back returns to the previous tab`; `an unknown tab value shows the default tab`; `filter tiles toggle with Space and Enter and announce pressed`.
- [ ] **Step 3:** `pnpm visual:update gallery -g "stat-tiles|tabs"`; the existing images of the two sections change (new states added), nothing else. `pnpm visual`. Commit, PR. Allowance: 0 new baselines.

---

### Task 10: Workspace sync runs endpoint

No workspace-wide list exists: `connections.get` returns a connection's 20 newest runs (`listRecentSyncRuns`, `packages/database/src/connections.ts`) and nothing else reads `sync_runs` for a client. This endpoint also serves the connection's paged history (Task 14) through `connectionId` (Finding 2).

**Files:**

- Modify: `packages/contracts/src/index.ts`, `packages/contracts/openapi.json` (generated), `packages/database/src/connections.ts`, `packages/database/src/index.ts`, `packages/database/src/schema.ts`, `apps/server/src/connections/service.ts`, `apps/server/src/routes/connections.ts`, `apps/web/src/lib/api.ts`
- Create: a drizzle migration (`pnpm db:generate`) for the index; `apps/server/src/sync-runs.test.ts`
- Test: `packages/database/src/connections.test.ts`, `apps/server/src/cross-workspace.test.ts`

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // contracts
  export const syncRunResultSchema = z.enum(["succeeded", "failed", "running"]);   // succeeded covers status "continued"
  export const workspaceSyncRunsQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
    result: syncRunResultSchema.optional(),
    connectionId: z.uuid().optional(),
  });
  export const workspaceSyncRunSchema = syncRunSchema.extend({
    connectionId: z.uuid(), connectionName: z.string(), connectorId: z.string(), connectorName: z.string(),
  });
  export const workspaceSyncRunsResponseSchema = z.object({
    runs: z.array(workspaceSyncRunSchema),            // newest first (startedAt desc, id desc)
    total: z.number().int().nonnegative(),            // rows matching the filters
    page: z.number().int().positive(), pageSize: z.number().int().positive(),
    summary: z.object({                               // the last 24 hours, whole workspace, filters ignored
      since: z.iso.datetime(), runs: z.number().int().nonnegative(), succeeded: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(), running: z.number().int().nonnegative(),
      failingConnections: z.number().int().nonnegative(),
    }),
  });
  // GET /v1/workspaces/:workspaceId/sync-runs — permission connections:view; 400 on a bad query, 403, 404
  // database
  export async function listWorkspaceSyncRuns(tx: Transaction, workspaceId: string,
    filter: { connectionId?: string; statuses?: readonly string[]; limit: number; offset: number },
  ): Promise<{ rows: (SyncRunRow & { connectionName: string; connectorId: string })[]; total: number }>;
  export async function summarizeSyncRuns(tx: Transaction, workspaceId: string, since: Date): Promise<…summary counts…>;
  // index: sync_runs_workspace_started_idx on (workspace_id, started_at desc)
  // web
  export function listWorkspaceSyncRuns(forwarded: Headers, workspaceId: string,
    query?: { page?: number; pageSize?: number; result?: "succeeded" | "failed" | "running"; connectionId?: string },
  ): Promise<WorkspaceSyncRunsResponse>;
  ```
- Every query carries `eq(schema.syncRuns.workspaceId, workspaceId)` and joins `connections` on both `id` and `workspace_id`. `errorMessage` is returned as stored (already redacted by the writer) and through `presentSyncRun`.

- [ ] **Step 1:** Failing tests.
  - `packages/database/src/connections.test.ts`: `listWorkspaceSyncRuns returns only the workspace's runs under netrics_app, also when called with another workspace's id in the same transaction context` (RLS: zero rows); `orders by startedAt desc, then id`; `offset past the end returns no rows and the full total` (Review Focus 2); `statuses and connectionId filter together`; `summarizeSyncRuns counts only runs started since the given time and counts a connection once in failingConnections`.
  - `apps/server/src/sync-runs.test.ts`: `200 with runs, total and summary for a viewer`; `result=succeeded includes continued runs`; `page=3 past the end → 200, runs [], total unchanged`; `page=0, page=abc, pageSize=101 → 400` (Review Focus 2); `connectionId of a deleted or foreign connection → 200 with no runs`; `no session → 401`.
  - `apps/server/src/cross-workspace.test.ts`: `a member of workspace A gets 404 for B's sync runs` and `A's list never contains a run of B, also with B's connectionId as filter`.
- [ ] **Step 2:** Run with `NETRICS_TEST_ADMIN_URL=postgres://netrics:netrics@localhost:5433/postgres pnpm test packages/database apps/server/src/sync-runs.test.ts apps/server/src/cross-workspace.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement schema index + migration (try it on a database in the previous shape), queries, service method `connections.listSyncRuns(access, query)`, route, web client. `pnpm openapi`.
- [ ] **Step 4:** `pnpm test`, `pnpm openapi:check`, `pnpm typecheck`. Expected: PASS; CI job `migrations` green. Commit, PR.

---

### Task 11: Sync health page, and the page test harness

**Files:**

- Create: `apps/web/src/app/workspaces/[workspaceId]/sync/{page,loading,error}.tsx`, `sync/sync-runs-table.tsx` (client), `sync/sync-filters.ts`, `sync/sync-filters.test.ts`
- Create in `apps/web/src/components/data-area/`: `connection-status-chip.tsx`, `relative-time.tsx`, `route-states.tsx`, `hash-redirect.tsx`, `use-url-state.ts`, with tests
- Create: `e2e/sync-health-journey.spec.ts`, `e2e/visual/data.visual.spec.ts`, `e2e/visual/data-seed.ts`
- Modify: `apps/web/src/lib/app-nav.ts`, `app-nav.test.ts`, `apps/web/src/app/workspaces/[workspaceId]/sources/page.tsx` (only: mount `HashRedirect`), `e2e/visual/variants.ts`, `apps/web/src/messages/{sources,workspace,shell}/{en,de}.ts`, `e2e/shell-navigation.spec.ts`

**Interfaces:**

- Consumes: `listWorkspaceSyncRuns` (Task 10), `listConnections`, `DataTable`, `Pagination`, `Toolbar`, `StatTile` toggle, `PageState`, `Page`, `PageHeader`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // sync/sync-filters.ts — pure
  export type SyncFilters = { result: "all" | "succeeded" | "failed" | "running"; source: string | null; page: number };
  export function parseSyncFilters(query: Record<string, string | string[] | undefined>): SyncFilters;  // garbage → defaults, page ≥ 1
  export function syncHref(workspaceId: string, filters: SyncFilters): string;                           // defaults leave no parameter
  // data-area (reused by every later page task)
  ConnectionStatusChip: { health: ConnectionHealth; setupPending?: boolean; rateLimitedUntil?: string | null; connectorName: string }
  // StatusChip with the texts of the legacy HealthBadge (catalog "health"); HealthBadge itself is not changed
  RelativeTime: { value: string | null; locale: string; empty?: string }   // <time dateTime title={absolute}> inside a Tooltip
  DataRouteError: { reset: () => void; digest?: string }   DataRouteNotFound: { backHref: string }   DataRouteNoAccess: { backHref: string; role: string }
  HashRedirect: { map: Record<string, string> }            // on mount: location.hash in map → router.replace(map[hash])
  export function useUrlState(): { get(name: string): string | null; set(changes: Record<string, string | null>, mode?: "push" | "replace"): void };
  // e2e/visual/variants.ts
  export function forEachPageVariant(body: (v: Variant) => void): void;  // Chromium: 4 sizes × 2 themes, en; WebKit and Firefox: laptop, light, en
  // e2e/visual/data-seed.ts
  export async function seedDataWorkspace(page: Page): Promise<{ workspaceId: string; connectionIds: { healthy: string; failing: string; pending: string }; … }>;
  // fixed names and timestamps before the paused clock; three sources, 60 sync runs (some failed, one running), one reference table and model
  ```
- Nav: `syncHealth` gets `route: "sync"`; `activeNav` maps `sync` → `{ area: "data", item: "syncHealth" }` (it can now be active); the badge stays. `sources#sync` is redirected in the browser (a hash never reaches the server): `HashRedirect` on the sources page with `{ "#sync": "/workspaces/<id>/sync" }`.
- Page: `PageHeader` (title, one-line description), four tiles for the last 24 hours (Runs, Succeeded, Failed, Sources failing; Succeeded and Failed toggle `result`, Sources failing links nothing), `Toolbar` with a result Select, a source Select and the count, the table (columns: Source as primary with row link to `connections/<id>?tab=sync`, Result as status, Mode, Started, Duration, Rows written `low` end-aligned, Error `low` truncated), `Pagination` with links. The server clamps: `page` beyond the last page redirects to the last page; an unknown `source` is dropped by redirect.

- [ ] **Step 1:** Failing unit tests: `parseSyncFilters` for `{}`, `page=abc`, `page=-2`, `result=nope`, `source=<not a uuid>`, arrays (Review Focus 2, 4); `syncHref` omits defaults; `app-nav.test.ts`: `sync` → syncHealth active, `sources` → sources, the spec-table test updated to route `sync`; `RelativeTime` renders `title` with the absolute time and `—` for null; `ConnectionStatusChip` tone per health and "Finish setup" for `setupPending`.
- [ ] **Step 2:** `e2e/sync-health-journey.spec.ts` (en, de): `the menu item opens …/sync and is marked current`; `…/sources#sync lands on …/sync`; `the Failed tile filters the table, is pressed, and the URL has result=failed; pressing it again clears`; `filtering by a source and reloading keeps the filter`; `page 2 by the pagination, Back returns to page 1`; `?page=999 shows the last page`; `a result filter with no runs shows "No runs match" and Clear filters`; `a workspace without sources shows the empty state with Add source (hidden without connections:create)`; `a row opens the source's Sync tab` (assert the URL only until Task 14).
- [ ] **Step 3:** Run both. Expected: FAIL. Implement the shared pieces, the page, `loading.tsx` (the table's skeleton inside the page frame), `error.tsx` (`DataRouteError`).
- [ ] **Step 4:** Harness: `forEachPageVariant`, `seedDataWorkspace`, and in `data.visual.spec.ts` the state `sync-health` (snap the content container, axe, 320 px overflow).
- [ ] **Step 5:** `pnpm test`, `pnpm e2e sync-health-journey shell-navigation shell-menus shell-palette`, `pnpm build && pnpm visual:update data`, review, `pnpm visual`. Commit, PR. Allowance: 10 baselines.

---

### Task 12: Connected list

**Files:**

- Rewrite: `apps/web/src/app/workspaces/[workspaceId]/sources/page.tsx`; create `sources/{sources-table.tsx,source-filters.ts,source-filters.test.ts,loading.tsx,error.tsx}`
- Create: `apps/web/src/components/data-area/query-notice.tsx` (+ test)
- Delete: `apps/web/src/components/sources/connected-strip.tsx`; trim `components/sources/sources.test.tsx` to what remains
- Modify: `apps/web/src/lib/sources.ts` (only if a helper loses its last caller), catalogs `sources`, `workspace`; `e2e/catalogue-broken-connection-journey.spec.ts`, `e2e/viewer-hint.spec.ts`, `e2e/rate-limited.spec.ts`, `e2e/custom-api-journey.spec.ts`, `e2e/vercel-projects-journey.spec.ts`, `e2e/field-format-journey.spec.ts`, `e2e/type-inference-journey.spec.ts` (selectors only); `e2e/visual/data.visual.spec.ts`; `eslint.config.mjs` (`sources/**` leaves `LEGACY_WEB`)

**Interfaces:**

- Consumes: Task 11 shared pieces, `DataTable`, `Toolbar`, `StatTile` toggle, `EmptyState`, `Banner`, `useNotify`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type SourceFilter = "all" | "healthy" | "attention" | "setup";
  export function sourceFilterOf(connection: AttentionInput): Exclude<SourceFilter, "all">;   // "attention" by the rule of sourcesNeedingAttention
  export function filterSources<T extends AttentionInput & { name: string; connectorName: string }>(rows: T[], filter: SourceFilter, search: string): T[];
  QueryNotice: { notices: { param: string; value?: string; kind: "success" | "error"; title: string; detail?: string }[] }
  // client: fires useNotify once for a present parameter, then removes it from the URL with router.replace
  ```
- Layout: header ("Connected", description with the active project, primary action "Add source" linking to `connections/new`; without `connections:create` the button is disabled with the reason of today's `ViewerHint`). Tiles All, Healthy, Needs attention, Setting up (no "Paused": Finding 4). Toolbar: search over name and connector, count. Table: Name (primary, connector icon, link), Connector and version (`normal`), Status (`status`; "Finish setup" for a pending one), Last success and Next sync (`low`, `RelativeTime`), row menu "Open", "Sync settings" (`?tab=sync`), "Settings" (`?tab=settings`). Client sort by name (default), status, last success. Filter and search are client state mirrored to `?filter=&q=` with `replace`.
- The connector catalogue leaves this page (it is step 1 of Add source, Task 19); `components/sources/connector-catalogue.tsx` stays untouched for the wizard until then. OAuth success, disconnect result and "key removed" become `QueryNotice`s; an OAuth failure stays a `Banner` with its detail.

- [ ] **Step 1:** Failing unit tests: `sourceFilterOf` for each health and for `setupPending`; `filterSources` matches name and connector case-insensitively, `"zzz"` → `[]`; the four counts add up; `QueryNotice` notifies once and strips only its own parameter.
- [ ] **Step 2:** Update the journeys first so they fail for the right reason: `catalogue-broken-connection-journey` starts the catalogue from `connections/new` (the flow changed); the others find rows by `getByRole("link", { name })` inside `getByRole("table")`. Add to `sync-health-journey.spec.ts` or a new `connected-list-journey.spec.ts`: `a 60-character source name is cut in the table, readable by title, and the page does not scroll sideways at 320 px` (Review Focus 1); `the Needs attention tile shows only failing sources; a search with no match offers Clear filters` (Review Focus 2); `a viewer sees a disabled Add source with its reason on focus and no row menu items that change anything` (Review Focus 3); `at 375 px a row shows name, status and menu`.
- [ ] **Step 3:** Implement. `loading.tsx` is the table skeleton. Add the state `connected` to `data.visual.spec.ts`.
- [ ] **Step 4:** `pnpm test`, the journeys above plus `smoke active-project-journey projects-journey shell-menus shell-palette`, `pnpm visual:update data -g connected`, `pnpm visual`. Commit, PR. Allowance: 10 baselines.

---

### Task 13: Connection detail: frame, tabs, banner, Overview

Today's page (`connections/[connectionId]/page.tsx`, 931 lines) stacks every section. Each one gets a tab here; this task builds the frame and Overview and moves the other sections, with their current markup, into the tab files that Tasks 14 to 18 re-clad. Nothing is dropped:

| Today's section (anchor)                                                                                                                                                                                             | New place                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `ConnectionRefresh` (poller)                                                                                                                                                                                         | Frame, every tab                                                                                    |
| Title, connector and version, `HealthBadge`, back link                                                                                                                                                               | `PageHeader`: breadcrumb to Connected, connector icon, name, version, `ConnectionStatusChip`        |
| "Sync now" (`ConnectionActions`)                                                                                                                                                                                     | Header primary action; "Reload history" and "Disconnect…" as menu actions linking to their tab      |
| OAuth outcome, "updated to version", "setup finished"                                                                                                                                                                | `QueryNotice` (success) or `Banner` (OAuth failure)                                                 |
| `FinishSetup` (`#finish-setup`)                                                                                                                                                                                      | Banner "Finish setup" → Settings; the form at the top of Settings                                   |
| `ReconnectBanner`                                                                                                                                                                                                    | Banner with the reconnect button                                                                    |
| Paused credentials alert (links `#replace-key`, `#custom-api-login`, `#edit-connection`)                                                                                                                             | Banner with one fix button to the matching Settings panel                                           |
| `CustomApiUpdateBanner`                                                                                                                                                                                              | Banner (info) when no problem banner shows; always a "Version" row with "Review update" in Settings |
| History notice                                                                                                                                                                                                       | Banner (info) when nothing above shows; always above the history in Sync                            |
| Store template card ("App dashboard")                                                                                                                                                                                | Overview, a `Card` with its action                                                                  |
| Health card rows: auth state, rate limit, failures, last success, next sync, interval, account or credentials                                                                                                        | Overview: tiles (last successful sync, rows, interval, next sync) and "Account" `KeyValueList`      |
| `ConnectionFreshness` (`#freshness`)                                                                                                                                                                                 | Overview                                                                                            |
| Apple Ads account card, App Store "about", Hetzner access note (`#connector-access`), Search Console "about"                                                                                                         | Overview, one "About this source" `Card` with a `KeyValueList` and the docs link                    |
| Sync runs table                                                                                                                                                                                                      | Overview: the five newest with "All runs"; Sync: full, paged                                        |
| `SyncIntervalSettings` (`#sync-interval`), `HistoryReload`                                                                                                                                                           | Sync                                                                                                |
| `ConnectionRecordSkips`, `ConnectionItemImages`, `CustomApiConnectionRequests` (`#custom-api-requests`)                                                                                                              | Sync, "Last run"                                                                                    |
| `DatasetSettings` (`#datasets`), `RetentionSettings` (`#retention`)                                                                                                                                                  | Datasets                                                                                            |
| Data tables card (custom API datasets, "Open data"), latest observations                                                                                                                                             | Datasets                                                                                            |
| Edit card (`#edit-connection`): `ConnectionProject`, `EditConnectionForm` (name, config, token, custom API variables), `SearchConsoleSettings`, `StoreConnectionSettings`, `ProjectSelection` (`#project-selection`) | Settings                                                                                            |
| `SyncedProjectsReadOnly`                                                                                                                                                                                             | Settings (read-only view)                                                                           |
| `CustomApiConnectionLogin` (`#custom-api-login`), `SignedKeyPanel` (`#replace-key`)                                                                                                                                  | Settings, "Sign-in"                                                                                 |
| `AddAdAccountPanel` (`#add-ad-account`), `AppStoreAnalyticsPanel`, `AppStoreReviewsPanel` (`#app-store-reviews`)                                                                                                     | Settings                                                                                            |
| Disconnect, revoke key (`ConnectionActions`)                                                                                                                                                                         | Settings, danger zone                                                                               |

**Files:**

- Rewrite: `connections/[connectionId]/page.tsx` (frame only, under 250 lines); create `connections/[connectionId]/{load-connection.ts,problem-banner.tsx,problem.ts,problem.test.ts,anchor-tabs.ts,anchor-tabs.test.ts,loading.tsx,error.tsx,not-found.tsx}`, `tabs/{overview.tsx,datasets.tsx,sync.tsx,settings.tsx}`
- Modify: `connection-freshness.tsx`, `connection-actions.tsx` (split: sync action here, the rest moves in Task 16), `connection-refresh.tsx`, catalogs `sources`; every in-app link with an old anchor (`sources/page.tsx` history, `components/custom-api/*`, shell bell); journeys below; `eslint.config.mjs` (`connections/**` → the files still legacy, listed)

**Interfaces:**

- Consumes: `LinkTabs`, `LinkTab`, `tabFromParam`, `tabHref`, `PageHeader` icon/status/menuActions, `Banner`, `StatTile`, `KeyValueList`, `Card`, `DataTable`, `HashRedirect`, `QueryNotice`, `ConnectionStatusChip`, `RelativeTime`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export const CONNECTION_TABS = ["overview", "datasets", "sync", "settings"] as const;   // default "overview": no parameter
  export type ConnectionTab = (typeof CONNECTION_TABS)[number];
  export const ANCHOR_TABS: Record<string, ConnectionTab>;   // "#sync-interval" → "sync", … every anchor of the table above
  export type ConnectionProblem = "setup" | "reconnect" | "auth-failed" | "update-available" | "history";
  export function connectionProblem(input: { setupPending: boolean; authState: string; customApiUpdate: boolean; historyNote: string | null }): ConnectionProblem | null;
  // first match in that order: exactly one Banner under the header
  export async function loadConnection(forwarded: Headers, workspaceId: string, connectionId: string): Promise<ConnectionPageData | null>;
  // what every tab needs (workspace, role, detail, connector); each tab file loads its own extra data
  OverviewTab, DatasetsTab, SyncTab, SettingsTab: (props: { data: ConnectionPageData; query: Record<string, string | string[] | undefined> }) => Promise<ReactElement>
  ```
- Only the current tab is rendered and only its data is fetched (observations for Datasets, retention for Datasets, projects for Settings). An unknown `?tab=` renders Overview. Old anchors: `HashRedirect` built from `ANCHOR_TABS` replaces `…#sync-interval` by `…?tab=sync#sync-interval`; the ids stay on their panels so the scroll still lands.
- Overview tiles: "Last successful sync", "Rows" (sum of the datasets' `rowCount` when the role has `data:preview` and the source has datasets, else the last run's `observationsWritten`), "Interval" (carries `data-testid="sync-interval-value"`), "Next sync" (in place of "used on": Finding 5).

- [ ] **Step 1:** Failing unit tests: `connectionProblem` picks setup over reconnect over auth-failed over update over history, and null when none; `ANCHOR_TABS` has an entry for every `id` the old page and its panels render (the test lists them); the tab helper cases of Task 9 against `CONNECTION_TABS`.
- [ ] **Step 2:** New `e2e/connection-tabs-journey.spec.ts` (en, de): `each tab is a link, changes ?tab=, survives reload, and Back returns to the previous tab` (Review Focus 4); `?tab=nope shows Overview`; `…#sync-interval opens the Sync tab at the interval setting; …#replace-key opens Settings`; `a failing source shows one banner with its fix button and no second alert`; `a viewer sees Overview without latest values and no forms in Settings` (Review Focus 3); `a 60-character name does not push the header's actions out at 375 px` (Review Focus 1); `the tabs scroll sideways at 320 px, the page does not`.
- [ ] **Step 3:** Implement the frame, the banner and Overview; move the remaining sections unchanged into their tab files.
- [ ] **Step 4:** Run before and after: `sync-interval freshness-journey rate-limited history-reload history-incomplete latest-observations dataset-selection-journey reviews-key-offer-journey store-identity-journey http-check-journey hetzner-cloud-connect-journey posthog-connect-journey posthog-insight-picker-journey vercel-projects-journey custom-api-journey custom-api-oauth-journey delete-journey shell-menus shell-palette`. A journey that looked for a section on the single page now opens its tab first (the flow changed); selectors become role queries.
- [ ] **Step 5:** Visual state `connection-overview`. `pnpm visual:update data -g connection-overview`, `pnpm visual`. Commit, PR. Allowance: 10 baselines.

---

### Task 14: Connection detail: Datasets and Sync tabs

**Files:**

- Rewrite: `tabs/datasets.tsx`, `tabs/sync.tsx`, `dataset-settings.tsx`, `retention-settings.tsx`, `sync-interval-settings.tsx`, `history-reload.tsx`, `sync-run-error.tsx`, `connection-record-skips.tsx`, `connection-item-images.tsx`, `components/custom-api/{connection-requests,request-log}.tsx`; create `connection-runs-table.tsx`, `datasets-table.tsx`, `observations-table.tsx` (clients)
- Modify: their tests (class assertions → roles), catalogs, `eslint.config.mjs`, `e2e/visual/data.visual.spec.ts`

**Interfaces:**

- Consumes: `listWorkspaceSyncRuns(…, { connectionId, page })` (Task 10), `DataTable`, `Pagination`, `Switch`, `Select`, `KeyValueList`, `CodeBlock`, `GuardedFlyout`, `useConfirmation`, `useNotify`, `components/sync-interval-select.tsx` (legacy shared: do not edit; build the new control from `Select` here).
- Produces: `DatasetsTable: { workspaceId; connectionId; datasets; retention; canUpdate; streams: boolean }`: one row per dataset with a `Switch` (optional datasets only; a required one shows a read-only state with the reason), rows, retention as a row-menu action that opens a `GuardedFlyout`; removing stored data stays behind the existing impact confirmation. `ConnectionRunsTable` with `?page=` and the same columns as Sync health minus Source. The schedule block shows the interval value with `data-testid="sync-interval-value"` and the interval control; there is no pause control (Finding 4).

- [ ] **Step 1:** Keep and adapt the unit tests of `dataset-settings`, `retention-settings`, `sync-interval-settings`, `sync-run-error`, `connection-record-skips`, `connection-item-images`, `history-reload`: same behaviour assertions, queries by role. Add: `a dataset row with a 200-character name is cut with a title`; `the runs table with ?page past the end shows the last page`; `a failed toggle puts the switch back and reports through notify`; `a double click on a Switch sends one request` (Review Focus 5).
- [ ] **Step 2:** Journeys before and after: `dataset-selection-journey sync-interval history-reload history-incomplete latest-observations custom-api-journey freshness-journey connection-tabs-journey sync-health-journey` (its "a row opens the source's Sync tab" now asserts the tab content).
- [ ] **Step 3:** Implement; visual states `connection-datasets`, `connection-sync`. Commit, PR. Allowance: 20 baselines.

---

### Task 15: Connection form parts

The fields shared by the Settings tab, `FinishSetup` and the Add source wizard.

**Files:**

- Rewrite: `connections/{config-fields,token-field,config-options-picker,signed-key-fields,app-picker,retention-fields,connect-oauth-button,project-selection}.tsx` and their tests
- Create: `apps/web/src/app/gallery/sections/form.tsx` additions only if a variant is missing in `packages/ui` (then add it there with a test)
- Modify: catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `RadioGroup`, `Button`, `CardOptionGroup`, `DataTable` (pickers with many rows), `Toolbar` (picker search), `EmptyState`, `Spinner`.
- Produces: every exported component keeps its name, props and callbacks; only the markup changes. Tests keep their behaviour assertions.

- [ ] **Step 1:** Convert the existing tests (`config-fields.test.tsx`, `config-options-picker.test.tsx`, `project-selection.test.tsx`) from class selectors to roles and labels; run them against the old code where the roles already exist, note which fail only for markup.
- [ ] **Step 2:** Add: `a picker with 500 options renders and filters` and `with none shows the empty state` (Review Focus 2); `a provider error keeps what was typed` (Review Focus 5); `an option label of 200 characters is cut with a title`.
- [ ] **Step 3:** Rebuild. First real forms: check dark-theme browser autofill (fix in `packages/ui` `Input` with the tokens if it shows a light box; add the state to the gallery form section) and, on an iOS simulator of the newest installed runtime (reuse an existing device), that a focused field in a bottom sheet is not under the keyboard; write both results in the PR.
- [ ] **Step 4:** Journeys before and after: `posthog-insight-picker-journey vercel-projects-journey hetzner-cloud-connect-journey posthog-connect-journey http-check-journey store-identity-journey`. Commit, PR. Allowance: 0 to 48 baselines (only if the gallery form section changes).

---

### Task 16: Connection Settings: general, sign-in, danger zone

**Files:**

- Rewrite: `tabs/settings.tsx`, `edit-connection-form.tsx`, `connection-project.tsx`, `connection-actions.tsx` (disconnect and revoke only), `connections/{finish-setup,reconnect-banner,disconnect-result}.tsx`, `components/custom-api/connection-login.tsx`, tests
- Modify: `apps/web/src/lib/leave-check.ts`, its test, `e2e/shell-palette.spec.ts`, catalogs, `eslint.config.mjs`, `data.visual.spec.ts`

**Interfaces:**

- Consumes: Task 15 parts, `Card` (`tone="danger"`), `useConfirmation` (type-to-confirm as today), `useLeaveGuard`, `useNotify`, `KeyValueList`.
- Produces: Settings is a 720 px column of Cards in this order: Finish setup (when pending), General (name, project), Sign-in (token, OAuth account, custom API login and variables), provider panels (Tasks 17, 18 fill them), Danger zone. Each form has its own Save, is dirty on its own and registers a leave guard. `confirmLeave()` asks once however many guards are dirty (stage 1 gap), and after "Stay" focus returns to the element that had it.

- [ ] **Step 1:** Failing tests: `leave-check.test.ts`: `two dirty guards ask once`; `Stay resolves false for the navigation and runs no second dialog`. `edit-connection-form.test.tsx` kept, plus `a failed save keeps the typed values and shows the error at the field` and `Save is disabled until something changed`.
- [ ] **Step 2:** `connection-tabs-journey.spec.ts` additions (Review Focus 5, 3): `a dirty name then the Sync tab link asks; Stay keeps the text and the tab; Leave switches`; `two dirty forms then the palette ask once, and Stay returns focus to the palette's trigger`; `Disconnect asks in a modal that names the source, Cancel has focus, the typed name enables the button`; `a viewer sees stored-credential facts and no form, no danger zone`.
- [ ] **Step 3:** Implement; journeys before and after: `delete-journey refused-move-journey hetzner-cloud-connect-journey custom-api-oauth-journey shell-palette shell-layers connection-tabs-journey`. Visual state `connection-settings`. Commit, PR. Allowance: 10 baselines.

---

### Task 17: Connection Settings: signed keys and App Store panels

**Files:**

- Rewrite: `connections/[connectionId]/{signed-key-panel,app-store-analytics-panel,app-store-reviews-panel}.tsx`, tests; modify catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: Task 15 `signed-key-fields`, `Card`, `KeyValueList`, `StatusChip`, `Banner`, `CodeBlock` (public keys), `GuardedFlyout` for "Replace key", `useConfirmation`.
- Produces: same exports and props; each panel is one `Card` in Settings with its state as a `StatusChip`, facts as a `KeyValueList`, and its change behind one button that opens a `GuardedFlyout`. Ids `replace-key` and `app-store-reviews` stay on the Cards.

- [ ] **Step 1:** Tests: keep behaviour tests; add `the panel shows the paused state with the upload action when authFailed` and `without connections:update the action is disabled with its reason` (Review Focus 3).
- [ ] **Step 2:** Implement. Journeys before and after: `reviews-key-offer-journey store-identity-journey store-quick-setup-journey store-update-journey connection-tabs-journey`. Commit, PR. Allowance: 0 baselines.

---

### Task 18: Connection Settings: Apple Ads, Search Console, store settings

**Files:**

- Rewrite: `connections/[connectionId]/add-ad-account-panel.tsx`, `connections/{search-console-settings,store-connection-settings}.tsx`, `connections/new/apple-ads-setup.tsx`, tests; `connections/[connectionId]/custom-api-update/page.tsx` and `components/custom-api/connection-update-review.tsx`; modify catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 15 to 17, `DataTable` (ad accounts, sites), `CardOptionGroup`, `PageHeader`, `Page`.
- Produces: same exports and props. The custom API update review is a full-width page with a header (back to the source), the changes as `KeyValueList`/`CodeBlock`, and one primary action.

- [ ] **Step 1:** Keep `apple-ads-setup.test.tsx`, `add-ad-account-panel.test.tsx`, `connection-update-review.test.tsx` behaviour, queries by role; add `an account list of 0 and of 500 entries` (Review Focus 2).
- [ ] **Step 2:** Implement. Journeys before and after: `store-identity-journey custom-api-journey connection-tabs-journey`; `apps/server` Apple Ads tests are untouched. After this task no file of `connections/[connectionId]/**` is in `LEGACY_WEB`. Commit, PR. Allowance: 0 baselines.

---

### Task 19: Add source wizard

**Files:**

- Rewrite: `connections/new/{page.tsx,new-connection-wizard.tsx}`; create `connections/new/{wizard-steps.ts,wizard-steps.test.ts,step-choose.tsx,step-connect.tsx,step-pick.tsx,step-done.tsx,loading.tsx,error.tsx}`, `components/sources/connector-grid.tsx` (+ test)
- Delete: `components/sources/connector-catalogue.tsx`; rewrite `components/sources/sources.test.tsx` for the grid
- Modify: catalogs `sources`, `e2e/{catalogue-broken-connection,hetzner-cloud-connect,http-check,posthog-connect,posthog-insight-picker,vercel-projects}-journey.spec.ts`, `e2e/shell-navigation.spec.ts`, `data.visual.spec.ts`, `eslint.config.mjs` (`connections/**` and `components/sources/**` entries end; `connector-icon.tsx` stays listed, it is shared)

**Interfaces:**

- Consumes: `WizardFrame`, `Stepper`, `CardLink`, `Toolbar`, `SegmentedControl` or `Select` (category), Task 15 parts, `FinishSetup` (Task 16), `useLeaveGuard`, `DataRouteNoAccess`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export const WIZARD_STEPS = ["choose", "connect", "pick", "done"] as const;
  export type WizardStep = (typeof WIZARD_STEPS)[number];
  export function stepsFor(connector: ConnectorCatalogEntry | null): WizardStep[];   // "pick" only when the connector has something to pick
  export function resolveStep(input: { requested: string | undefined; connector: ConnectorCatalogEntry | null;
    hasDraft: boolean; connection: { setupPending: boolean } | null }): WizardStep;
  // never ahead of what exists: no connector → "choose"; "pick" without a previewed draft → "connect";
  // a pending connection (?connection=) → "pick"; "done" only with a finished connection
  ConnectorGrid: { connectors; standings; search: string; category: string; hrefFor: (connectorId: string) => string }
  ```
- URL: `connections/new` (choose), `?connector=<id>&step=connect|pick`, `?connection=<id>` (existing: back from the provider; pending → pick with `FinishSetup`), `?connection=<id>&step=done`. A finished `?connection=` without `step=done` still redirects to the source, as today. Typed secrets live in memory only: a reload at "pick" before the source exists falls back to "connect" (Finding 6). The wizard is dirty from the first typed field until the source is created. After creation the wizard goes to "done" (open the source, add another, build a dashboard) instead of straight to the source page.
- Without `connections:create`: `DataRouteNoAccess` naming who can grant it.

- [ ] **Step 1:** Failing unit tests for `stepsFor` and `resolveStep`: every row of the rule above; `requested: "done"` with nothing → "choose"; `requested: "nope"` → the first open step (Review Focus 4). `connector-grid.test.tsx`: search and category filter together; no match → the filtered-empty state; an unavailable connector is a card with its reason, not a link; a connector already connected shows its standing.
- [ ] **Step 2:** New `e2e/add-source-journey.spec.ts` (en, de): `choose → connect → pick → done with a token connector, then Open source`; `the Stepper's done steps go back, upcoming ones cannot be opened, also by URL`; `reload at connect keeps the connector; reload at pick returns to connect`; `Back in the browser walks the steps`; `typing a token then the Connected menu item asks before leaving; a clean wizard does not` (Review Focus 5); `German at 375 px: "Schritt 2 von 4", no sideways scroll` (Review Focus 1); `a viewer opening connections/new sees the no-access state` (Review Focus 3).
- [ ] **Step 3:** Implement. Update the six journeys: they end on the done step and click "Open source" (the flow changed), everything else by role.
- [ ] **Step 4:** Visual states `add-source-choose`, `add-source-connect`. Journeys above plus `store-quick-setup-journey custom-api-journey smoke`. Commit, PR. Allowance: 20 baselines.

---

### Task 20: Custom APIs: list, detail, connect

**Files:**

- Rewrite: `custom-apis/page.tsx`, `custom-apis/[definitionId]/page.tsx`, `custom-apis/[definitionId]/connect/page.tsx`, `components/custom-api/{definition-list,definition-connections,version-history,import-definition,export-definition,connect-definition,oauth-outcome,summary}.tsx`, tests; create `custom-apis/{loading,error}.tsx`, `custom-apis/[definitionId]/{not-found.tsx,definition-tabs.ts}`
- Modify: catalogs `custom-api`, `data.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: `DataTable`, `Toolbar`, `EmptyState`, `GuardedFlyout` (import), `LinkTabs`, `PageHeader`, `KeyValueList`, `CodeBlock`, `Card`, `useConfirmation` (restore), route states.
- Produces: `export const DEFINITION_TABS = ["builder", "connections", "history"] as const` (default "builder"). List: Name (primary, link), Version, Connections (count), Updated (`low`), Status (`status`: archived or in use), row menu Open, Connect, Export, Archive. "Import" is a secondary header action that opens a `GuardedFlyout`. Detail: header (back to Custom APIs, name, version chip, primary "Connect", menu actions Export and "Restore a version" → `?tab=history`), then the tabs; `#custom-api-history` redirects to `?tab=history`. The connect page is a 720 px form page with a header and back link. The builder tab keeps rendering `CustomApiBuilder` as it is until Task 21.

- [ ] **Step 1:** Keep `definition-list.test.tsx`, `version-history.test.tsx`, `import-definition.test.tsx`, `connect-definition.test.tsx` behaviour with role queries. Add: `the list with no definitions shows the empty state with Build (hidden without connections:create)`; `a viewer's detail page shows the read-only summary and no builder` (Review Focus 3); `?tab=nope → builder`.
- [ ] **Step 2:** Journeys before and after: `custom-api-journey custom-api-oauth-journey`. Visual states `custom-apis-list`, `custom-api-detail`. Commit, PR. Allowance: 20 baselines.

---

### Task 21: Custom API builder: frame and step in the URL

**Files:**

- Modify: `components/custom-api/builder.tsx` (899 lines → under 600: extract `use-builder.ts` for state, draft storage and the test watch, keep the exported pure functions where their tests import them), `builder-actions.ts`, `custom-apis/new/page.tsx`, `custom-apis/[definitionId]/page.tsx`; tests `builder.test.tsx`, `builder-fixes.test.tsx`, `gate-fixes.test.tsx`, `post-review-fixes.test.tsx`, `confirmation-fixes.test.tsx` (unchanged assertions; imports may move)
- Modify: catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: `WizardFrame`, `Stepper`, `useUrlState`, `BUILDER_STEPS`, `reachable`, `firstOpenStep` (`apps/web/src/lib/custom-api-builder.ts`), `useLeaveGuard`.
- Produces: `useBuilder(props: CustomApiBuilderProps): BuilderController` (state, `step`, `goTo`, `save`, `test`, `dirty`, `issues`, `hints`). The step is `?step=<BuilderStep>` (push on a step change, so Back works); `?draft=` stays. A requested step that is not `reachable` resolves to `firstOpenStep` with `replace`. Stepper states: complete and reachable → done (a link), current, the rest upcoming. Footer: Back, Continue (or Save on "review"), "Save draft" at the start. The six step bodies render unchanged inside the frame until Tasks 22 and 23.

- [ ] **Step 1:** Every existing builder test passes before and after without changed assertions (the extraction is a move). Add `use-builder` tests: `?step=paging with an incomplete request resolves to request` (Review Focus 4); `going to a later step pushes, resolving an unreachable step replaces`.
- [ ] **Step 2:** `custom-api-journey.spec.ts` additions: `Back in the browser returns to the previous step with its values`; `reload on step 3 of a saved draft stays on step 3`; `an edited builder asks before leaving by the menu` (Review Focus 5); `the six German step names fit the Stepper at 1280 px and collapse at 375 px` (Review Focus 1).
- [ ] **Step 3:** Journeys before and after: `custom-api-journey custom-api-oauth-journey`. Commit, PR. Allowance: 0 baselines.

---

### Task 22: Custom API builder steps: Basics, Login, Request

**Files:**

- Rewrite: `components/custom-api/{step-basics,step-login,step-request,request-body,read-only-confirm}.tsx`, their tests; modify catalogs, `eslint.config.mjs`, `data.visual.spec.ts`

**Interfaces:**

- Consumes: `Field`, `Input`, `Textarea`, `Select`, `RadioGroup`, `CardOptionGroup`, `Switch`, `Banner`, `CodeBlock`, `KeyValueList`, `Modal` through `useConfirmation`; `StepProps` (`step-props.ts`) unchanged.
- Produces: same exports and props. Field ids the journeys fill (`custom-api-name`, `custom-api-path`, `custom-api-body-json`, `custom-api-secret-token`, `custom-api-graphql-query`, …) stay, passed through `Field`.

- [ ] **Step 1:** Keep `read-only-confirm.test.tsx` and the step parts of the builder tests; add `a step's issue is linked to its field by aria-describedby` and `a 2,000-character JSON body does not widen the step`.
- [ ] **Step 2:** Implement; journeys before and after: `custom-api-journey custom-api-oauth-journey`. Visual state `custom-api-builder-request`. Commit, PR. Allowance: 10 baselines.

---

### Task 23: Custom API builder steps: Response, Paging, Review

**Files:**

- Rewrite: `components/custom-api/{step-response,step-paging,step-schedule,field-mapping,json-tree,test-panel}.tsx`, tests; modify catalogs, `eslint.config.mjs` (`components/custom-api/**` and `custom-apis/**` entries end), `data.visual.spec.ts`

**Interfaces:**

- Consumes: Task 22, `DataTable` (field mapping), `SplitPane` is **not** used here (the test panel sits under the step in the column; the JSON tree scrolls inside its own region), `Truncate`, `components/data/inference-hint.tsx` and the type select used by `step-response` (rebuilt in Task 25: until then import the legacy ones unchanged).
- Produces: same exports and props; `JsonTree` keeps its keyboard behaviour (tests in `json-tree.test.tsx` unchanged).

- [ ] **Step 1:** Keep `step-response.test.tsx`, `step-schedule.test.tsx`, `json-tree.test.tsx`; add `a response of 500 fields maps and scrolls inside the table frame` (Review Focus 2) and `a field name of 200 characters is cut with a title`.
- [ ] **Step 2:** Implement; journeys before and after: `custom-api-journey custom-api-oauth-journey sync-interval`. Visual state `custom-api-builder-response`. Commit, PR. Allowance: 10 baselines.

---

### Task 24: Data & measures workspace

**Files:**

- Rewrite: `data/{page,loading,error}.tsx`, `components/data/data-workspace.tsx` (928 lines → split: `data-workspace.tsx` routing and lists state, `data-lists.tsx` the three tables, `use-data-editor.ts` open editor, saved record, picker sources, `data-delete.tsx` delete flow and `DataInUseNotice`), `data-workspace.test.tsx`, `data-delete.test.tsx`, `definition-history.tsx`
- Create: `components/data/editor-param.ts`, `editor-param.test.ts`
- Modify: catalogs `data`, journeys below, `data.visual.spec.ts`, `eslint.config.mjs` (`data/**` leaves; `components/data/**` → remaining files listed)

**Interfaces:**

- Consumes: `LinkTabs`, `DataTable`, `Toolbar`, `EmptyState`, `PageHeader`, `useConfirmation`, `useUrlState`, `useLeaveGuard`, route states.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type DataSection = "datasets" | "preparations" | "models";            // ?section=, default "datasets"
  export type EditorParam =
    | { kind: "model"; id: string | "new" } | { kind: "preparation"; id: string | "new"; sourceId?: string }
    | { kind: "reference"; id: string | "new" } | null;
  export function editorFromQuery(query: URLSearchParams): EditorParam;   // ?model=, ?preparation=(&source=), ?reference=; first present wins
  export function editorHref(workspaceId: string, editor: EditorParam, section: DataSection): string;
  ```
- The open editor is URL state on the same route (URLs stay; `?model=<id>` and `?preparation=<id>` already exist and keep working; `new` and `?reference=` are added). Opening pushes, so Back closes the editor after the leave guard. An id that does not exist shows `DataRouteNotFound` inside the page with the way back. The editors themselves render unchanged (legacy markup) inside the new page until Tasks 27 to 32. Lists: Tables (Name primary, Source, Rows end-aligned, Updated `low`, row menu: Prepare, Edit reference table, Delete), Preparations (Name, Source, Status draft/published, Updated, menu: Open, History, Delete), Models (Name, Tables, Measures, Status, Updated, menu: Open, History, Delete); a Toolbar search per list; the project filter as today. Primary action "New" is a menu (model, preparation, reference table).

- [ ] **Step 1:** Failing tests: `editorFromQuery` for each kind, `new`, an empty value, two parameters at once, garbage (Review Focus 4); `editorHref` round-trips. `data-workspace.test.tsx` and `data-delete.test.tsx` keep their behaviour assertions with role queries; add `opening ?model=<deleted id> shows not found and the lists stay reachable`.
- [ ] **Step 2:** Journey additions in `data-journey.spec.ts`: `opening a model changes the URL; Back returns to the Models list; a dirty editor asks first`; `?section=models survives reload`; `a list of no preparations shows the empty state with its action`; `a member without data:edit gets the no-access state` (Review Focus 3).
- [ ] **Step 3:** Implement. Journeys before and after: `data-journey delete-journey refused-move-journey active-project-journey projects-journey reference-in-project scoped-model-journey unpublished-mark-journey store-update-journey viewer-scope-journey smoke shell-navigation`. Visual state `data-workspace`. Commit, PR. Allowance: 10 baselines.

---

### Task 25: Editor building blocks

**Files:**

- Create: `components/data/editor-frame.tsx` (+ test), `components/data/fields/{format-field.tsx,expression-field.tsx,publish-impact.tsx}` (the Data area's new versions; tests ported from the legacy ones)
- Rewrite: `components/data/{fields,literal-field,formula-input,condition-builder,calculation-builder,data-table,model-preview-table,sample-pager,preview-notes,filter-value-notes,inference-hint,reference-field-options}.tsx`, tests
- Rename: `components/data/data-table.tsx` → `preview-table.tsx` (it is the preview grid; the name now belongs to `@netrics/ui`)
- Modify: `data/page.tsx` (reads `SPLIT_COOKIE`), catalogs, `eslint.config.mjs`
- Do not edit: `format-editor.tsx`, `expression-editor.tsx`, `publish-impact-dialog.tsx` (legacy callers in `studio-editor/*`, `dashboards/developer/products`, `dashboards/stores/updates`; Finding 8)

**Interfaces:**

- Consumes: `SplitPane`, `parseSplit`, `serializeSplit`, `SPLIT_COOKIE`, `SplitKey` (Task 8), `Page`, `PageHeader`, `DataTable`, `Pagination`, form components, `Modal`.
- Produces:

  ```ts
  EditorFrame: { title: string; status?: ReactNode; description?: ReactNode;
                 back: { href: string; label: string };
                 primaryAction: ReactNode; actions?: ReactNode; menuActions?: ReactNode; moreLabel: string;
                 banner?: ReactNode;                 // one Banner: a save or publish error
                 edit: ReactNode; preview: ReactNode;
                 splitKey: SplitKey; initialSplit: number;
                 labels: { divider: string; panes: string; edit: string; preview: string } }
  // Page width="full", header, SplitPane that fills the height left; writes SPLIT_COOKIE on change
  FormatField, ExpressionField: the props of FormatEditor and ExpressionEditor; formatChoice and reportInvalidFormat re-exported from the legacy file
  usePublishImpact(): the signature of useImpactConfirmation, on Modal
  PreviewTable: props of today's data-table.tsx; built on DataTable (sticky header, sideways scroll inside its pane)
  ```

- [ ] **Step 1:** Port `format-editor.test.tsx`, `expression-editor.test.tsx`, `publish-impact-dialog.test.tsx` to the new files (same cases); keep the legacy tests green and untouched. Keep `formula-input.test.tsx`, `model-preview-table.test.tsx`, `sample-pager.test.tsx`, `preview-notes.test.tsx` with role queries. Add `EditorFrame` tests: one `<h1>`; the cookie is written with the clamped ratio; `initialSplit` reaches the separator's `aria-valuenow`. Add `PreviewTable`: `0 rows`, `500 rows`, `a 200-character cell without spaces is cut and the pane, not the page, scrolls` (Review Focus 1, 2).
- [ ] **Step 2:** Implement. The Studio and the two dashboards pages still import the legacy files: run `rows-widget-journey rows-widget-save field-format-journey table-picker-journey measure-fit-journey store-update-journey developer-products-journey` and `pnpm visual tv-safety` before and after. Expected: unchanged. Commit, PR. Allowance: 0 baselines.

---

### Task 26: Preparation editor and step form: split, no behaviour change

**Files:**

- Split `components/data/preparation-editor.tsx` (1,395 lines, one component) into `preparation/{use-preparation-editor.ts,preparation-editor.tsx,preparation-header.tsx,preparation-steps.tsx,preparation-preview.tsx,preparation-drafts.ts}`; `preparation-step-list.tsx` moves beside them
- Split `components/data/step-form.tsx` (1,342 lines, one component) into `preparation/step-form.tsx` (dispatch) and `preparation/steps/<kind>-step.tsx`, one file per step kind or family, none over 400 lines
- Keep: `components/data/preparation-editor.tsx` and `step-form.tsx` as one-line re-exports (callers and tests import them), deleted in Task 28
- Tests: `preparation-editor.test.tsx`, `preparation-step-list.test.tsx`, `step-form.test.tsx`, `apps/web/src/lib/preparation-editing.test.ts`: not edited at all

**Interfaces:**

- Produces: `usePreparationEditor(props: PreparationEditorProps): PreparationEditorController` (draft, steps, selected step, preview target and result, dirty, save, publish, errors); `PreparationEditor` and `StepForm` keep their props. No JSX attribute, class name, text key or effect order changes: this PR is moves and the hook boundary only.

- [ ] **Step 1:** Record the baseline: `pnpm test apps/web/src/components/data apps/web/src/lib/preparation-editing.test.ts` and the journeys `data-journey step-error-journey auto-preview-journey type-inference-journey fixed-value-journey label-filter-journey locale-format-journey field-format-journey time-grain-journey`. All PASS.
- [ ] **Step 2:** Add a characterisation test `preparation-markup.test.tsx`: `renderToStaticMarkup` of the editor for three fixtures (new, with five steps, with a step error) compared with a stored string taken from the unsplit code. It must pass before and after the split and is deleted in Task 27.
- [ ] **Step 3:** Split. `git diff --color-moved=dimmed-zebra` shows moved blocks; no file over 600 lines (`wc -l`).
- [ ] **Step 4:** Step 1's commands again. Expected: identical results, no test edited. Commit, PR. Allowance: 0 baselines.

---

### Task 27: Preparation editor: new frame

**Files:**

- Rewrite: `components/data/preparation/{preparation-editor,preparation-header,preparation-steps,preparation-preview}.tsx`, `preparation-step-list.tsx`; delete `preparation-markup.test.tsx`; modify tests (role queries), catalogs, journeys below, `data.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: `EditorFrame`, `PreviewTable`, `usePublishImpact`, `FormatField` (Task 25), `usePreparationEditor` (Task 26, not changed), `Card`, `Banner`, `StatusChip`, `DropdownMenu`, `EmptyState`.
- Produces: header (name field as the title's edit control, status chip draft/published/unpublished changes, Save, Publish, menu: History, Move to project, Delete); left pane: source, then the step list (each step a row with its summary, error state and a menu: move up, move down, duplicate, delete; "Add step" opens the kinds); the selected step's form under its row; right pane: preview with notes and pager. Step forms render the legacy bodies until Task 28.

- [ ] **Step 1:** Adapt `preparation-editor.test.tsx` and `preparation-step-list.test.tsx` to roles; behaviour assertions unchanged. Add: `a step with an error shows it at the step and in one banner, not twice in the preview`; `moving a step by its menu with the keyboard keeps focus on the moved step` (Review Focus 5).
- [ ] **Step 2:** Journey additions (`data-journey.spec.ts`): `the divider moves by keyboard and its place survives reload`; `at 900 px Edit and Preview are tabs and the preview follows an edit`; `a failed save keeps the steps and shows the error; a double click on Save sends one request` (Review Focus 5). `.data-step-list` locators become role queries.
- [ ] **Step 3:** Journeys before and after: the list of Task 26 plus `unpublished-mark-journey store-update-journey refused-move-journey`. Visual state `preparation-editor`. Commit, PR. Allowance: 10 baselines.

---

### Task 28: Preparation step forms

**Files:**

- Rewrite: `components/data/preparation/step-form.tsx`, `preparation/steps/*.tsx`; delete the re-export files `components/data/{preparation-editor,step-form}.tsx` and update importers; modify `step-form.test.tsx` (role queries), catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: Task 25 fields (`fields`, `literal-field`, `formula-input`, `condition-builder`, `calculation-builder`, `FormatField`, `ExpressionField`), form components. `StepForm` props unchanged.

- [ ] **Step 1:** `step-form.test.tsx` behaviour kept. Add per step family: `an invalid value marks its field (aria-invalid) and keeps the typed text` (Review Focus 5); `a field list of 500 columns opens and filters in its Select` (Review Focus 2).
- [ ] **Step 2:** If the diff would pass about 1,500 changed lines, land it as two PRs under two issues, cut between step families (the files of `preparation/steps/` from Task 26): first the steps with plain field forms, then those that use the calculation, condition and format builders.
- [ ] **Step 3:** Journeys before and after: the list of Task 26. Commit, PR. Allowance: 0 baselines.

---

### Task 29: Model editor: split, no behaviour change

**Files:**

- Split `components/data/model-editor.tsx` (1,778 lines; `ModelEditor` is one 1,475-line component) into `model/{use-model-editor.ts,model-editor.tsx,model-header.tsx,model-tables.tsx,model-relationships.tsx,model-measures.tsx,model-dimensions.tsx,model-preview.tsx,model-logic.ts}`; `model-logic.ts` holds the exported pure functions (`modelPublishKind`, `modelEditorState`, `changeModelDefinition`, `modelImpact`, `newAggregateMeasure`, `renameMeasure`, `measureLabels`, `dimensionLabels`, `newDimension`) and `PreviewScopeHint` moves to `model-preview.tsx`
- Keep: `components/data/model-editor.tsx` re-exporting every current export (deleted in Task 31)
- Tests: `model-editor.test.tsx` (982 lines), `model-preview-table.test.tsx`: not edited

**Interfaces:**

- Produces: `useModelEditor(props: ModelEditorProps): ModelEditorController`; `ModelEditor` keeps its props. Moves only, as in Task 26.

- [ ] **Step 1:** Baseline: `pnpm test apps/web/src/components/data` and `new-measure-journey new-dimension-journey scoped-model-journey time-grain-journey unpublished-mark-journey data-journey rows-widget-journey reference-in-project`. PASS.
- [ ] **Step 2:** Characterisation test `model-markup.test.tsx` as in Task 26 (fixtures: new model, two tables with a relationship, a model with a measure error); deleted in Task 30.
- [ ] **Step 3:** Split; no file over 600 lines; `git diff --color-moved`.
- [ ] **Step 4:** Step 1 again, identical, no test edited. Commit, PR. Allowance: 0 baselines.

---

### Task 30: Model editor: frame, tables, relationships, preview

**Files:**

- Rewrite: `components/data/model/{model-editor,model-header,model-tables,model-relationships,model-preview}.tsx`; delete `model-markup.test.tsx`; modify `model-editor.test.tsx` (role queries for these parts), catalogs, `data.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: `EditorFrame`, `PreviewTable`, `usePublishImpact`, `useModelEditor`, `LinkTabs`-free `Tabs` for the left pane's sections (Tables, Relationships, Measures, Dimensions), `Card`, `DataTable`, `Select`, `Banner`.
- Produces: header (name, status, Save, Publish with the impact confirmation, menu: History, Move to project, Delete); the left pane in four tabs; the right pane the preview with `PreviewScopeHint`. Measures and Dimensions render their legacy bodies until Task 31.

- [ ] **Step 1:** Tests: behaviour kept; add `Publish with breaking impact asks in a modal that lists the dashboards; Cancel publishes nothing` and `a failed publish keeps the draft and shows one banner` (Review Focus 5).
- [ ] **Step 2:** Journeys before and after: Task 29's list plus `store-update-journey refused-move-journey`. Visual state `model-editor`. Commit, PR. Allowance: 10 baselines.

---

### Task 31: Model editor: measures and dimensions

**Files:**

- Rewrite: `components/data/model/{model-measures,model-dimensions}.tsx`; delete the re-export `components/data/model-editor.tsx` and update importers (`data-workspace`, tests, `e2e` support if any); modify `model-editor.test.tsx`, catalogs, `eslint.config.mjs`

**Interfaces:**

- Consumes: Task 25 fields, `DataTable` (the measure and dimension lists with a row menu), `GuardedFlyout` (create or edit one measure or dimension from the list, per the layer rules), `ExpressionField`, `FormatField`.

- [ ] **Step 1:** Tests: behaviour kept; add `a measure flyout with unsaved input asks before closing by Escape` (Review Focus 5); `a measure name of 200 characters is cut in the list with a title` (Review Focus 1); `0 measures shows the empty state with New measure`.
- [ ] **Step 2:** Journeys before and after: `new-measure-journey new-dimension-journey time-grain-journey field-format-journey locale-format-journey scoped-model-journey unpublished-mark-journey rows-widget-journey`. Commit, PR. Allowance: 0 baselines.

---

### Task 32: Reference table editor

**Files:**

- Rewrite: `components/data/reference-editor.tsx` (625 lines → `reference/{use-reference-editor.ts,reference-editor.tsx,reference-fields.tsx,reference-rows.tsx}`), `reference-field-options.tsx`; add `reference-editor.test.tsx`; modify catalogs, `data.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: `EditorFrame` (`splitKey: "reference"`), `PreviewTable`, form components, `useConfirmation`, `useLeaveGuard`.
- Produces: `ReferenceEditor` keeps its props. Left pane: name, key, fields (a `DataTable` with type Select and a row menu); right pane: the rows grid (edit, paste, add, delete).

- [ ] **Step 1:** New tests (there are none today): `adding a field adds its column to the rows grid`; `a duplicate key value marks the cells and blocks Save`; `0 rows, 1 row and 500 rows render` (Review Focus 2); `a pasted cell of 200 characters without spaces does not widen the pane` (Review Focus 1); `Save failure keeps rows and fields` (Review Focus 5). `.data-reference-table` locators in journeys become role queries.
- [ ] **Step 2:** Journeys before and after: `reference-in-project rows-widget-journey rows-widget-save state-widget-journey data-journey`. Visual state `reference-editor`. Commit, PR. Allowance: 10 baselines.

---

### Task 33: Cleanup and stage close-out

**Files:**

- Delete: `apps/web/src/app/styles/{sources,custom-api,data}.css` and their imports
- Modify: `eslint.config.mjs`, `eslint.layering.test.ts` (the stylesheet list), `apps/web/src/app/styles/studio.css` (only as Finding 8 is ruled), `docs/milestones/18-web-ui-redesign.md`, `packages/ui/README.md`, `CLAUDE.md` (the `LEGACY_WEB` sentence if its examples changed)

- [ ] **Step 1:** Before deleting, prove what still reads the three files: for every class selector in them, `grep` the class in `apps/web/src` outside the rebuilt folders. Expected callers: the legacy shared files of Global Constraints only. Apply the controller's ruling on Finding 8 for those rules. Then delete the files and the imports; `pnpm build`.
- [ ] **Step 2:** `LEGACY_WEB`: no entry for `connections/**`, `custom-apis/**`, `data/**`, `sources/**`, `components/custom-api/**`, `components/data/**`, `components/sources/**`, `lib/sources.ts`. Files kept for legacy callers are listed one by one with the stage that removes each. `pnpm lint` passes with no new disable comment.
- [ ] **Step 3:** Full run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, `pnpm web:build-check`, `pnpm openapi:check`, `pnpm e2e` (both projects, no `test.fixme`), `pnpm visual` in all three engines. `git diff --stat <stage start>..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec` lists three added files and nothing else.
- [ ] **Step 4:** Walk the stage 2 spec section by section in a browser: both themes, both languages, 320, 375, 768, 1280 and 1920 px, keyboard only once per page. Each deviation becomes an issue in the milestone.
- [ ] **Step 5:** Milestone document: an "Issues, stage 2" table (one row per task), a "Stage 2 close-out" section (baseline count against the budget, minutes per engine job, the spec walk, known gaps with their owning stage, and "Open for the owner": tabs versus one long page, wizard column versus full width, Sync health as its own page, the Textarea minimum height, every item of the tasks' PR bodies that is a visible choice). Remove the stage 2 lines from "Known gaps" that are done. `packages/ui/README.md`: the new components, the page patterns (list, detail with link tabs, wizard, editor frame, page states) and the rule that a table is declared in a client component. Commit, PR.

---

## Findings for the controller

1. **The editors are not routes.** The preparation, model and reference editors are client state inside `apps/web/src/components/data/data-workspace.tsx`, opened on the one route `data/page.tsx` (`?model=` and `?preparation=` exist only as entry links). The spec calls each "a full-width page" and also says "URLs stay". Plan decision (Task 24): the open editor becomes query state on the same route (`?model=<id>|new`, `?preparation=<id>|new`, `?reference=<id>|new`), no new path. Say so if real sub-routes are wanted instead.
2. **No paged run history per connection exists either.** `connections.get` returns the 20 newest runs (`apps/server/src/connections/service.ts`, `listRecentSyncRuns` in `packages/database/src/connections.ts`); the spec's Sync tab wants "the full run history, paged" and allows one backend change. Plan decision (Task 10): the one new endpoint takes an optional `connectionId`, so it serves both pages. It needs an index on `sync_runs (workspace_id, started_at)` (today only `sync_runs_connection_started_idx`), which is a migration the spec does not mention.
3. **Hash redirects cannot be server redirects.** "`sources#sync` redirects" and "old anchors redirect to the matching tab" concern URL fragments, which never reach the server. Plan decision (Tasks 11, 13): a small client component (`HashRedirect`) replaces the URL after load; there is a visible first paint of the default tab before it switches. In-app links are rewritten to the final URL so only bookmarks take that path.
4. **There is no pause.** The spec names a "Paused" filter tile and "schedule (interval, pause)" on the Sync tab. `packages/contracts/src/index.ts` has no paused state for a connection (`connectionHealthSchema`: ok, auth_failed, needs_reauthorization, outage, pending) and no route to pause one; adding it is a feature and an API change, which the spec excludes. Plan decision: no pause control; the fourth tile is "Setting up" (`setupPending` / `pending`).
5. **"Rows" and "used on" have no data at the connection.** The Overview tiles "rows" and "used on" are not in `connectionDetailResponseSchema`. Rows can be summed from the datasets of `getConnectionDataSources` (needs `data:preview`, datasets only); nothing lists the dashboards a connection is used on without a new endpoint. Plan decision (Task 13): "Rows" from the datasets, or the last run's `observationsWritten` for metric-only sources; "used on" is replaced by "Next sync".
6. **A wizard step in the URL cannot survive every reload.** In Add source (`connections/new/new-connection-wizard.tsx`) the token, key values and the preview exist only in memory, and must not go into the URL or storage. Plan decision (Task 19): `?step=` never resolves ahead of what exists, so a reload at "pick data" before the source is created returns to "connect" with the connector kept. Also new: a "done" step, where today the wizard jumps straight to the source page; six journeys change for that reason.
7. **"Remembered per user" for the divider has no store.** There is no user-preference API, and adding one is an API change. Plan decision (Task 8): a cookie per browser (`netrics_split`), like the menu state.
8. **Shared legacy components are styled by a file this stage deletes.** `components/data/expression-editor.tsx`, `format-editor.tsx` and `fields.tsx` use classes defined only in `apps/web/src/app/styles/data.css` (`data-expression-editor`, `data-form-grid`, `data-checks`, `data-builder-*`), and the Studio (`components/studio-editor/{rows-fields,measure-format-fields,table-measure-fields}.tsx`) renders them while its page imports only `studio.css`. So in the Studio they are styled today only when `data.css` happens to be loaded already from an earlier page, and after Task 33 never. The TV safety net does not see this (it snapshots the canvas, not the panels). Options: (a) copy the rules those two components need into `studio.css` in Task 33 (legacy CSS grows by a few rules, against "nothing is added"); (b) accept it until the Studio project. The plan assumes (a) and waits for a ruling. The same files, `connector-icon.tsx`, `connections/oauth-outcome.tsx`, `health-badge.tsx` and `sync-interval-select.tsx` must stay in `LEGACY_WEB` as single files after "the Data folders leave", because the Overview, the Studio and two dashboards pages still import them.
9. **The visual budget does not fit the component rule.** Six new gallery sections in the full matrix are 288 baselines (48 each: four sizes, two languages, two themes, three engines, as the spec asks for every component); sixteen page states at 10 each are 160; three for TV safety: about 450 against "about 400". The two specs also define the page set differently (stage 2: one size in WebKit and Firefox; redesign spec and milestone: all sizes in Chromium and WebKit). The plan follows the stage 2 spec for pages and keeps the full matrix for components. If the budget is firm, the cheapest cut is dropping the wide size for the new gallery sections (minus 72); engine time must be measured after Task 9 either way.
10. **The Connected page loses its catalogue.** Today `sources/page.tsx` is the connected strip, the whole connector catalogue and the sync table; the spec's list page has no catalogue and makes the grid step 1 of Add source. Plan decision (Task 12): the catalogue leaves the page, and `catalogue-broken-connection-journey` starts from `connections/new`. An empty workspace then shows only an empty state with "Add source", not the catalogue.
11. **`DataTable` cannot be rendered by a server page directly.** Column renderers and sort functions cannot cross the server boundary, and the Data pages are server components. Plan decision (Task 4): each table is a small client file beside its page that receives serialisable rows. "One table" still holds for markup, but every page has such a file.
12. **The editor split is larger than "split by responsibility" suggests.** `ModelEditor` (1,475 lines), `PreparationEditor` (1,300) and `StepForm` (1,270) are each a single function component with all state inline, so there is no seam to cut along: the split means extracting a state hook first. The plan gives each a move-only task with a markup characterisation test (Tasks 26, 29) before any re-cladding, which is why the editors take seven tasks.
13. **A name collision.** `apps/web/src/components/data/data-table.tsx` already exists (the preview grid). Task 25 renames it to `preview-table.tsx` so `DataTable` means the library component only.
14. **Seeding connection-metric widgets for the TV safety net needs a connection with observations.** `e2e/visual/values-dashboard.ts` says it seeds only "every widget kind the e2e helpers can seed without a connector". Task 1 therefore has to seed a connection and observations with fixed timestamps (as `e2e/latest-observations.spec.ts` does); if that turns out not to be deterministic for one type, that type must be named in the PR, not skipped silently.
