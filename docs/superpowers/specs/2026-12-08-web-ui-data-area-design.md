# Web UI redesign, stage 2: the Data area

Stage 2 of the web UI redesign
(`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, milestone 18).
That spec stays binding: tokens, layers, shell, testing and the rule that
pages are built only from `@netrics/ui`. This document adds what stage 2
decides.

## Intent

Every page of the Data area (Connected, Add source, Custom APIs, Data &
measures, Sync health) is rebuilt on the stage 1 foundation, and the
library gains the page patterns the next stages reuse: data table, detail
page with tabs, wizard, whole-page states.

Owner decisions, 2026-12-08:

- Restructure, not reskin: weak layouts are rethought (the connection page's
  stack of about 15 cards, two unrelated wizards). The editors keep their
  logic and get a new frame. Effort is not the constraint; quality is.
- No mockup rounds. The pages are built with the builder's best defaults
  and the owner adjusts on the running app. Everything in "Page patterns"
  below is therefore the builder's call, open to change after it is seen.
- Content uses the width of the window. A centred or capped column is only
  for forms and wizard steps, where long lines hurt.

## Goals

- One table, one detail frame, one wizard frame, one set of page states,
  used by every Data page and ready for Build and Admin.
- No page CSS left for the Data area: `sources.css`, `custom-api.css` and
  `data.css` are deleted, their folders leave `LEGACY_WEB`.
- Every page works at the four sizes, in both languages and both themes,
  by keyboard, and passes axe.
- URLs stay. Every existing end-to-end journey still passes, changed only
  where the flow itself changed.

## Non-goals

- The editors' interaction model (preparation steps, model builder,
  expression and format editors). Their internals are reframed, not
  redesigned; the shared ones are rebuilt with the Studio in stage 5.
- New product features, API or contract changes. One exception: a
  workspace-wide list of sync runs for the Sync health page, if the API has
  none (see "Sync health").
- Login, onboarding, Team (stage 4); Build pages (stage 3).

## Anti-goals

- A page that restyles a component locally or adds page CSS.
- A table per page: differences are columns and cell renderers, not markup.
- Baselines of TV mode, kiosk or Studio canvas changing.

## Approaches

1. Reskin: same structure, new components. Fast, keeps the card stacks.
2. Restructure (chosen): new patterns first, then each page rebuilt on
   them, layouts rethought where weak.
3. Full rework including the editors' interaction. Overlaps stage 5.

Order inside the stage: safety net, then components (each with gallery
section, tests, baselines), then pages from simplest to hardest, then
deletion of the old CSS. Each task is one PR into `redesign/web-ui`.

## Page patterns

### Width

`Page` gets used with `width="full"` on list, detail and editor pages.
Forms, settings tabs and wizard steps sit in a readable column (at most
720 px) inside the full-width page. The default cap of 1180 px stays
available but no Data page uses it.

### List page

Header (title, one-line description, primary action). Optional row of
StatTiles that summarise and filter (All, Healthy, Needs attention,
Paused): a tile is a toggle button with `aria-pressed`. Then a Toolbar
(search field, filters, result count), then the DataTable.

- A row with a detail page is one link: the whole row is clickable, the
  first cell holds the real anchor, the row menu ("more" IconButton with a
  DropdownMenu) is a separate stop. Row actions are never bare icons in a
  row.
- Column priority: each column has a priority; below 1020 px columns of
  low priority drop, on phones a row becomes a two-line item (primary
  cell, status, menu). This closes #1066.
- Sorting on the client where the list is whole; `aria-sort` on headers.
- Pagination under the table when the data is paged by the server;
  "1–25 of 212", previous/next, page numbers from tablet up.
- Loading is a skeleton of the table's own rows. Empty is the EmptyState
  inside the table frame, with the primary action. Filtered-empty says so
  and offers "Clear filters".
- Numbers are right-aligned with tabular figures. Relative times carry
  the absolute time in a tooltip and `title`.

### Detail page

Header: back link to the list, icon, name, StatusChip, primary action,
overflow menu. A problem is one Banner under the header with its fix
button; never a card among cards. Then Tabs, each tab a URL
(`?tab=datasets`; the default tab has no parameter), so a tab can be
linked, reloaded and reached with back/forward.

The connection page becomes four tabs:

- Overview: StatTiles (last successful sync, rows, interval, used on),
  recent runs, account facts as a KeyValueList.
- Datasets: a DataTable with a Switch per dataset.
- Sync: schedule (interval, pause) and the full run history, paged.
- Settings: name, sign-in/credentials, environment, and a danger zone
  (disconnect) behind a Modal confirmation.

Every card of today's page is assigned to one of the four; nothing is
dropped. `sync-interval.spec.ts` keeps `data-testid="sync-interval-value"`.
Old anchors (`#sync` and others) redirect to the matching tab.

### Wizard

A full page without the list around it: back/cancel link, title, Stepper,
the step's content in a readable column, a footer pinned to the bottom of
the scroll container with Back and Continue. Steps already done are
clickable; later ones are not. The step is in the URL (`?step=`), so
reload and the browser's back button keep their meaning. A dirty wizard
registers a leave guard. "Add source" (choose, connect, pick data, done)
and the custom API builder (six steps) use the same frame; the connector
grid of step 1 is Cards in a responsive grid with search and category
filter. On phones the Stepper collapses to "Step 2 of 4" with the step
name.

### Editors (preparation, model, reference table)

A full-width page: header with name, status and Save/Publish; a
two-pane body (the editor's form or steps at the left, the live preview
table at the right, a draggable divider remembered per user; stacked
below 1020 px with a Tabs switch between "Edit" and "Preview"). Inside
the panes the existing logic is kept and re-clad with library components.
Files over about 600 lines are split by responsibility while they are
touched (state hook, step list, step forms, preview), without changing
behaviour.

### Sync health

Becomes a real page at `…/sync` (the menu item points there;
`sources#sync` redirects): StatTiles for the last 24 hours and one
DataTable of sync runs across the workspace, newest first, filter by
result and source, paged. If the API has no workspace-wide run list, it
is added as a read-only endpoint with contract, tenant predicate and RLS
test; that is the only backend change of the stage.

### Whole-page states

`PageState` with three kinds: `error` (what failed, "Try again"),
`no-access` (who can grant it, a way back), `not-found`. Next.js
`error.tsx`, `not-found.tsx` and `loading.tsx` of the Data routes render
them; loading uses the page's own skeleton.

## New components (`packages/ui`)

Each with tests, a gallery section, both themes, four sizes, both
languages, axe, `NativeAttributes`.

| Component    | Purpose                                                                  |
| ------------ | ------------------------------------------------------------------------ |
| DataTable    | Columns with priority, row link, row menu slot, sort, skeleton, empty.   |
| Pagination   | Range text, previous/next, page numbers.                                 |
| Toolbar      | Search field and filter slots above a table or grid; result count.       |
| Card         | Bordered surface, optional header and footer; link and selectable forms. |
| Stepper      | Horizontal steps with done/current/upcoming; compact phone form.         |
| WizardFrame  | Title, Stepper, content column, pinned footer.                           |
| KeyValueList | Term/value pairs, one or two columns.                                    |
| PageState    | error, no-access, not-found.                                             |
| CodeBlock    | Read-only code/JSON with copy; horizontal scroll, never wraps the page.  |
| SplitPane    | Two panes with a keyboard-operable divider; stacks on narrow screens.    |
| StatTile     | Existing; gains a pressed/toggle form for filter tiles.                  |
| Tabs         | Existing; gains link tabs driven by the URL.                             |

Prop naming is settled here before the first new component: `title` for
a heading, `label` for a control's name, `description` for the line
under either; stage 1 components that differ are renamed in the same
task.

## Carried over from stage 1

First task, before any page CSS is deleted: the TV safety net seeds
every widget type in `e2e/visual/values-dashboard.ts`; new baselines
only, existing ones byte-identical. Then the stage 2 items of
`docs/milestones/18-web-ui-redesign.md` ("Known gaps"): focus return
from a row menu that opens a layer, tooltip or `title` on truncated
labels, a reason on disabled controls, link items in the header's
overflow menu, read-only Select and Checkbox, dark-theme autofill on the
first real form.

## Shared with other areas

`format-editor`, `expression-editor`, `publish-impact-dialog`,
`connector-icon` and `oauth-outcome` are used by Studio and Build pages
that are still legacy. They keep working there: a shared file is rebuilt
only if both callers render correctly afterwards, otherwise the Data page
gets the new one and the old stays for the legacy caller until its stage.

## Testing

As in the redesign spec. In addition:

- Each rebuilt page gets one visual spec per size and theme in Chromium,
  and one size in WebKit and Firefox; budget about 400 new baselines and
  under 20 minutes per engine.
- Each journey touched is run before and after; a changed selector is
  replaced by a role/name query, not a new test id, except the one named
  above.
- Component tests cover: a table with no rows, one row, 500 rows; a cell
  value 200 characters long without spaces; German labels in the Stepper
  and Toolbar at phone width; a filter that matches nothing; a page
  number past the end; keyboard-only use of row link, row menu, divider
  and Stepper.

## Left to the builder

Exact spacing, column sets and priorities per table, which filter tiles
a list gets, icon choice, the split of the large editor files, the order
of page tasks. Each choice that a user sees is listed in the task's PR
body so the owner can review them on the running app.

## Open for the owner, after seeing it

Tabs on the detail page versus one long ordered page; the wizard's
content column versus full width; whether Sync health deserves its own
page.

## Rulings after planning (2026-12-08)

Planning against the code found places where this document asked for
something the product does not have. Decided as follows; each is the
builder's call and listed for the owner.

- Editors are not routes today and do not become ones: the open editor is
  query state on the `data` route (`?model=`, `?preparation=`,
  `?reference=`, each `<id>` or `new`).
- Backend: one read-only endpoint for sync runs across the workspace, with
  an optional connection filter, serving the Sync health page and the Sync
  tab's paged history. It needs an index on
  `sync_runs (workspace_id, started_at)`, so the stage has one migration.
- Fragments never reach the server: old anchors are replaced after load by
  a small client component; in-app links point at the final URL.
- There is no pause for a connection, and adding one is a feature: no
  pause control, and the fourth filter tile is "Setting up".
- Overview tiles: "Rows" comes from the datasets (or the last run for
  metric-only sources); "Used on" needs data that does not exist and is
  replaced by "Next sync".
- A wizard's `?step=` never resolves ahead of what exists in memory:
  secrets are not put in the URL or storage, so a reload may step back.
  Add source gains a "done" step.
- The pane divider is remembered per browser (a cookie), not per user.
- The connector catalogue leaves the Connected page and lives in step 1
  of Add source; an empty workspace shows an empty state with "Add
  source".
- `DataTable` columns are defined in a small client file beside each
  server page.
- Shared legacy components that the Studio renders lose their styles when
  `data.css` is deleted: the rules they need move into `studio.css` in the
  cleanup task. Files still imported by legacy pages stay in `LEGACY_WEB`
  one by one.
- Visual budget: about 450 new baselines is accepted; engine time is
  measured after the component tasks and the wide size of the new gallery
  sections is dropped if an engine exceeds 20 minutes.
